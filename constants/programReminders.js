import { Logger } from "./Logger";

// ─── Program reminders (Pro programs with `reminders: true`) ────────────────
// A few gentle nudges a day while a program is running:
//
//   45 min before their usual workout time: a pre-workout fuel idea
//          (workout days not yet done; the usual time is learnt from the
//          last few days, else the workout time they chose at signup)
//   12:30  water before lunch          (every day)
//   17:00  today's snack idea          (every day)
//   19:00  water before dinner         (every day)
//   20:30  "today's workout is waiting" (workout days not yet done, and
//          only if they don't usually train later than that)
//
// A nudge within an hour of the pre-workout one is dropped, so there are at
// most 4 a day, never before 6:00 or after 21:00, each one optional
// (program screen menu → reminders off). Scheduled as one-off notifications
// for the next 7 days and rebuilt whenever progress changes (finishing a
// day cancels that evening's workout nudge), on app start, and when Pro
// changes. Nothing is scheduled for days the user can't open (past the free
// preview without Pro), for finished or stopped programs, or without
// notification permission (the OS then just drops them).
//
// Copy follows Google Play's health policy: habits and suggestions only, no
// promised results, no medical claims.

const TYPE = "program";
const HORIZON_DAYS = 7;

const at = (base, h, m) => {
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d;
};

/** What to schedule for one calendar day of a program (pure, for tests). */
const PRE_MIN = 45; // the fuel reminder comes this long before the workout
const HOUR = 3600000;

export function remindersForDay({ prog, date, programDay, workoutDue, minutes, tip, workoutAt, fuel }) {
  const data = { key: prog.key, day: String(programDay) };
  // Pre-workout fuel: only on a workout day, between 6:00 and 20:15.
  let pre = null;
  if (workoutDue && workoutAt && fuel) {
    const when = at(date, workoutAt.hour, workoutAt.minute - PRE_MIN);
    const mins = when.getHours() * 60 + when.getMinutes();
    if (when.getDate() === date.getDate() && mins >= 6 * 60 && mins <= 20 * 60 + 15) {
      pre = {
        at: when,
        title: "⚡ Workout in 45 minutes",
        body: `Fuel up for Day ${programDay}: ${fuel} can give you quick energy. Sip some water too.`,
        jack: "flex",
        data: { ...data, kind: "pre_workout" },
      };
    }
  }
  const trainsLate = workoutAt && workoutAt.hour * 60 + workoutAt.minute >= 20 * 60;
  const list = [
    {
      at: at(date, 12, 30),
      title: "💧 Water before lunch",
      body: "A glass of water before you eat can help you feel full sooner.",
      jack: "water",
      data: { ...data, kind: "water_lunch" },
    },
    tip
      ? {
          at: at(date, 17, 0),
          title: "🥗 Evening snack idea",
          body: `Hungry? Try: ${tip.snack}.`,
          jack: "think",
          data: { ...data, kind: "snack" },
        }
      : null,
    {
      at: at(date, 19, 0),
      title: "💧 Water before dinner",
      body: "One glass now, then enjoy your dinner slowly.",
      jack: "water",
      data: { ...data, kind: "water_dinner" },
    },
    workoutDue && !trainsLate
      ? {
          at: at(date, 20, 30),
          title: `🔥 Day ${programDay} is waiting`,
          body: `${prog.title}: ${workoutDue}.${minutes ? ` About ${minutes} minutes,` : ""} you've got this.`,
          jack: "dumbbell",
          data: { ...data, kind: "workout" },
        }
      : null,
  ].filter(Boolean);
  if (!pre) return list;
  // The fuel reminder wins over any nudge within an hour of it.
  return [pre, ...list.filter((r) => Math.abs(r.at - pre.at) >= HOUR)].sort((a, b) => a.at - b.at).slice(0, 4);
}

/**
 * The plan for the next HORIZON_DAYS days, from today (pure, for tests).
 * `state` is programState(); `canOpen(day)` says whether a day is unlocked.
 */
export function planReminders({ prog, state, now = new Date(), tipFor, canOpen, minutesFor = () => null, workoutAt = null, fuelFor = () => null }) {
  if (!state || !state.started || state.status === "finished") return [];
  const out = [];
  const workoutDays = prog.days.filter((d) => d.type !== "rest").map((d) => d.day);
  // Today is state.dayNumber; each later calendar day is assumed to be one
  // plan day further (the plan is rebuilt as soon as reality differs).
  for (let i = 0; i < HORIZON_DAYS; i++) {
    const date = new Date(now);
    date.setDate(date.getDate() + i);
    const day = Math.min(prog.days.length, state.dayNumber + i);
    if (!canOpen(day)) break; // past the free preview: stop (no nudges for locked days)
    const isWorkout = workoutDays.includes(day);
    const doneToday = i === 0 && state.status === "done_today";
    const dueTitle = isWorkout && !doneToday ? prog.days[day - 1].title : null;
    const args = {
      prog,
      date,
      programDay: day,
      workoutDue: dueTitle,
      minutes: dueTitle ? minutesFor(day) : null,
      tip: tipFor(day),
      workoutAt,
      fuel: fuelFor(day),
    };
    for (const r of remindersForDay(args)) {
      if (r.at > now) out.push(r);
    }
    if (day >= prog.days.length) break;
  }
  return out;
}

// The workout time the user picked at signup, remembered for the fuel
// reminder until the plan learns their real time (constants/programs.js).
const PREF_KEY = "program_pref_time_v1";
const kv = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};
export function rememberWorkoutTime(user) {
  try {
    const t = require("./workoutReminders").workoutTimeFor(user);
    if (t) kv()?.setItemSync(PREF_KEY, JSON.stringify(t));
  } catch {}
}
const preferredTime = () => {
  try {
    const t = JSON.parse(kv()?.getItemSync(PREF_KEY) || "null");
    return t && Number.isFinite(t.hour) && Number.isFinite(t.minute) ? t : null;
  } catch {
    return null;
  }
};

let running = null;
let again = false;

/** Rebuilds every program's reminders. Safe to call often; never throws. */
export function syncProgramReminders() {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await rebuild();
    } while (again);
  })()
    .catch((e) => Logger.log("[ProgramReminders] sync failed:", String(e)))
    .finally(() => {
      running = null;
      // Coach reminders pause while a plan sends its own: rebuild them too.
      try {
        require("./coachReminders").syncCoachReminders();
      } catch {}
    });
  return running;
}

async function rebuild() {
  const { cancelJack, scheduleJack } = require("./jackNotifications");
  const P = require("./programs");
  const { tipFor } = require("./fatLossTips");
  const { fuelFor } = require("./mealTiming");
  await cancelJack(TYPE);
  // Two programs at once: one nudge of each kind a day, not two.
  const sent = new Set();
  for (const prog of P.PROGRAMS) {
    if (!prog.reminders || !P.remindersOn(prog.key)) continue;
    const state = P.programState(prog.key);
    const plan = planReminders({
      prog,
      state,
      tipFor: (d) => (prog.habits ? tipFor(d, prog.key) : null),
      canOpen: (d) => !P.dayNeedsPro(prog.key, d),
      minutesFor: (d) => P.getDayPlan(prog.key, d)?.minutes || null,
      workoutAt: P.usualWorkoutTime(prog.key) || preferredTime(),
      fuelFor: (d) => (prog.habits ? fuelFor(d) : null),
    });
    for (const r of plan) {
      const once = `${r.at.toDateString()} ${r.data.kind}`;
      if (sent.has(once)) continue;
      sent.add(once);
      try {
        await scheduleJack({
          type: TYPE,
          channel: "workout",
          title: r.title,
          body: r.body,
          jack: r.jack,
          when: { kind: "date", date: r.at },
          data: r.data,
        });
      } catch (e) {
        Logger.log("[ProgramReminders] schedule failed:", String(e));
      }
    }
  }
}

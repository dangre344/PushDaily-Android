import { Logger } from "./Logger";

// ─── Daily coach reminders (free and Pro) ───────────────────────────────────
// Small healthy-habit nudges between workouts: a water fact, a 5-minute walk
// break, an evening walk and (Pro) an evening snack idea.
//
// Built to never feel like spam:
//   • at most 1 a day for free users, 2 for Pro, between 10:00 and 20:00;
//   • none at all while a Pro plan sends its own reminders (Fat Loss /
//     Body Sculpt already nudge water, snacks and the workout);
//   • no water facts when the water tracker is on (it sends its own);
//   • nothing within 90 minutes of the user's workout reminder;
//   • scheduled only DAYS_AHEAD days ahead and rebuilt when the app opens:
//     someone who stops opening the app stops getting them after 3 days;
//   • one switch turns them off (Profile → Workout settings).
//
// Copy follows Google Play's health policy: habits and suggestions, "can
// help", no promised results and no medical claims.

export const COACH_TYPE = "coach";
const OFF_KEY = "coach_reminders_off";
const DAYS_AHEAD = 3;
const MIN_HOUR = 10;
const MAX_HOUR = 20;
const NEAR_WORKOUT_MIN = 90;

const WATER = [
  {
    title: "💧 Water break",
    body: "A glass of water now can help you stay alert through the afternoon.",
  },
  {
    title: "💧 Thirsty or hungry?",
    body: "Thirst can feel like hunger. Try a glass of water first and see how you feel.",
  },
  {
    title: "💧 Before your next meal",
    body: "A glass of water before eating can help you feel full sooner.",
  },
  {
    title: "💧 Easy swap",
    body: "Water instead of a sugary drink is one of the simplest ways to cut extra calories.",
  },
  {
    title: "💧 Keep it close",
    body: "A bottle on your desk makes it easier to sip all day. Fill it up now?",
  },
];
const WALK_BREAK = [
  {
    title: "🚶 5-minute walk break",
    body: "Stand up and walk for 5 minutes. It can help you feel less stiff and more awake.",
  },
  {
    title: "🚶 Sitting for a while?",
    body: "A short walk around the house counts. Back in 5 minutes!",
  },
  {
    title: "🚶 Move a little",
    body: "5 minutes of walking now, then back to your day. Small steps add up.",
  },
];
const EVENING_WALK = [
  {
    title: "🌇 Evening walk?",
    body: "A relaxed 10-minute walk is a nice way to end the day and add to your steps.",
  },
  {
    title: "🌇 Step outside",
    body: "A short evening walk can help you unwind. Bring someone along?",
  },
];

// Pro: the morning note that today's plan (workout + meals) is ready.
export const PLAN_TYPE = "daily_plan";
const PLAN_OFF_KEY = "morning_plan_off";
const MORNING_PLAN = [
  { title: "☀️ Your plan for today is ready", body: "Today's workout and meals are set. Just follow it, one meal at a time." },
  { title: "☀️ Good morning! Today's plan is ready", body: "Your workout and meal ideas for today are waiting. Small steps, every day." },
  { title: "☀️ Plan for today: ready", body: "Workout, meals and water target, all made for you. Tap to see it." },
];

const at = (base, h, m) => {
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d;
};
const dayIndex = (d) => Math.floor(at(d, 12, 0).getTime() / 86400000);
const pickFrom = (list, n) => list[((n % list.length) + list.length) % list.length];

/**
 * The reminders for the next DAYS_AHEAD days (pure, for tests).
 * @param {object} o
 * @param {Date}    o.now
 * @param {boolean} o.pro        Pro adds the evening snack idea (2 a day)
 * @param {boolean} o.waterOn    the water tracker sends its own reminders
 * @param {boolean} o.programOn  a Pro plan is sending its own reminders
 * @param {{hour:number,minute:number}|null} o.workoutAt
 * @param {(n:number)=>string|null} [o.snackFor]
 * @param {boolean} o.morningPlan  Pro: "Your plan for today is ready" at 7:30
 *   (type PLAN_TYPE); the other nudges then drop to 1 a day.
 */
export function planCoach({ now = new Date(), pro = false, waterOn = false, programOn = false, workoutAt = null, snackFor = () => null, morningPlan = false }) {
  const out = [];
  const withPlan = pro && morningPlan;
  for (let i = 0; withPlan && i < DAYS_AHEAD; i++) {
    const date = new Date(now);
    date.setDate(date.getDate() + i);
    const t = at(date, 7, 30);
    if (t > now) out.push({ at: t, ...pickFrom(MORNING_PLAN, dayIndex(date)), jack: "hi", kind: "daily_plan", type: PLAN_TYPE });
  }
  if (programOn) return out;
  const nearWorkout = (d) => workoutAt && Math.abs(d.getHours() * 60 + d.getMinutes() - (workoutAt.hour * 60 + workoutAt.minute)) < NEAR_WORKOUT_MIN;
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const date = new Date(now);
    date.setDate(date.getDate() + i);
    const n = dayIndex(date);
    // Day slot: alternates water facts and walk breaks (walks only when the
    // water tracker is on).
    const water = !waterOn && n % 2 === 0;
    const day = water
      ? {
          at: at(date, 11, 30),
          ...pickFrom(WATER, n >> 1),
          jack: "water",
          kind: "water",
        }
      : {
          at: at(date, 15, 30),
          ...pickFrom(WALK_BREAK, n),
          jack: "hi",
          kind: "walk_break",
        };
    // Evening slot (Pro): a snack idea, every third day an evening walk.
    const snack = pro ? snackFor(n) : null;
    const evening = pro
      ? snack && n % 3 !== 0
        ? {
            at: at(date, 17, 15),
            title: "🥗 Evening snack idea",
            body: `Hungry before dinner? Try: ${snack}.`,
            jack: "think",
            kind: "snack",
          }
        : {
            at: at(date, 18, 45),
            ...pickFrom(EVENING_WALK, n),
            jack: "cheer",
            kind: "evening_walk",
          }
      : null;
    const list = [day, evening].filter(Boolean).filter((r) => {
      const h = r.at.getHours();
      return r.at > now && h >= MIN_HOUR && h < MAX_HOUR && !nearWorkout(r.at);
    });
    out.push(...list.slice(0, pro && !withPlan ? 2 : 1));
  }
  return out;
}

const kv = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};
export const coachRemindersOn = () => {
  try {
    return kv()?.getItemSync(OFF_KEY) !== "true";
  } catch {
    return true;
  }
};
export function setCoachRemindersOn(on) {
  try {
    kv()?.setItemSync(OFF_KEY, on ? "false" : "true");
  } catch {}
  return syncCoachReminders();
}

export const morningPlanOn = () => {
  try {
    return kv()?.getItemSync(PLAN_OFF_KEY) !== "true";
  } catch {
    return true;
  }
};
export function setMorningPlanOn(on) {
  try {
    kv()?.setItemSync(PLAN_OFF_KEY, on ? "false" : "true");
  } catch {}
  return syncCoachReminders();
}

let running = null;
let again = false;
let lastUser = null;
/** Rebuilds the next days of coach reminders. Safe to call often; never throws. */
export function syncCoachReminders(user) {
  if (user) lastUser = user;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await rebuild(lastUser);
    } while (again);
  })()
    .catch((e) => Logger.log("[CoachReminders] sync failed:", String(e)))
    .finally(() => {
      running = null;
    });
  return running;
}

async function rebuild(user) {
  const { cancelJack, scheduleJack } = require("./jackNotifications");
  await cancelJack(COACH_TYPE);
  await cancelJack(PLAN_TYPE);
  const coachOn = coachRemindersOn();
  const pro = require("./pro").isProActive();
  const planOn = pro && morningPlanOn();
  if (!coachOn && !planOn) return;
  const P = require("./programs");
  const programOn = P.PROGRAMS.some((p) => {
    if (!p.reminders || !P.remindersOn(p.key)) return false;
    const s = P.programState(p.key);
    return s?.started && s.status !== "finished" && !P.dayNeedsPro(p.key, s.dayNumber);
  });
  let waterOn = false;
  try {
    waterOn = await require("./waterReminder").isWaterTrackingEnabled();
  } catch {}
  let workoutAt = null;
  try {
    workoutAt = require("./workoutReminders").workoutTimeFor(user);
  } catch {}
  const { FAT_LOSS_TIPS } = require("./fatLossTips");
  const plan = planCoach({
    now: new Date(),
    pro,
    morningPlan: planOn,
    waterOn,
    programOn,
    workoutAt,
    snackFor: (n) => FAT_LOSS_TIPS[n % FAT_LOSS_TIPS.length]?.snack || null,
  });
  for (const r of plan) {
    if (r.type === PLAN_TYPE ? !planOn : !coachOn) continue;
    try {
      await scheduleJack({
        type: r.type || COACH_TYPE,
        channel: "general",
        title: r.title,
        body: r.body,
        jack: r.jack,
        when: { kind: "date", date: r.at },
        data: { kind: r.kind },
      });
    } catch (e) {
      Logger.log("[CoachReminders] schedule failed:", String(e));
    }
  }
}

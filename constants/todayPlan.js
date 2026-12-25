import { router } from "expo-router";

import { dailyTargets, eatenToday, getCuisine, getDietPref, localDayKey, mealsFor, suggestCuisine } from "./dietPlan";
import { incrementUserProperty, setUserProperties, trackEvent } from "./mixpanel";
import { BODY_PART_IDS, recommendToday } from "./trainRecommendation";

// ─── Today's plan (Pro): today's workout + today's meals ────────────────────
// Used by the Today's plan screen (app/plan/today.js), the once-a-day pop-up
// (components/pro/TodayPlanPopup.js) and the morning notification.
//
// The workout, in this order:
//   1. a running Pro plan (Fat Loss / Body Sculpt): its day, rest day or done;
//   2. anything already trained today → "done", rest of the day is recovery;
//   3. otherwise "Plan my workout" (constants/trainRecommendation.js) from
//      the last 7 days of workouts.

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

/**
 * @param user      the profile (experience)
 * @param snapshot  homeSnapshot ({ recent, total }) or null
 * @returns {{ kind: "program"|"rest"|"done"|"workout", title, sub, start? }}
 *   start: { program } | { bodyPart, id } — what "Start workout" opens.
 */
export function todayWorkout(user, snapshot, now = new Date()) {
  const P = require("./programs");
  // 1. A Pro plan in progress.
  const running = P.activePrograms().find((s) => s.prog.pro && s.status !== "finished" && !P.dayNeedsPro(s.prog.key, s.dayNumber));
  if (running) {
    const { prog, status, day, next } = running;
    if (status === "rest") {
      return { kind: "rest", title: `${prog.title} · rest day`, sub: `Recovery today. Next: Day ${next?.day}.`, start: { program: prog.key } };
    }
    if (status === "done_today") {
      return {
        kind: "done",
        title: `${prog.title} · Day ${day?.day} done`,
        sub: "Great work. Rest, eat well and sleep.",
        start: { program: prog.key },
      };
    }
    const d = next || day;
    return { kind: "program", title: `${prog.title} · Day ${d?.day}`, sub: d?.title || "Today's workout", start: { program: prog.key } };
  }
  // 2. Already trained today.
  const recent = Array.isArray(snapshot?.recent) ? snapshot.recent : [];
  const today = [
    ...new Set(
      recent
        .filter((w) => w?.dateTime && sameDay(w.dateTime, now))
        .map((w) => w.bodyPart)
        .filter(Boolean),
    ),
  ];
  if (today.length) {
    return { kind: "done", title: `Done today: ${today.join(", ")}`, sub: "Nice! Today's meals help you recover." };
  }
  // 3. Plan my workout.
  try {
    const rec = recommendToday(recent, { experience: user?.experience, hasHistory: (snapshot?.total ?? recent.length) > 0 });
    if (rec?.restAdvised && rec.bodyPart) {
      // A busy week: a light session, or a full rest if anything is sore.
      return {
        kind: "workout",
        title: `Light ${rec.bodyPart} session`,
        sub: rec.why?.[1] || "A light session keeps the habit without adding fatigue.",
        start: { bodyPart: rec.bodyPart, id: rec.id },
      };
    }
    if (rec?.bodyPart) {
      return {
        kind: "workout",
        title: `${rec.bodyPart} workout`,
        sub: rec.why?.[0] || "Picked from your last 7 days.",
        start: { bodyPart: rec.bodyPart, id: rec.id },
      };
    }
  } catch {}
  return {
    kind: "workout",
    title: "Full Body workout",
    sub: "A balanced session for today.",
    start: { bodyPart: "Full Body", id: BODY_PART_IDS["Full Body"] },
  };
}

/** Training today (a pre-workout snack is added): planned or already done. */
export const isWorkoutDay = (w) => w?.kind === "program" || w?.kind === "workout" || w?.kind === "done";

/** Profile with the latest logged weight, for the calorie numbers. */
export async function planProfile(user) {
  let weight = Number(user?.weight) || null;
  try {
    const log = await require("./weightLog").getWeightLog(user?.weight);
    const last = log?.[log.length - 1]?.kg;
    if (Number(last) > 0) weight = Number(last);
  } catch {}
  return { weight, height: user?.height, age: user?.age, gender: user?.gender, goal: user?.goal, days: user?.days };
}

/** Everything the screen and the pop-up need. */
export async function buildTodayPlan(user, snapshot) {
  const profile = await planProfile(user);
  const targets = dailyTargets(profile);
  const workout = todayWorkout(user, snapshot);
  const workoutDay = isWorkoutDay(workout) && workout.kind !== "done";
  // The food style the user picked; until then, a guess from the phone's region.
  const cuisine = getCuisine() || suggestCuisine();
  const meals = mealsFor(targets, { workoutDay, cuisine });
  return { profile, targets, workout, workoutDay, cuisine, meals };
}

// ─── "Is the user following the plan?" ──────────────────────────────────────
const kv = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};
const ACTIVE_DAY_KEY = "plan_active_day_v1";
const PLAN_WORKOUT_KEY = "plan_workout_v1";
const ALL_EATEN_KEY = "plan_all_eaten_v1";

/**
 * Every Today's plan event goes through here, with the same day context, so
 * Mixpanel can tell who follows the plan: meals ticked so far, whether today's
 * workout is done, food style, diet and the hour. Also keeps two user
 * properties: the last action and the number of days with any plan action
 * ("plan_days_followed", counted once a day).
 */
export function trackPlanAction(name, props = {}) {
  try {
    const eaten = eatenToday();
    const day = localDayKey();
    trackEvent(name, {
      meals_eaten_today: Object.keys(eaten).filter((k) => eaten[k]).length,
      cuisine: getCuisine() || suggestCuisine(),
      diet: getDietPref(),
      hour: new Date().getHours(),
      ...props,
    });
    setUserProperties({ last_plan_action: name, last_plan_action_at: new Date().toISOString() });
    if (kv()?.getItemSync(ACTIVE_DAY_KEY) !== day) {
      kv()?.setItemSync(ACTIVE_DAY_KEY, day);
      incrementUserProperty("plan_days_followed", 1);
    }
  } catch {}
}

/** Once a day, when all four meals are ticked. */
export function trackAllMealsEaten(count) {
  try {
    const day = localDayKey();
    if (count < 4 || kv()?.getItemSync(ALL_EATEN_KEY) === day) return;
    kv()?.setItemSync(ALL_EATEN_KEY, day);
    trackPlanAction("Today Plan All Meals Eaten", {});
  } catch {}
}

/**
 * Called when any workout finishes: if it was started from Today's plan in
 * the last 3 hours, returns where from (and forgets it), else null.
 */
export function spendPlanWorkout() {
  try {
    const v = JSON.parse(kv()?.getItemSync(PLAN_WORKOUT_KEY) || "null");
    if (!v) return null;
    kv()?.removeItemSync?.(PLAN_WORKOUT_KEY);
    return Date.now() - v.at < 3 * 3600e3 ? v.source : null;
  } catch {
    return null;
  }
}

/** Pro: puts today's plan on the home-screen widget; clears it otherwise. */
export async function refreshWidgetPlan(user, plan = null) {
  try {
    const { syncWidgetPlan } = require("./widgetPromo");
    const pro = require("./pro");
    if (!pro.isProActive()) return syncWidgetPlan({ plan: null });
    let p = plan;
    if (!p) {
      const { getHomeSnapshot } = require("./homeSnapshot");
      p = await buildTodayPlan(user, (await getHomeSnapshot()).snapshot);
    }
    syncWidgetPlan({ plan: p, diet: getDietPref(), eaten: eatenToday(), proUntil: pro.getProStatus()?.expires || 0 });
  } catch {}
}

/** "Start workout": the Pro plan's screen, or the level picker on Workouts. */
export function startTodayWorkout(workout, source = "today_plan") {
  const s = workout?.start;
  if (!s) return;
  trackPlanAction("Today Plan Workout Started", { source, kind: workout.kind, title: workout.title });
  try {
    kv()?.setItemSync(PLAN_WORKOUT_KEY, JSON.stringify({ source, at: Date.now() }));
  } catch {}
  if (s.program) {
    router.push({ pathname: "/discover/program", params: { key: s.program } });
    return;
  }
  const { switchToTab } = require("./tabNavigation");
  const { openLevelPicker } = require("./levelPicker");
  // From the plan screen: back to the tabs first (it sits on top of them).
  if (router.canGoBack()) router.back();
  switchToTab("Workouts");
  // The Workouts tab registers its picker once it is on screen.
  let tries = 0;
  const tryOpen = () => {
    if (openLevelPicker({ id: s.id, bodyPart: s.bodyPart }) || ++tries > 8) return;
    setTimeout(tryOpen, 250);
  };
  setTimeout(tryOpen, 350);
}

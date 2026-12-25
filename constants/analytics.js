import { Logger } from "./Logger";

// ─── Google Analytics for Firebase ───────────────────────────────────────────
// Two jobs:
//   1. A copy of every Mixpanel event (constants/mixpanel.js calls
//      mirrorEvent), so funnels can be built in Firebase and in BigQuery.
//   2. `workout_completed`, the conversion Google Ads campaigns import.
//
// Google Analytics forbids personal data and is linked to ads, so only the
// properties in SAFE_PARAMS below are copied. Names, chat text, searches, body
// data, food and diet stay out. New property? Add it there on purpose.
//
// Loaded lazily for the same reason as Crashlytics: the package touches its
// native module on import, and a build without it must still boot. Until the
// native module is in the build every call here is a silent no-op.
let _cache = null;
let _missing = false;

// Debug builds send nothing, like Mixpanel. To test in Firebase DebugView, start
// Metro with EXPO_PUBLIC_FIREBASE_DEBUG=1 (see docs/firebase-analytics.md).
const ENABLED = !__DEV__ || process.env.EXPO_PUBLIC_FIREBASE_DEBUG === "1";

const loadAnalytics = () => {
  if (!ENABLED || _missing) return null;
  if (_cache) return _cache;
  try {
    const mod = require("@react-native-firebase/analytics");
    _cache = { mod, an: mod.getAnalytics() };
    return _cache;
  } catch (e) {
    _missing = true; // not in this build: don't retry on every event
    Logger.log("[Analytics] not ready (rebuild required):", String(e));
    return null;
  }
};

/**
 * Logs `workout_completed` once a finished session has been saved.
 *
 * Deliberately coarse — no body part, calories, exercise names or body
 * details — so it stays a measurement signal rather than a copy of the
 * user's workout history (which, per the privacy policy, lives on the device).
 *
 * @param {object} w
 * @param {number} w.exercisesDone     exercises the user completed
 * @param {number} w.exercisesTotal    exercises in the session
 * @param {number} w.durationSec       time from opening the session to finishing
 */
export const logWorkoutCompleted = async ({
  exercisesDone,
  exercisesTotal,
  durationSec,
}) => {
  const a = loadAnalytics();
  if (!a) return;
  try {
    await a.mod.logEvent(a.an, "workout_completed", {
      exercises_done: Number(exercisesDone) || 0,
      exercises_total: Number(exercisesTotal) || 0,
      completion_pct:
        exercisesTotal > 0 ? Math.round((exercisesDone / exercisesTotal) * 100) : 0,
      duration_sec: Math.max(0, Math.round(Number(durationSec) || 0)),
    });
  } catch (e) {
    Logger.log("[Analytics] workout_completed failed:", String(e));
  }
};

// ─── Copy of the Mixpanel events ─────────────────────────────────────────────

const SAFE_PARAMS = new Set([
  // where it came from, and what was tapped
  "source", "from", "via", "how", "reason", "outcome", "action", "type", "kind", "tab", "target", "section",
  "position", "context", "surface", "method", "status", "accepted", "completed", "lastStep", "on", "setting",
  "widget_message", "from_widget", "minutes_since_widget", "seconds", "n", "watched", "screen", "from_background",
  "seconds_on_screen",
  // Pro and purchases
  "is_pro", "pro_trial", "pro_plan", "plan", "plans", "price", "currency", "trial", "trial_days", "offer", "coupon",
  "theme", "timer", "save_pct", "code", "restored", "found", "change", "product", "available", "presale", "final",
  "retry", "session", "pro",
  // workouts and programs, without exercise names or body parts
  "workout_type", "level", "day", "cycle", "exercises", "total", "totalExercises", "completedCount", "atExercise",
  "durationSec", "today_plan", "stars", "workout",
  // Today's plan
  "meal", "option", "meals_eaten_today", "workout_done_today", "count", "hour",
  // quiz
  "correct", "wrong", "skipped",
  // year recap
  "slide",
  // recipes: never the search text, the dish or the veg / non-veg choice
  "results",
  // install source
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "referrer_status", "had_account",
]);

// Shared property names that hold something private in these events.
const UNSAFE_IN = {
  "Coupon Rejected": ["code"], // whatever the user typed
  "Food Marked Eaten": ["product"],
  "Food Scan Result": ["product"],
  "Pushup Event": ["count"],
  "Congrats Share Tapped": ["workout"], // a body part
};

// Firebase already records these itself.
const SKIP_EVENTS = new Set(["App Crashed", "Screen Viewed"]);
const RENAME = { Update: "profile_updated" };

const snake = (s) =>
  String(s)
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase()
    .slice(0, 40);

/** "Paywall Viewed" → "paywall_viewed", or null when it isn't sent. */
export const firebaseEventName = (name) =>
  SKIP_EVENTS.has(name) ? null : RENAME[name] || snake(name);

/** Only the safe properties, in the shape Firebase accepts (25 at most). */
export const firebaseParams = (eventName, props = {}) => {
  const out = {};
  let n = 0;
  for (const [key, v] of Object.entries(props || {})) {
    if (n >= 25) break;
    if (!SAFE_PARAMS.has(key) || UNSAFE_IN[eventName]?.includes(key)) continue;
    if (typeof v === "number" ? !Number.isFinite(v) : typeof v !== "string" && typeof v !== "boolean") continue;
    if (v === "") continue;
    out[snake(key)] = typeof v === "number" ? v : String(v).slice(0, 100);
    n += 1;
  }
  return out;
};

let lastProStatus = null;

/** Never throws and never waits: analytics must not slow down or break a screen. */
export const mirrorEvent = (eventName, props = {}) => {
  const a = loadAnalytics();
  if (!a) return;
  const failed = (e) => Logger.log(`[Analytics] ${eventName} failed:`, String(e));
  try {
    // A user property, so every Firebase report can compare free and Pro users.
    if (typeof props.is_pro === "boolean") {
      const pro = !props.is_pro ? "free" : props.pro_trial ? "trial" : "paid";
      if (pro !== lastProStatus) {
        lastProStatus = pro;
        a.mod.setUserProperty(a.an, "pro_status", pro).catch(failed);
      }
    }
    const name = firebaseEventName(eventName);
    if (name) a.mod.logEvent(a.an, name, firebaseParams(eventName, props)).catch(failed);
  } catch (e) {
    failed(e);
  }
};

/** Firebase's own `screen_view` event, so its screen reports work. */
export const mirrorScreen = (screenName, previous) => {
  const a = loadAnalytics();
  if (!a) return;
  const failed = (e) => Logger.log("[Analytics] screen_view failed:", String(e));
  try {
    const screen = String(screenName).slice(0, 100);
    a.mod
      .logEvent(a.an, "screen_view", {
        screen_name: screen,
        screen_class: screen,
        ...(previous ? { previous_screen: String(previous).slice(0, 100) } : {}),
      })
      .catch(failed);
  } catch (e) {
    failed(e);
  }
};

/** The same random app ID that Mixpanel uses. Never a name or an email. */
export const setAnalyticsUser = (userId) => {
  const a = loadAnalytics();
  if (!a) return;
  const failed = (e) => Logger.log("[Analytics] setUserId failed:", String(e));
  try {
    a.mod.setUserId(a.an, userId ? String(userId) : null).catch(failed);
  } catch (e) {
    failed(e);
  }
};

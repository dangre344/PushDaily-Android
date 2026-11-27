import { workoutListGlobal } from "./Constants";

// ─── Custom workouts ────────────────────────────────────────────────────────
// Users build their own workout from any exercise in the app and save it by
// name. Stored with expo-sqlite/kv-store so the workout player can look one up
// synchronously, exactly like a built-in plan.
//
// Exercises are saved as REFERENCES (source plan + exercise name), never as the
// exercise object: images are require() ids that change between builds. On
// load, references are resolved against the current catalogue; anything that
// no longer exists is dropped, so an app update can never break a saved
// workout.

const KEY = "customWorkouts_v1";

export const CUSTOM_LEVEL = "Custom";
export const MAX_CUSTOM_WORKOUTS = 30;
export const MAX_EXERCISES = 30;
export const NAME_MAX = 28;
export const REPS_MIN = 1;
export const REPS_MAX = 100;
export const TIME_MIN = 5; // seconds
export const TIME_MAX = 300;
// Custom ids live far away from the built-in workoutIds (1..~30).
const ID_BASE = 900000;

export const DEFAULT_LOGO = require("../assets/images/custom/logo.webp");
export const CUSTOM_BANNER = require("../assets/images/custom/banner.webp");
// Listing header: the same poster re-framed for the taller header, so the
// push-up art stays whole instead of being cropped at the sides.
export const CUSTOM_HEADER = require("../assets/images/custom/banner_header.webp");

// Icon choices for a custom workout; "logo" (the app logo) is the default.
export const CUSTOM_ICONS = [
  { id: "logo", color: "#FF6B35" },
  { id: "flame", color: "#EF4444" },
  { id: "barbell", color: "#2E90FA" },
  { id: "body", color: "#8B5CF6" },
  { id: "heart", color: "#EC4899" },
  { id: "flash", color: "#F59E0B" },
  { id: "leaf", color: "#00B894" },
  { id: "moon", color: "#6366F1" },
];
const ICON_IDS = new Set(CUSTOM_ICONS.map((i) => i.id));
export const iconMeta = (id) => CUSTOM_ICONS.find((i) => i.id === id) || CUSTOM_ICONS[0];

// ── Exercise catalogue ─────────────────────────────────────────────────────
// Every exercise in the app, one entry per distinct name (the same move often
// appears in several plans). `ref` points at the first plan it appears in.

const secondsOf = (time) => {
  const v = String(time ?? "").toLowerCase();
  const n = parseInt(v.replace(/[^0-9]/g, ""), 10) || 0;
  return v.includes("m") && !v.includes("s") ? n * 60 : n;
};

const refKey = (ref) => `${ref.workoutId}|${ref.level}|${ref.bodyPart}|${ref.name}`;

let catalogue = null;
let byRef = null;

/** All exercises, de-duplicated by name. Built once, lazily. */
export function getExerciseCatalogue() {
  if (catalogue) return catalogue;
  const seen = new Map();
  byRef = new Map();
  for (const plan of workoutListGlobal) {
    for (const ex of plan.workoutList || []) {
      if (!ex?.name) continue;
      const ref = { workoutId: plan.workoutId, level: plan.level, bodyPart: plan.bodyPart, name: ex.name };
      byRef.set(refKey(ref), { ex, plan });
      const k = ex.name.trim().toLowerCase();
      if (seen.has(k)) {
        const e = seen.get(k);
        if (!e.bodyParts.includes(plan.bodyPart)) e.bodyParts.push(plan.bodyPart);
        continue;
      }
      seen.set(k, {
        key: refKey(ref),
        ref,
        name: ex.name,
        photo: ex.photo,
        timed: !!ex.time && !ex.reps,
        reps: Number(ex.reps) || 10,
        seconds: secondsOf(ex.time) || 30,
        focus: Array.isArray(ex.focus) ? ex.focus : [],
        bodyParts: [plan.bodyPart],
        level: ex.level || plan.level,
      });
    }
  }
  catalogue = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  return catalogue;
}

const resolveRef = (ref) => {
  if (!byRef) getExerciseCatalogue();
  return ref ? byRef.get(refKey(ref)) || null : null;
};

// ── Storage ────────────────────────────────────────────────────────────────

const storage = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(n) || lo)));

export const cleanName = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);

const cleanItem = (it) => {
  if (!it?.ref || !resolveRef(it.ref)) return null;
  const timed = !!it.timed;
  return {
    ref: {
      workoutId: it.ref.workoutId,
      level: String(it.ref.level),
      bodyPart: String(it.ref.bodyPart),
      name: String(it.ref.name),
    },
    timed,
    reps: timed ? undefined : clamp(it.reps, REPS_MIN, REPS_MAX),
    seconds: timed ? clamp(it.seconds, TIME_MIN, TIME_MAX) : undefined,
  };
};

const cleanWorkout = (w) => {
  if (!w || !Number.isFinite(w.workoutId)) return null;
  const items = (Array.isArray(w.items) ? w.items : []).map(cleanItem).filter(Boolean).slice(0, MAX_EXERCISES);
  const name = cleanName(w.name);
  if (!name) return null;
  return {
    workoutId: w.workoutId,
    name,
    icon: ICON_IDS.has(w.icon) ? w.icon : "logo",
    items,
    createdAt: Number(w.createdAt) || Date.now(),
    updatedAt: Number(w.updatedAt) || Date.now(),
  };
};

let cache = null;

function readAll() {
  if (cache) return cache;
  let list = [];
  try {
    const raw = storage()?.getItemSync(KEY);
    list = raw ? JSON.parse(raw) : [];
  } catch {
    list = [];
  }
  cache = (Array.isArray(list) ? list : []).map(cleanWorkout).filter(Boolean);
  return cache;
}

const listeners = new Set();
export const onCustomWorkoutsChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function writeAll(list) {
  cache = list;
  let ok = true;
  try {
    const s = storage();
    if (!s) throw new Error("storage unavailable");
    s.setItemSync(KEY, JSON.stringify(list));
  } catch {
    ok = false;
  }
  listeners.forEach((fn) => {
    try {
      fn(list);
    } catch {}
  });
  return ok;
}

/** Saved custom workouts, newest first. Never throws. */
export const getCustomWorkouts = () =>
  [...readAll()].sort((a, b) => b.updatedAt - a.updatedAt);

export const getCustomWorkout = (workoutId) =>
  readAll().find((w) => w.workoutId === Number(workoutId)) || null;

export const isNameTaken = (name, exceptId) => {
  const n = cleanName(name).toLowerCase();
  return readAll().some((w) => w.name.toLowerCase() === n && w.workoutId !== exceptId);
};

/**
 * Creates or updates a workout. Returns { ok, workout } or { ok:false, error }
 * where error is a user-facing message.
 */
export function saveCustomWorkout({ workoutId, name, icon, items }) {
  const clean = cleanName(name);
  if (!clean) return { ok: false, error: "Give your workout a name." };
  if (isNameTaken(clean, workoutId)) return { ok: false, error: "You already have a workout with this name." };
  const cleanItems = (items || []).map(cleanItem).filter(Boolean);
  if (!cleanItems.length) return { ok: false, error: "Add at least one exercise." };
  if (cleanItems.length > MAX_EXERCISES) return { ok: false, error: `Up to ${MAX_EXERCISES} exercises per workout.` };

  const list = readAll();
  const now = Date.now();
  const existing = workoutId != null ? list.find((w) => w.workoutId === workoutId) : null;
  if (!existing && list.length >= MAX_CUSTOM_WORKOUTS) {
    return { ok: false, error: `You can save up to ${MAX_CUSTOM_WORKOUTS} custom workouts. Delete one to add another.` };
  }
  const nextId = existing
    ? existing.workoutId
    : Math.max(ID_BASE, ...list.map((w) => w.workoutId)) + 1;
  const workout = cleanWorkout({
    workoutId: nextId,
    name: clean,
    icon,
    items: cleanItems,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });
  const next = existing ? list.map((w) => (w.workoutId === nextId ? workout : w)) : [...list, workout];
  if (!writeAll(next)) return { ok: false, error: "Couldn't save on this phone. Please try again." };
  return { ok: true, workout };
}

export function deleteCustomWorkout(workoutId) {
  const list = readAll();
  return writeAll(list.filter((w) => w.workoutId !== Number(workoutId)));
}

// ── Playing ────────────────────────────────────────────────────────────────

/**
 * Turns a saved custom workout into the same shape as a built-in plan, so the
 * listing, player and congrats screens work unchanged. Each exercise carries
 * its source plan so stats still credit the right body part.
 */
export function toPlan(w) {
  if (!w) return null;
  const workoutList = w.items
    .map((it) => {
      const hit = resolveRef(it.ref);
      if (!hit) return null;
      const { ex, plan } = hit;
      const { reps: _r, time: _t, ...rest } = ex;
      return {
        ...rest,
        ...(it.timed ? { time: `${it.seconds}s` } : { reps: it.reps }),
        _srcWorkoutId: plan.workoutId,
        _srcBodyPart: plan.bodyPart,
        _srcLevel: plan.level,
      };
    })
    .filter(Boolean);
  return {
    bodyPart: w.name,
    level: CUSTOM_LEVEL,
    workoutId: w.workoutId,
    custom: true,
    icon: w.icon,
    calories: workoutList.reduce((s, e) => s + (Number(e.calories) || 0), 0),
    img: CUSTOM_BANNER,
    headerImg: CUSTOM_HEADER,
    workoutList,
  };
}

const norm = (s) => String(s ?? "").toLowerCase().trim();

/** Finds a built-in or custom plan by the params the screens pass around. */
export function findPlan(id, name, level) {
  if (norm(level) === "pro") {
    // Lazy require: proSessions imports the big Constants module too.
    return require("./proSessions").getProSession(id);
  }
  if (norm(level) === "program") {
    // A day of a beginner plan (First Push-Up / First Pull-Up).
    return require("./programs").getProgramPlan(id);
  }
  if (norm(level) === norm(CUSTOM_LEVEL)) {
    const plan = toPlan(getCustomWorkout(id));
    return plan && plan.workoutList.length ? plan : null;
  }
  return (
    workoutListGlobal.find(
      (p) =>
        Number(p.workoutId) === Number(id) &&
        norm(p.bodyPart) === norm(name) &&
        norm(p.level) === norm(level),
    ) || null
  );
}

/** Rough minutes for a list of exercises (work + 30 s rest each). */
export const estimateMinutes = (items) => {
  const sec = (items || []).reduce(
    (s, it) => s + (it.timed ? Number(it.seconds) || 30 : (Number(it.reps) || 10) * 3) + 30,
    0,
  );
  return Math.max(1, Math.round(sec / 60));
};

/** Name + photo for a saved exercise reference (null if it no longer exists). */
export function exerciseInfo(ref) {
  const hit = resolveRef(ref);
  return hit ? { name: hit.ex.name, photo: hit.ex.photo, bodyPart: hit.plan.bodyPart } : null;
}

/** Body parts in app order, for the exercise picker's filter chips. */
export function catalogueBodyParts() {
  const seen = [];
  for (const p of workoutListGlobal) if (!seen.includes(p.bodyPart)) seen.push(p.bodyPart);
  return seen;
}

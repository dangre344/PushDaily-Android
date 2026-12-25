// ─── Workout settings ───────────────────────────────────────────────────────
// Stored with expo-sqlite/kv-store so the workout player can read them
// synchronously (no flash of the old value). Every read falls back to the
// default, so a missing or corrupt value can never break a workout.

const KEY = "workoutSettings_v1";

export const PREP_OPTIONS = [0, 5, 10, 15, 20, 30];
export const REST_OPTIONS = [10, 15, 20, 30, 45, 60, 90];
export const VOICE_OPTIONS = [
  { id: "female", label: "Soft female", sub: "Calm and gentle" },
  { id: "male", label: "Deep male", sub: "Strong coach voice" },
  { id: "system", label: "Phone default", sub: "Your phone's own voice" },
];

export const DEFAULTS = {
  prepSeconds: 10,
  restSeconds: 30,
  alwaysMute: false,
  coachTips: true,
  voice: "female",
};

const storage = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};

const valid = {
  prepSeconds: (v) => PREP_OPTIONS.includes(v),
  restSeconds: (v) => REST_OPTIONS.includes(v),
  alwaysMute: (v) => typeof v === "boolean",
  coachTips: (v) => typeof v === "boolean",
  voice: (v) => VOICE_OPTIONS.some((o) => o.id === v),
};

let cache = null;

/** All settings, always complete and valid. Never throws. */
export function getWorkoutSettings() {
  if (cache) return cache;
  let saved = {};
  try {
    const raw = storage()?.getItemSync(KEY);
    if (raw) saved = JSON.parse(raw) || {};
  } catch {
    saved = {};
  }
  const out = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) {
    if (valid[k](saved[k])) out[k] = saved[k];
  }
  cache = out;
  return out;
}

const listeners = new Set();
export const onWorkoutSettingsChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Saves one setting. Invalid values are ignored. Returns the new settings. */
export function setWorkoutSetting(key, value) {
  if (!valid[key] || !valid[key](value)) return getWorkoutSettings();
  const next = { ...getWorkoutSettings(), [key]: value };
  cache = next;
  try {
    storage()?.setItemSync(KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((fn) => {
    try {
      fn(next);
    } catch {}
  });
  return next;
}

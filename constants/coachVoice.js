import * as Speech from "expo-speech";

import { Logger } from "./Logger";
import { getWorkoutSettings, onWorkoutSettingsChange } from "./workoutSettings";

// ─── Coach voice ────────────────────────────────────────────────────────────
// The voice follows Workout Settings: soft female (default), deep male, or the
// phone's own voice. The best matching installed voice is picked once per
// choice and cached. If the phone has no match, its default voice is used with
// a pitch nudge towards the chosen style.

// Known voices, best first: Google TTS ids (most Android phones; "-local"
// variants work offline) and iOS voice names.
const VOICES = {
  female: [
    "en-in-x-ena", "en-in-x-ene", "en-us-x-sfg", "en-us-x-tpf", "en-us-x-iob",
    "en-gb-x-gba", "en-gb-x-gbc", "en-au-x-afh",
    "veena", "samantha", "karen", "moira", "serena", "kate", "tessa",
  ],
  male: [
    "en-us-x-iom", "en-us-x-tpd", "en-us-x-iol", "en-gb-x-rjs", "en-gb-x-gbd", "en-au-x-aud",
    "rishi", "aaron", "daniel", "arthur", "gordon", "fred", "tom", "alex",
  ],
};

// Pitch multipliers: matched voice / no match found.
const PITCH = {
  female: { match: 1.0, fallback: 1.05 },
  male: { match: 0.8, fallback: 0.7 },
  system: { match: 1.0, fallback: 1.0 },
};
// Soft female speaks a touch slower.
const RATE = { female: 0.95, male: 1, system: 1 };

let chosenFor = null; // the setting the cache below was built for
let chosen = null; // { identifier, language }
let pitchScale = 1;
let loading = null;

const rank = (v, style) => {
  const id = `${v.identifier || ""} ${v.name || ""}`.toLowerCase();
  const list = VOICES[style] || [];
  const i = list.findIndex((m) => id.includes(m));
  if (i >= 0) return i * 2 + (id.includes("network") ? 1 : 0); // prefer offline
  if (style === "female" && /female/.test(id)) return 100;
  if (style === "male" && /(^|[^e])male/.test(id)) return 100;
  return -1;
};

const currentStyle = () => getWorkoutSettings().voice || "female";

/** Picks the voice for the current setting (call early). Never throws. */
export const prepareCoachVoice = () => {
  const style = currentStyle();
  if (chosenFor === style && loading) return loading;
  chosenFor = style;
  chosen = null;
  pitchScale = PITCH[style]?.fallback ?? 1;
  if (style === "system") {
    loading = Promise.resolve();
    return loading;
  }
  loading = Speech.getAvailableVoicesAsync()
    .then((voices) => {
      if (chosenFor !== style) return; // setting changed meanwhile
      const best = (voices || [])
        .filter((v) => /^en/i.test(v.language || "") && rank(v, style) >= 0)
        .sort((a, b) => rank(a, style) - rank(b, style))[0];
      if (best) {
        chosen = { identifier: best.identifier, language: best.language };
        pitchScale = PITCH[style].match;
      }
      Logger.log("[CoachVoice]", style, best ? best.identifier : "no match — pitch fallback");
    })
    .catch((e) => Logger.log("[CoachVoice] voice list failed:", String(e)));
  return loading;
};

onWorkoutSettingsChange(() => prepareCoachVoice());

/**
 * Speech options for the coach: merges the chosen voice into `options`.
 * `options.pitch` / `options.rate` are relative (1 = the coach's normal).
 */
export const coachVoice = (options = {}) => {
  prepareCoachVoice();
  const style = chosenFor || "female";
  return {
    ...options,
    language: chosen?.language || "en-US",
    ...(chosen ? { voice: chosen.identifier } : null),
    pitch: (options.pitch ?? 1) * pitchScale,
    rate: (options.rate ?? 1) * (RATE[style] ?? 1),
  };
};

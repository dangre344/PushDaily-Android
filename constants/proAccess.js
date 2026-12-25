import { isProActive } from "./pro";
import { PRO_LOCKED } from "./proSessions";

// ─── Access to Pro sessions ─────────────────────────────────────────────────
// Pro members get everything. Anyone else watches VIDEOS_PER_PLAY rewarded
// videos, back to back, right when they press Start on a Pro workout; the
// workout then starts at once and the unlock is used up.
//
// Nothing is saved: leaving the screen (or the unlock sheet) and coming back
// means watching again. (AdMob itself has no rule against showing the video
// again; the old 3-hour pass was this app's own choice.) The tiny in-memory
// pass only bridges "video finished" → "workout started" a moment later.

// What the user is told: 2 short videos. They come as ONE rewarded ad: the
// ad unit has ad pods on in AdMob, which plays 2 videos back to back in a
// single ad (when AdMob has two to serve; otherwise it's one video).
export const VIDEOS_PER_PLAY = 2;
// What the app actually requests per unlock. Keep at 1 while ad pods are on,
// or users would sit through two pods (four videos).
export const ADS_PER_UNLOCK = 1;
const PASS_VALID_MS = 2 * 60000; // just long enough to reach the player

const passes = {}; //   { [key]: expiresAt }   — memory only
const progress = {}; // { [key]: videos watched in the open sheet } — memory only

/** True when a just-earned unlock is waiting to be used for this plan. */
export const hasPass = (key) => (Number(passes[key]) || 0) > Date.now();

/** Videos watched in the unlock sheet that is open right now. */
export const videosWatched = (key) => Math.min(Number(progress[key]) || 0, ADS_PER_UNLOCK);

/** Forget partial progress: called whenever the unlock sheet opens. */
export const resetVideos = (key) => {
  delete progress[key];
};

/** Records one watched video; after the last one grants the pass. */
export function recordVideo(key) {
  const n = videosWatched(key) + 1;
  if (n >= ADS_PER_UNLOCK) {
    delete progress[key];
    passes[key] = Date.now() + PASS_VALID_MS;
    return { watched: ADS_PER_UNLOCK, unlocked: true };
  }
  progress[key] = n;
  return { watched: n, unlocked: false };
}

const admitted = {}; // { [key]: until } the player may open after a used pass

/** Uses up the pass when the workout actually starts. */
export function consumePass(key) {
  delete passes[key];
  admitted[key] = Date.now() + 10 * 60000;
}

/**
 * Final check in the workout player, which a link can open directly: Pro, an
 * unlock used just now, or a free plan. Pro program days need Pro (no video).
 */
export function canPlay(plan) {
  if (!plan) return true;
  if (plan.program) {
    try {
      return !require("./programs").dayNeedsPro(plan.program.key, plan.program.day);
    } catch {
      return false;
    }
  }
  const key = proKeyOf(plan);
  return !key || !PRO_LOCKED || isProActive() || hasPass(key) || (Number(admitted[key]) || 0) > Date.now();
}

// Built-in programs that are Pro too: every level is behind one rewarded
// video per play (or Pro). Keyed by bodyPart; `key` names the pass.
export const PRO_PROGRAMS = {
  "Kegel Stamina": {
    key: "prog_kegel",
    perks: [
      { icon: "shield-checkmark", label: "Stronger pelvic floor" },
      { icon: "heart", label: "Better control" },
      { icon: "timer", label: "Short daily routine" },
    ],
  },
};

/** The pass key for a Pro session or Pro program; null for free plans. */
export const proKeyOf = (plan) =>
  plan?.pro ? plan.key || null : PRO_PROGRAMS[plan?.bodyPart]?.key || null;

/** True for anything that shows a PRO tag (session or program). */
export const isProPlan = (plan) => !!proKeyOf(plan);

/** Can the user start this plan right now? Free plans are always open. */
export const hasAccess = (plan) => {
  const key = proKeyOf(plan);
  return !key || !PRO_LOCKED || isProActive() || hasPass(key);
};

/** Use up the video pass when a Pro plan starts (members need none). */
export const spendPassFor = (plan) => {
  const key = proKeyOf(plan);
  if (key && !isProActive()) consumePass(key);
};

/**
 * What the unlock sheet needs for a plan: sessions as they are; a Pro program
 * gets its pass key, perks and an estimated length.
 */
export function unlockTarget(plan) {
  if (!plan) return null;
  if (plan.pro) return plan;
  const meta = PRO_PROGRAMS[plan.bodyPart];
  if (!meta) return null;
  const list = plan.workoutList || [];
  const seconds = list.reduce((t, e) => {
    const sec = parseInt(String(e?.time ?? "").replace(/[^0-9]/g, ""), 10);
    return t + (sec > 0 ? sec : (Number(e?.reps) || 10) * 3) + 30;
  }, 0);
  return {
    ...plan,
    key: meta.key,
    perks: meta.perks,
    difficulty: plan.level,
    minutes: Math.max(1, Math.round(seconds / 60)),
    calories: Number(plan.calories) || 0,
    workoutList: list,
  };
}

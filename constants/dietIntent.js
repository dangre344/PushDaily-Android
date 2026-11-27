// Is this chat question about diet / nutrition? Diet guidance is a Pro
// feature. Kept deliberately specific: "how many calories does a plank burn"
// is a workout question, "what should I eat to lose belly fat" is diet.
// The Worker uses the same rules (server/trainer-worker/worker.js) — keep both in sync.

const DIET = [
  /\b(diet|dieting|meal ?plan|meal prep|nutrition|nutritionist|macros?|micros?)\b/i,
  /\b(what|which|how much|how many|best|good|healthy)\b.{0,30}\b(eat|eating|food|foods|breakfast|lunch|dinner|snack|snacks)\b/i,
  /\b(eat|eating)\b.{0,25}\b(lose|gain|bulk|cut|before|after|for)\b/i,
  /\b(recipe|recipes|protein (intake|shake|powder|food|rich)|calorie (deficit|surplus|intake)|daily calories)\b/i,
  /\b(keto|intermittent fasting|vegan diet|veg diet|carbs?|sugar intake|cheat meal|supplements?|creatine|whey)\b/i,
];

export const isDietQuestion = (text) => {
  const t = String(text || "").slice(0, 500);
  return DIET.some((re) => re.test(t));
};

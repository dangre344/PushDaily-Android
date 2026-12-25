// ─── Injuries ──────────────────────────────────────────────────────────────
// Chosen at signup (or Edit profile). "none" is the default, so users with no
// injuries never have to tap anything.

export const INJURIES = [
  { id: "none", label: "No injuries", emoji: "✅", color: "#00B894" },
  { id: "neck", label: "Neck", emoji: "🦒", color: "#8B5CF6" },
  { id: "shoulder", label: "Shoulder", emoji: "🤷", color: "#2E90FA" },
  { id: "upper_back", label: "Upper back", emoji: "🧍", color: "#0EA5E9" },
  { id: "lower_back", label: "Lower back", emoji: "🪑", color: "#F59E0B" },
  { id: "elbow", label: "Elbow", emoji: "💪", color: "#EF4444" },
  { id: "wrist", label: "Wrist", emoji: "✋", color: "#EC4899" },
  { id: "hip", label: "Hip", emoji: "🦴", color: "#14B8A6" },
  { id: "knee", label: "Knee", emoji: "🦵", color: "#FF6B35" },
  { id: "ankle", label: "Ankle / foot", emoji: "🦶", color: "#6366F1" },
];

const LABEL = Object.fromEntries(INJURIES.map((i) => [i.id, i.label]));

/** Real injuries only (drops "none" and unknown ids). Never throws. */
export const activeInjuries = (list) =>
  Array.isArray(list) ? list.filter((id) => id !== "none" && LABEL[id]) : [];

export const injuryLabels = (list) => activeInjuries(list).map((id) => LABEL[id]);

// Which injuries each workout loads. Recovery workouts are built for them.
const STRESS = {
  Chest: ["shoulder", "elbow", "wrist"],
  Shoulder: ["shoulder", "neck", "elbow"],
  Back: ["upper_back", "lower_back", "shoulder"],
  Arms: ["elbow", "wrist", "shoulder"],
  Abs: ["lower_back", "neck", "hip"],
  Legs: ["knee", "hip", "ankle", "lower_back"],
  Glutes: ["hip", "knee", "lower_back"],
  HIIT: ["knee", "ankle", "lower_back", "shoulder", "wrist"],
  "Full Body": ["knee", "ankle", "lower_back", "shoulder", "wrist"],
  "Upper Body": ["shoulder", "elbow", "wrist", "neck"],
  "Posture Correction": ["neck", "upper_back"],
};

/** Injury labels that this workout may aggravate, e.g. ["Knee"]. */
export const injuriesAffecting = (bodyPart, list) => {
  const mine = activeInjuries(list);
  const hits = (STRESS[bodyPart] || []).filter((id) => mine.includes(id));
  return hits.map((id) => LABEL[id]);
};

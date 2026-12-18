import { Image } from "react-native";

import { workoutListGlobal } from "./Constants";
import { getProSessions } from "./proSessions";
import { discoverItem, PROGRAMS } from "./programs";

// ─── Discover ───────────────────────────────────────────────────────────────
// Browse: curated sections of 3–4 posters (ready-made sessions + a few
// built-in programs). Search: every matching workout and exercise.

const LEVEL_ORDER = { Beginner: 0, Intermediate: 1, Advanced: 2 };
const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const estMinutes = (plan) => {
  const sec = (plan.workoutList || []).reduce((s, ex) => {
    const t = parseInt(String(ex.time ?? "").replace(/[^0-9]/g, ""), 10);
    return s + (t > 0 ? t : (Number(ex.reps) || 10) * 3) + 30;
  }, 0);
  return Math.max(1, Math.round(sec / 60));
};

// Section items: { s: sessionKey }, { p: built-in bodyPart } or
// { g: beginner plan key }, shown in exactly this order.
export const SECTIONS = [
  {
    id: "beginner",
    title: "Beginner friendly",
    subtitle: "Day-by-day plans to your first push-up and pull-up",
    icon: "school",
    color: "#0EA5E9",
    items: [{ g: "pushup" }, { g: "pullup" }, { g: "plank" }],
  },
  {
    id: "burn",
    title: "Burn calories",
    subtitle: "Sweaty sessions that torch fat fast",
    icon: "flame",
    color: "#FF6B35",
    items: [{ g: "fatloss" }, { s: "express7" }, { s: "boxing" }, { s: "cardio10" }],
  },
  {
    id: "core",
    title: "Abs & core",
    subtitle: "A stronger, flatter, more stable middle",
    icon: "body",
    color: "#F43F5E",
    items: [{ s: "bellyfat" }, { s: "killerabs" }, { s: "pelvic" }],
  },
  {
    id: "strength",
    title: "Build strength",
    subtitle: "Bodyweight moves for real muscle",
    icon: "barbell",
    color: "#2563EB",
    items: [{ s: "pushup" }, { s: "booty" }, { s: "legday" }, { s: "arms" }],
  },
  {
    id: "stretch",
    title: "Stretch & mobility",
    subtitle: "Loosen up, move freely, sleep better",
    icon: "leaf",
    color: "#10B981",
    items: [{ s: "morning" }, { p: "Mobility & Flexibility" }, { s: "bedtime" }],
  },
  {
    id: "posture",
    title: "Posture & back care",
    subtitle: "Undo long hours of sitting",
    icon: "accessibility",
    color: "#6366F1",
    items: [{ p: "Posture Correction" }, { s: "back" }],
  },
  {
    id: "moms",
    title: "Pregnancy & new moms",
    subtitle: "Gentle, safe moves before and after baby",
    icon: "heart",
    color: "#EC4899",
    items: [{ p: "Pregnancy" }, { p: "Post Pregnancy" }],
  },
];

// Portrait/square art for built-in workouts shown as Discover cards: the
// body-part photos are near-square already; two others got their own art.
const PROGRAM_TALL = {
  Abs: require("../assets/images/pro/prog_abs_tall.webp"),
  Chest: require("../assets/images/pro/prog_chest_tall.webp"),
  Shoulder: require("../assets/images/shoulder.webp"),
  Back: require("../assets/images/back.webp"),
  Arms: require("../assets/images/arms.webp"),
  Legs: require("../assets/images/legs.webp"),
  "Mobility & Flexibility": require("../assets/images/pro/prog_mobility_tall.webp"),
  "Posture Correction": require("../assets/images/pro/prog_posture_tall.webp"),
  Pregnancy: require("../assets/images/pro/prog_pregnancy_tall.webp"),
  "Post Pregnancy": require("../assets/images/pro/prog_postpartum_tall.webp"),
};
// Program photos with the face near the top: square crops keep the top.
const PROGRAM_TOP = new Set(["Pregnancy", "Post Pregnancy"]);

let index = null;

function buildIndex() {
  if (index) return index;
  const programs = new Map();
  for (const p of workoutListGlobal) {
    const exNames = (p.workoutList || []).map((e) => e?.name).filter(Boolean);
    const focus = (p.workoutList || []).flatMap((e) => e?.focus || []);
    const plan = {
      ...p,
      minutes: estMinutes(p),
      count: exNames.length,
      haystack: norm([p.bodyPart, p.level, ...exNames, ...focus].join(" ")),
    };
    if (!programs.has(p.bodyPart)) {
      const src = Image.resolveAssetSource(p.img) || {};
      programs.set(p.bodyPart, {
        kind: "program",
        bodyPart: p.bodyPart,
        img: p.img,
        tallImg: PROGRAM_TALL[p.bodyPart] || null,
        tallTop: PROGRAM_TOP.has(p.bodyPart),
        // Posters (≈2:1) carry text and must not be cropped; photos can be.
        poster: src.width && src.height ? src.width / src.height > 1.6 : false,
        recovery: !!p.recovery,
        nameKey: norm(p.bodyPart),
        plans: [],
      });
    }
    programs.get(p.bodyPart).plans.push(plan);
  }
  for (const g of programs.values()) {
    g.plans.sort((a, b) => (LEVEL_ORDER[a.level] ?? 9) - (LEVEL_ORDER[b.level] ?? 9));
  }
  const sessions = getProSessions()
    .filter((s) => !s.hidden)
    .map((s) => ({
      ...s,
      kind: "session",
      haystack: norm([s.bodyPart, s.blurb, s.difficulty, ...s.workoutList.map((e) => e.name)].join(" ")),
      nameKey: norm(s.bodyPart),
    }));
  const plans = PROGRAMS.map(discoverItem);
  index = { programs: [...programs.values()], sessions, plans };
  return index;
}

/** The plan of a program to open: the user's level if it exists, else the first. */
export const planForLevel = (program, level) =>
  program.plans.find((p) => p.level === level) || program.plans[0];

/** Browse sections with resolved items (missing ones are skipped). */
export function getSections() {
  const { programs, sessions, plans } = buildIndex();
  return SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items
      .map((it) =>
        it.g
          ? plans.find((x) => x.key === it.g)
          : it.s
            ? sessions.find((x) => x.key === it.s)
            : programs.find((x) => x.bodyPart === it.p),
      )
      .filter(Boolean),
  })).filter((sec) => sec.items.length);
}

/**
 * Search. Returns every matching session and program (name hits first) and
 * every matching exercise with the plans it appears in.
 */
export function search(query) {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length) return { workouts: [], exercises: [] };
  const { programs, sessions, plans } = buildIndex();
  const has = (hay) => words.every((w) => hay.includes(w));
  const rank = (nameKey) => (has(nameKey) ? 0 : 1);

  const workouts = [
    ...plans.filter((p) => has(p.haystack)).map((p) => ({ item: p, score: rank(p.nameKey) })),
    ...sessions.filter((s) => has(s.haystack)).map((s) => ({ item: s, score: rank(s.nameKey) })),
    ...programs
      .filter((g) => g.plans.some((p) => has(p.haystack)))
      .map((g) => ({ item: g, score: rank(g.nameKey) })),
  ]
    .sort((a, b) => a.score - b.score)
    .map((x) => x.item);

  // Exercises: one row per name, remembering every plan that contains it.
  const byName = new Map();
  for (const g of programs) {
    for (const p of g.plans) {
      for (const ex of p.workoutList || []) {
        const k = norm(ex?.name);
        if (!k || !has(`${k} ${norm((ex.focus || []).join(" "))}`)) continue;
        if (!byName.has(k)) byName.set(k, { ex, plans: [] });
        byName.get(k).plans.push(p);
      }
    }
  }
  // Exact name, then starts-with, then name contains, then muscle-only hits.
  const q = words.join(" ");
  const score = (name) => {
    const n = norm(name);
    return n === q ? 0 : n.startsWith(q) ? 1 : has(n) ? 2 : 3;
  };
  const exercises = [...byName.values()]
    .sort((a, b) => score(a.ex.name) - score(b.ex.name) || a.ex.name.localeCompare(b.ex.name))
    .slice(0, 60);

  return { workouts, exercises };
}

/** Params for the workout listing screen; `focus` opens that exercise. */
export const listingParams = (plan, focus) => ({
  selectedBodyPart: JSON.stringify({ id: plan.workoutId, name: plan.bodyPart, level: plan.level }),
  ...(focus ? { focus } : null),
});

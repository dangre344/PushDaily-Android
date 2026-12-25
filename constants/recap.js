import { getDB, initDB } from "../offlinedb/workoutdb";
import { suggestCuisine } from "./dietPlan";
import { Logger } from "./Logger";

// ─── Year recap ("Your 2026") ────────────────────────────────────────────────
// A short story of the user's own year, built only from workouts saved on this
// phone. This New Year only: 20 December 2026 to the end of 9 January 2027 (the
// phone's own time), then it hides itself. For another year, change RECAP.
// Every number is real: no ranks or percentages we can't back up.

const SEEN_KEY = "recap_popup_v1"; // the year whose pop-up was already shown
const POPUP_MIN_WORKOUTS = 3; // fewer than this: the card on Home, no pop-up

const kv = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};

const RECAP = {
  year: 2026,
  from: new Date(2026, 11, 20), // months count from 0: 11 = December
  until: new Date(2027, 0, 10), // hidden from this moment on
};

/** The year to recap right now, or null when the recap isn't running. */
export const recapYear = (now = new Date()) => (now >= RECAP.from && now < RECAP.until ? RECAP.year : null);

// ─── Food, instead of a bare calorie count ───────────────────────────────────
// Rounded, typical calories for one piece. Shown as "about".
const FOODS = {
  pizza: { emoji: "🍕", kcal: 285, one: "pizza slice", many: "pizza slices" },
  burger: { emoji: "🍔", kcal: 300, one: "burger", many: "burgers" },
  donut: { emoji: "🍩", kcal: 260, one: "donut", many: "donuts" },
  icecream: { emoji: "🍨", kcal: 140, one: "scoop of ice cream", many: "scoops of ice cream" },
  cola: { emoji: "🥤", kcal: 140, one: "can of cola", many: "cans of cola" },
  samosa: { emoji: "🥟", kcal: 260, one: "samosa", many: "samosas" },
  gulab: { emoji: "🍮", kcal: 150, one: "gulab jamun", many: "gulab jamuns" },
  cookie: { emoji: "🍪", kcal: 50, one: "small cookie", many: "small cookies" },
};
const ORDER = {
  indian: ["pizza", "samosa", "gulab", "burger", "icecream", "cola"],
  intl: ["pizza", "donut", "burger", "icecream", "cola"],
};

/** Foods worth at least one piece, e.g. { emoji: "🍕", count: 14, label: "pizza slices" }. */
export const foodsFor = (kcal, cuisine = "intl") => {
  const make = (id) => {
    const f = FOODS[id];
    const count = Math.floor(kcal / f.kcal);
    return { id, emoji: f.emoji, count, label: count === 1 ? f.one : f.many };
  };
  const list = (ORDER[cuisine] || ORDER.intl).map(make).filter((f) => f.count >= 1);
  if (list.length) return list;
  const cookie = make("cookie");
  return cookie.count >= 1 ? [cookie] : [];
};

// ─── Counting ────────────────────────────────────────────────────────────────

const SESSION_GAP_MS = 60 * 1000;
const DAY_MS = 86400000;

// Not everyone wants these on a screen they may show to friends.
const PRIVATE_PART = /pregnan|postpartum|kegel|pelvic|recovery|fat/i;
const cleanPart = (s) => String(s || "").split(" · ")[0].trim();
const DECOYS = ["Abs", "Chest", "Legs", "Arms", "Back"];

const PERSONAS = [
  { id: "early", from: 4, emoji: "🌅", title: "Early Bird", now: "Done before most alarms ring.", line: "Done before most alarms rang." },
  { id: "day", from: 11, emoji: "☀️", title: "Daytime Mover", now: "The sun is your spotter.", line: "The sun was your spotter." },
  { id: "evening", from: 16, emoji: "🌇", title: "Evening Warrior", now: "You end the day strong.", line: "You ended your days strong." },
  { id: "night", from: 21, emoji: "🦉", title: "Night Owl", now: "The world sleeps. You move.", line: "The world slept. You moved." },
];
const personaOf = (hour) =>
  PERSONAS.find((p, i) => hour >= p.from && hour < (PERSONAS[i + 1]?.from ?? 24)) || PERSONAS[3];

const topOf = (map) => [...map.entries()].sort((a, b) => b[1] - a[1]);

/**
 * The recap for `year` from raw rows ({ bodyPart, calories, dateTime }, one per
 * exercise). Rows saved together are one workout. Null when there is nothing.
 */
export const buildRecap = (rows, year, cuisine = "intl", now = new Date()) => {
  const list = (rows || [])
    .map((r) => ({ part: cleanPart(r?.bodyPart), kcal: parseInt(r?.calories, 10), at: new Date(r?.dateTime) }))
    .filter((r) => r.at.getFullYear() === year) // local time; drops broken dates too
    .sort((a, b) => a.at - b.at);
  if (!list.length) return null;

  let workouts = 0;
  let calories = 0;
  let last = -Infinity;
  const days = new Set();
  const months = Array(12).fill(0);
  const parts = new Map();
  const personas = new Map();
  for (const r of list) {
    if (r.kcal > 0) calories += r.kcal;
    if (r.part) parts.set(r.part, (parts.get(r.part) || 0) + 1);
    if (r.at - last > SESSION_GAP_MS) {
      workouts += 1;
      months[r.at.getMonth()] += 1;
      const p = personaOf(r.at.getHours()).id;
      personas.set(p, (personas.get(p) || 0) + 1);
    }
    last = r.at.getTime();
    days.add(Math.round(Date.UTC(year, r.at.getMonth(), r.at.getDate()) / DAY_MS));
  }

  let streak = 0;
  let run = 0;
  let prev = null;
  for (const d of [...days].sort((a, b) => a - b)) {
    run = d - prev === 1 && prev !== null ? run + 1 : 1;
    streak = Math.max(streak, run);
    prev = d;
  }

  // Favourite: only when it's a clear winner, so the quiz has one right answer.
  const ranked = topOf(parts).filter(([name]) => !PRIVATE_PART.test(name));
  const clear = ranked.length > 0 && ranked[0][1] > (ranked[1]?.[1] || 0);
  let favourite = null;
  if (clear && workouts >= 2) {
    const name = ranked[0][0];
    const others = [...new Set([...ranked.slice(1).map(([n]) => n), ...DECOYS])].filter((n) => n !== name).slice(0, 2);
    const options = [...others];
    options.splice(workouts % 3, 0, name); // moves around between users
    favourite = { name, options };
  }

  const best = Math.max(...months);
  return {
    year,
    over: now.getFullYear() > year, // picks the wording: "so far" or past tense
    workouts,
    exercises: list.length,
    calories,
    activeDays: days.size,
    streak,
    months,
    bestMonth: months.filter(Boolean).length >= 2 ? months.indexOf(best) : null,
    favourite,
    persona: workouts >= 3 ? PERSONAS.find((p) => p.id === topOf(personas)[0][0]) : null,
    foods: foodsFor(calories, cuisine),
  };
};

/** Reads this year's rows and builds the recap. Never rejects. */
export const loadRecap = async (year = recapYear()) => {
  if (!year) return null;
  try {
    await initDB();
    const rows = await getDB().getAllAsync(
      `SELECT bodyPart, calories, dateTime FROM workouts WHERE dateTime >= ? AND dateTime < ?`,
      [new Date(year, 0, 1).toISOString(), new Date(year + 1, 0, 1).toISOString()],
    );
    return buildRecap(rows, year, suggestCuisine());
  } catch (e) {
    Logger.log("[Recap] could not load:", String(e));
    return null;
  }
};

// ─── Pop-up: once per year ───────────────────────────────────────────────────

export const recapPopupDue = (recap) => {
  if (!recap || recap.workouts < POPUP_MIN_WORKOUTS) return false;
  try {
    const store = kv();
    // No storage means we couldn't remember it: better never than every launch.
    return !!store && store.getItemSync(SEEN_KEY) !== String(recap.year);
  } catch {
    return false;
  }
};

export const markRecapSeen = (year) => {
  try {
    kv()?.setItemSync(SEEN_KEY, String(year));
  } catch {}
};

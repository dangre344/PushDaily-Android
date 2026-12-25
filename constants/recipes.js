import { callBackend } from "./api";
import { localDayKey } from "./dietPlan";
import { Logger } from "./Logger";
import INDEX from "./recipeIndex.json";

// ─── Recipes ──────────────────────────────────────────────────────────────────
// The list (name, photo, calories) ships with the app, so browsing and search
// are instant. Ingredients and steps load when a recipe is opened, through our
// server, and are then kept on the phone. Data: TheMealDB. Calories and macros
// are our own estimates (scripts/recipes/nutrition.js); a recipe without
// reliable amounts has kcal: null and shows none.

const IMAGES = "https://www.themealdb.com/images/media/meals/";
export const SOURCE_URL = "https://www.themealdb.com";
export const MIN_SEARCH = 2;

const plain = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(egg ?plants?|brinjal|baingan)\b/g, "aubergine") // so "egg" doesn't find eggplant
    .trim();

const mealType = (category) => (/^(Breakfast|Dessert|Side|Starter)$/.test(category) ? category : "Lunch & dinner");

export const RECIPES = INDEX.map(([id, name, category, area, diet, photo, mains, kcal, protein, carbs, fat, grams]) => ({
  id: String(id),
  name,
  category,
  area,
  diet, // "v" veg, "e" contains egg, "n" non-veg
  type: mealType(category),
  photo: IMAGES + photo,
  thumb: `${IMAGES + photo}/medium`,
  kcal: kcal ?? null,
  protein,
  carbs,
  fat,
  grams,
  _title: ` ${plain(name)}`,
  _more: ` ${plain(`${mains} ${category} ${area} ${mealType(category)}`)}`,
}));

export const FILTERS = [
  { key: "all", label: "All" },
  { key: "v", label: "Veg", color: "#10B981" },
  { key: "e", label: "Egg", color: "#F59E0B" },
  { key: "n", label: "Non-veg", color: "#E5484D" },
];
export const dietOf = (r) => FILTERS.find((f) => f.key === r.diet) || FILTERS[3];

/** What every recipe event says about the dish. */
export const eventInfo = (r) => ({ recipe: r.name, recipe_id: r.id, category: r.category, cuisine: r.area, diet: r.diet, kcal: r.kcal });

const inFilter = (filter) => (r) => filter === "all" || r.diet === filter;

// Same order all day, a new one tomorrow.
const dayRandom = (id, day) => {
  let h = 2166136261;
  for (const c of `${day}:${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** The list before anything is searched: a fresh mix each day, meals first. */
export const browse = (filter = "all", cuisine = "intl", day = localDayKey()) => {
  const score = (r) =>
    dayRandom(r.id, day) +
    (r.kcal === null ? 2 : 0) +
    (r.category === "Dessert" ? 0.6 : 0) +
    (cuisine === "indian" ? (/^(Beef|Pork)$/.test(r.category) ? 0.8 : r.area === "Indian" ? -0.6 : 0) : 0);
  return RECIPES.filter(inFilter(filter))
    .map((r) => [score(r), r])
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);
};

/** Matches by title first, then by main ingredient, cuisine and meal type. */
export const search = (text, filter = "all") => {
  const words = plain(text).split(" ").filter(Boolean);
  if (words.join("").length < MIN_SEARCH) return null;
  const score = (r) => {
    let s = 0;
    for (const w of words) {
      if (r._title.includes(` ${w}`)) s += 4;
      else if (r._more.includes(` ${w}`)) s += 2;
      else if (w.length > 2 && r._title.includes(w)) s += 1;
      else return 0; // every word has to match something
    }
    return s + (r._title.startsWith(` ${words[0]}`) ? 1 : 0) + (r.kcal === null ? 0 : 0.5);
  };
  return RECIPES.filter(inFilter(filter))
    .map((r) => [score(r), r])
    .filter((x) => x[0] > 0)
    .sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name))
    .map((x) => x[1]);
};

/** Numbered steps from free text: one paragraph, one per line, or "STEP 1". */
export const stepsOf = (text) => {
  const lines = String(text || "")
    .replace(/[\u00ad\u200b-\u200d\ufeff]/g, "")
    .split(/[\r\n]+/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l && !/^(step\s*)?\d+\s*[.:)-]?$/i.test(l) && !/^(method|instructions|directions|preparation)\s*:?$/i.test(l));
  const NUM = /^(?:step\s*)?\d{1,2}\s*[.:)]\s*(?=\D)/i;
  const numbered = lines.filter((l) => NUM.test(l)).length >= 3;
  let steps = [];
  for (const l of lines) {
    const starts = numbered ? NUM.test(l) : !/^[a-z]/.test(l);
    const clean = l.replace(NUM, "").replace(/^step\s*\d+\s*[-–:]?\s*/i, "").replace(/^[▢•*-]\s*/, "").trim();
    if (!clean) continue;
    if (/^(tips?|notes?)$/i.test(steps[steps.length - 1])) steps[steps.length - 1] += `: ${clean}`;
    else if (starts || !steps.length) steps.push(clean);
    else steps[steps.length - 1] += ` ${clean}`;
  }
  // One long block: about two sentences a step reads better.
  if (steps.length <= 2) {
    steps = steps.flatMap((s) => {
      const parts = s.split(/(?<=[a-z)]{2}[.!])\s+(?=[A-Z])/);
      const out = [];
      for (let i = 0; i < parts.length; i += 2) out.push(parts.slice(i, i + 2).join(" "));
      return out;
    });
  }
  return steps;
};

const httpsOnly = (u) => (/^https?:\/\/[^\s]+$/i.test(u || "") ? u.trim().replace(/^http:/i, "https:") : null);

/** The API's answer in the shape the sheet needs, or null if it's unusable. */
export const parseMeal = (m) => {
  if (!m?.idMeal) return null;
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const name = String(m[`strIngredient${i}`] || "").trim();
    if (name) ingredients.push({ name, amount: String(m[`strMeasure${i}`] || "").replace(/\s+/g, " ").trim() });
  }
  const steps = stepsOf(m.strInstructions);
  if (!ingredients.length || !steps.length) return null;
  return { id: String(m.idMeal), ingredients, steps, video: httpsOnly(m.strYoutube), source: httpsOnly(m.strSource) };
};

// The last recipes opened, so they open at once and work offline.
const CACHE_KEY = "recipes_opened_v1";
const KEEP = 25;
const kv = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};
const readCache = () => {
  try {
    const v = JSON.parse(kv()?.getItemSync(CACHE_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

/** Ingredients and steps for one recipe, or null when they can't be loaded. */
export const loadRecipe = async (id) => {
  const saved = readCache().find((r) => r?.id === String(id));
  if (saved?.steps?.length) return saved;
  let meal = (await callBackend("recipe", { id: String(id) }))?.meal;
  if (!meal && __DEV__) {
    // TheMealDB allows its public test key during development only.
    try {
      meal = (await (await fetch(`${SOURCE_URL}/api/json/v1/1/lookup.php?i=${id}`)).json())?.meals?.[0];
    } catch (e) {
      Logger.log("[Recipes] test key failed:", String(e));
    }
  }
  const recipe = parseMeal(meal);
  if (!recipe) return null;
  try {
    kv()?.setItemSync(CACHE_KEY, JSON.stringify([recipe, ...readCache().filter((r) => r?.id !== recipe.id)].slice(0, KEEP)));
  } catch {}
  return recipe;
};

// "Want more recipes?": asked until answered, then never again.
const VOTE_KEY = "recipes_vote_v1";
export const hasVoted = () => {
  try {
    return !!kv()?.getItemSync(VOTE_KEY);
  } catch {
    return true;
  }
};
export const saveVote = (yes) => {
  try {
    kv()?.setItemSync(VOTE_KEY, yes ? "yes" : "no");
  } catch {}
};

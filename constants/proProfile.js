// ─── Pro profile ────────────────────────────────────────────────────────────
// Filled in on the short form shown before the Pro plans. Personalises Jack's
// diet and workout advice. Kept on the phone (expo-sqlite/kv-store).
//
// It also creates the user's PRO ID: a cryptographically random UUID, separate
// from the app's user id (which is guessable and changes on profile edits).
// RevenueCat uses the Pro ID as the customer id, so a purchase always belongs
// to one stable, unguessable identity.

const KEY = "pro_profile_v1";
const ID_KEY = "pro_id_v1";

export const DIETS = [
  { id: "veg", label: "Vegetarian", emoji: "🥗" },
  { id: "egg", label: "Eggetarian", emoji: "🥚" },
  { id: "nonveg", label: "Non-veg", emoji: "🍗" },
  { id: "vegan", label: "Vegan", emoji: "🌱" },
  { id: "jain", label: "Jain", emoji: "🙏" },
];

// Worldwide cuisines, grouped by region. `regions` are ISO country codes
// whose phones get that group suggested first (from the device locale).
export const CUISINE_GROUPS = [
  {
    id: "south_asia",
    label: "South Asia",
    regions: ["IN", "PK", "BD", "LK", "NP"],
    items: [
      { id: "north_indian", label: "North Indian" },
      { id: "south_indian", label: "South Indian" },
      { id: "gujarati", label: "Gujarati" },
      { id: "bengali", label: "Bengali" },
      { id: "maharashtrian", label: "Maharashtrian" },
      { id: "pakistani", label: "Pakistani" },
      { id: "sri_lankan", label: "Sri Lankan" },
      { id: "nepali", label: "Nepali" },
    ],
  },
  {
    id: "east_asia",
    label: "East Asia",
    regions: ["CN", "JP", "KR", "TW", "HK"],
    items: [
      { id: "chinese", label: "Chinese" },
      { id: "japanese", label: "Japanese" },
      { id: "korean", label: "Korean" },
    ],
  },
  {
    id: "se_asia",
    label: "Southeast Asia",
    regions: ["TH", "VN", "PH", "ID", "MY", "SG"],
    items: [
      { id: "thai", label: "Thai" },
      { id: "vietnamese", label: "Vietnamese" },
      { id: "filipino", label: "Filipino" },
      { id: "indonesian", label: "Indonesian / Malay" },
    ],
  },
  {
    id: "middle_east",
    label: "Middle East",
    regions: ["AE", "SA", "QA", "KW", "OM", "BH", "TR", "IR", "EG", "LB", "JO"],
    items: [
      { id: "arabic", label: "Arabic" },
      { id: "turkish", label: "Turkish" },
      { id: "persian", label: "Persian" },
      { id: "lebanese", label: "Lebanese" },
    ],
  },
  {
    id: "europe",
    label: "Europe",
    regions: ["GB", "IE", "FR", "DE", "IT", "ES", "PT", "GR", "NL", "BE", "PL", "SE", "NO", "DK"],
    items: [
      { id: "mediterranean", label: "Mediterranean" },
      { id: "italian", label: "Italian" },
      { id: "british", label: "British" },
      { id: "french", label: "French" },
      { id: "spanish", label: "Spanish" },
      { id: "eastern_european", label: "Eastern European" },
    ],
  },
  {
    id: "americas",
    label: "Americas",
    regions: ["US", "CA", "MX", "BR", "AR", "CO", "CL", "PE"],
    items: [
      { id: "american", label: "American" },
      { id: "mexican", label: "Mexican" },
      { id: "latin_american", label: "Latin American" },
      { id: "caribbean", label: "Caribbean" },
    ],
  },
  {
    id: "africa",
    label: "Africa",
    regions: ["NG", "KE", "ZA", "GH", "ET", "MA", "TZ", "UG"],
    items: [
      { id: "west_african", label: "West African" },
      { id: "east_african", label: "East African" },
      { id: "north_african", label: "North African" },
      { id: "south_african", label: "South African" },
    ],
  },
  {
    id: "other",
    label: "Other",
    regions: [],
    items: [
      { id: "mixed", label: "Mixed / international" },
      { id: "other", label: "Something else" },
    ],
  },
];

export const CUISINES = CUISINE_GROUPS.flatMap((g) => g.items);

/** The group to show first, from the phone's region (falls back to Other). */
export function suggestedCuisineGroup() {
  let region = null;
  try {
    region = require("expo-localization").getLocales?.()?.[0]?.regionCode || null;
  } catch {
    region = null;
  }
  return (region && CUISINE_GROUPS.find((g) => g.regions.includes(String(region).toUpperCase()))) || null;
}

export const COOKING = [
  { id: "none", title: "I don't cook", sub: "Family, cook, canteen or ready meals", icon: "fast-food-outline" },
  { id: "basic", title: "Basics only", sub: "Dal, rice, eggs — simple 15-min dishes", icon: "flame-outline" },
  { id: "good", title: "Comfortable", sub: "I can follow most recipes", icon: "restaurant-outline" },
  { id: "chef", title: "Love cooking", sub: "Happy to try new dishes and meal prep", icon: "star-outline" },
];

export const ACTIVITY = [
  { id: "sitting", label: "Mostly sitting", sub: "Desk job, study" },
  { id: "light", label: "Lightly active", sub: "Some walking" },
  { id: "active", label: "On my feet", sub: "Active job" },
];

export const AVOID = [
  { id: "none", label: "Nothing" },
  { id: "lactose", label: "Lactose" },
  { id: "gluten", label: "Gluten" },
  { id: "nuts", label: "Nuts" },
  { id: "seafood", label: "Seafood" },
  { id: "soy", label: "Soy" },
];

export const MEALS = [2, 3, 4, 5];

export const GOALS = ["Lose Weight", "Build Muscle", "Stay Flexible", "General Fitness"];

const storage = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};

const pickId = (list, v, fallback = null) => (list.some((x) => x.id === v) ? v : fallback);

/** Saved Pro profile, or null if the form was never submitted. Never throws. */
export function getProProfile() {
  try {
    const v = JSON.parse(storage()?.getItemSync(KEY) || "null");
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

export const hasProProfile = () => !!getProProfile()?.submittedAt;

/** The user's Pro ID (null until the form is submitted once). */
export function getProId() {
  try {
    const v = storage()?.getItemSync(ID_KEY);
    // A Firebase uid (28 chars) or a "pd_" + UUID fallback.
    return typeof v === "string" && /^(pd_[0-9a-f-]{36}|[A-Za-z0-9]{20,64})$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Returns the Pro ID, creating it the first time. It is the signed-in
 * Firebase uid when available (verifiable by the server); otherwise a random
 * UUID with the "pd_" prefix.
 */
export function ensureProId() {
  const uid = require("./auth").currentUid();
  if (uid) {
    try {
      storage()?.setItemSync(ID_KEY, uid);
    } catch {}
    return uid;
  }
  const existing = getProId();
  if (existing) return existing;
  let uuid;
  try {
    uuid = require("expo-crypto").randomUUID();
  } catch {
    uuid = null;
  }
  if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid)) {
    // Fallback (only if expo-crypto is missing): still 122 random bits.
    const h = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, "0");
    uuid = `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`;
  }
  const id = `pd_${uuid.toLowerCase()}`;
  try {
    storage()?.setItemSync(ID_KEY, id);
  } catch {}
  return id;
}

/** Validates and saves the form. Returns the stored profile. */
export function saveProProfile(form) {
  const avoid = (Array.isArray(form.avoid) ? form.avoid : []).filter((a) => AVOID.some((x) => x.id === a));
  const clean = {
    diet: pickId(DIETS, form.diet),
    cuisine: pickId(CUISINES, form.cuisine),
    cooking: pickId(COOKING, form.cooking),
    activity: pickId(ACTIVITY, form.activity),
    avoid: avoid.length && !avoid.includes("none") ? avoid : ["none"],
    meals: MEALS.includes(form.meals) ? form.meals : 3,
    targetKg: Number.isFinite(form.targetKg) ? Math.round(form.targetKg * 10) / 10 : null,
    submittedAt: Date.now(),
    proId: ensureProId(),
  };
  try {
    storage()?.setItemSync(KEY, JSON.stringify(clean));
  } catch {}
  return clean;
}

const label = (list, id) => list.find((x) => x.id === id)?.label || list.find((x) => x.id === id)?.title || null;

/** Short, human-readable version for Jack (no ids). */
export function proProfileForCoach() {
  const p = getProProfile();
  if (!p?.submittedAt) return null;
  return {
    diet: label(DIETS, p.diet),
    cuisine: label(CUISINES, p.cuisine),
    cooking: label(COOKING, p.cooking),
    activity: label(ACTIVITY, p.activity),
    avoid: p.avoid?.includes("none") ? [] : p.avoid.map((a) => label(AVOID, a)).filter(Boolean),
    mealsPerDay: p.meals,
    targetKg: p.targetKg,
  };
}

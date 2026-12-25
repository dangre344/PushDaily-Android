// ─── Today's plan: meals sized to the user's calories (Push Daily Pro) ──────
// Everything here is plain arithmetic on a fixed food table, so the numbers
// are the same every time, work offline and can't be invented by an AI.
// Jack (the AI chat) is offered for swaps, not for the numbers.
//
// How the numbers are made:
//   • maintenance = Mifflin-St Jeor BMR × an activity factor from the
//     training days the user picked at signup (kept low: home workouts are
//     short);
//   • target by goal: weight loss = a mild deficit (≤ 500 kcal, ≤ 20 % of
//     maintenance, never below max(BMR, 1200 women / 1500 men)); muscle = a
//     small surplus (≤ 300 kcal); fitness / flexibility = maintenance. No
//     deficit for under-18s or an underweight BMI;
//   • protein: 1.0–1.6 g per kg (by goal) of an adjusted weight (capped at
//     a BMI-25 weight, so overweight users aren't asked for too much); fat
//     25 % of calories; carbs the rest;
//   • meals: each option has fixed items plus one "flex" item (rotis, rice,
//     idlis, eggs…) whose count is chosen to land near that meal's share,
//     and one optional extra (curd, milk, a fruit) for bigger targets. The
//     totals shown are the real sums of what is listed, not the target.
//
// Food values are home-style Indian portions with about a teaspoon of oil,
// rounded from Indian food composition tables (IFCT 2017); the international
// menu uses USDA FoodData Central values for common portions. They are
// estimates, and the screen says so.
//
// Google Play health policy: general healthy-eating guidance, no promised
// results, nothing medical, a doctor note for conditions and pregnancy.

// [label, kcal, protein, carbs, fat, fibre, diet]  diet: v = veg, e = egg, n = meat/fish
const F = {
  roti: ["roti (phulka)", 80, 3, 16, 0.5, 2.5, "v"],
  rice: ["small katori cooked rice (100 g)", 130, 2.7, 28.6, 0.3, 0.4, "v"],
  dal: ["katori dal", 150, 9, 20, 4, 4, "v"],
  rajma: ["katori rajma", 200, 10, 28, 5, 7, "v"],
  chole: ["katori chole", 210, 10, 30, 6, 8, "v"],
  sabzi: ["katori mixed-veg sabzi", 110, 3, 12, 6, 4, "v"],
  palakPaneer: ["katori palak paneer", 230, 12, 8, 17, 3, "v"],
  paneerTikka: ["paneer tikka (75 g)", 210, 13.5, 4, 16, 1, "v"],
  soya: ["katori soya chunk curry", 160, 15, 12, 5, 4, "v"],
  curd: ["katori curd", 90, 5, 7, 4.5, 0, "v"],
  salad: ["plate of salad", 35, 1.5, 7, 0.2, 2.5, "v"],
  chutney: ["2 tbsp coconut chutney", 60, 1, 2, 5.5, 1.5, "v"],
  poha: ["plate poha with peanuts", 270, 6, 45, 7, 3, "v"],
  upma: ["plate vegetable upma", 250, 6, 40, 7, 3, "v"],
  moongChilla: ["moong dal chilla", 110, 6, 14, 3, 2, "v"],
  besanChilla: ["besan chilla", 120, 6, 13, 4.5, 2.5, "v"],
  idli: ["idli", 58, 2, 12, 0.2, 0.8, "v"],
  sambar: ["katori sambar", 90, 4.5, 13, 2.5, 3.5, "v"],
  oats: ["bowl oats cooked in milk (40 g oats)", 270, 12, 38, 7, 4, "v"],
  bread: ["slice whole-wheat bread", 70, 3, 12, 1, 2, "v"],
  pb: ["tbsp peanut butter", 95, 4, 3, 8, 1, "v"],
  milk: ["glass toned milk (200 ml)", 120, 6, 9, 6, 0, "v"],
  banana: ["banana", 105, 1.3, 27, 0.4, 3, "v"],
  apple: ["apple", 95, 0.5, 25, 0.3, 4.4, "v"],
  fruit: ["bowl seasonal fruit", 80, 1, 20, 0.3, 3, "v"],
  chana: ["handful roasted chana (30 g)", 110, 6, 17, 2, 5, "v"],
  makhana: ["bowl roasted makhana (25 g)", 110, 2.5, 19, 2.5, 2, "v"],
  sprouts: ["bowl sprouts chaat", 120, 8, 18, 1.5, 5, "v"],
  chaas: ["glass chaas", 40, 2, 3, 2, 0, "v"],
  almonds: ["8–10 almonds", 70, 2.5, 2.5, 6, 1.5, "v"],
  peanuts: ["handful peanuts (25 g)", 145, 6.5, 4, 12, 2.3, "v"],
  khichdi: ["bowl veg khichdi", 300, 10, 50, 6, 6, "v"],
  vegSoup: ["bowl vegetable soup", 80, 2.5, 12, 2.5, 3, "v"],
  dates: ["dates", 23, 0.2, 6, 0, 0.6, "v"],
  egg: ["boiled egg", 70, 6, 0.5, 5, 0, "e"],
  omelette: ["2-egg veg omelette", 180, 13, 3, 13, 1, "e"],
  eggBhurji: ["egg bhurji (2 eggs)", 190, 13, 3, 14, 1, "e"],
  eggCurry: ["egg curry (2 eggs)", 220, 13, 8, 15, 1.5, "e"],
  chickenCurry: ["chicken curry (150 g chicken)", 280, 32, 6, 14, 1, "n"],
  grilledChicken: ["grilled chicken (120 g)", 200, 36, 0, 6, 0, "n"],
  chickenSoup: ["bowl chicken soup", 120, 14, 6, 4, 0.5, "n"],
  fishCurry: ["fish curry (150 g fish)", 230, 28, 5, 11, 1, "n"],
  // International (US / UK / Europe / Australia), USDA-style portions
  greekYogurt: ["cup Greek yogurt (170 g, 2%)", 150, 20, 8, 4, 0, "v"],
  granola: ["¼ cup granola", 120, 3, 18, 5, 2, "v"],
  berries: ["½ cup berries", 35, 0.5, 8.5, 0.25, 2, "v"],
  yogurtPot: ["small pot Greek yogurt (100 g, 2%)", 90, 10, 4, 2.5, 0, "v"],
  oatmeal: ["bowl oatmeal made with milk (40 g oats)", 270, 12, 38, 7, 4, "v"],
  avocado: ["½ avocado", 120, 1.5, 6, 11, 5, "v"],
  brownRice: ["½ cup cooked brown rice", 110, 2.5, 23, 0.9, 1.8, "v"],
  quinoa: ["½ cup cooked quinoa", 110, 4, 20, 1.8, 2.6, "v"],
  potato: ["medium baked potato", 160, 4, 37, 0.2, 4, "v"],
  tortilla: ["whole-wheat tortilla", 130, 4, 22, 3, 3, "v"],
  pasta: ["½ cup cooked whole-wheat pasta", 88, 3.8, 18.5, 0.4, 3, "v"],
  steamedVeg: ["cup steamed vegetables", 50, 2.5, 10, 0.3, 4, "v"],
  sideSalad: ["side salad with olive oil", 90, 1.5, 6, 7, 2, "v"],
  blackBeans: ["½ cup black beans", 115, 7.5, 20, 0.5, 7.5, "v"],
  lentilSoup: ["bowl lentil soup", 180, 11, 28, 3, 8, "v"],
  beanChili: ["bowl bean chili", 250, 14, 38, 5, 12, "v"],
  tofu: ["tofu stir-fry (100 g tofu)", 155, 13, 5, 9.5, 1.5, "v"],
  hummus: ["¼ cup hummus", 105, 5, 9, 6, 3, "v"],
  veggieSticks: ["cup carrot & cucumber sticks", 35, 1, 8, 0.2, 2.5, "v"],
  cottage: ["½ cup cottage cheese", 90, 12, 4, 2.5, 0, "v"],
  cheese: ["cheese stick", 80, 7, 1, 6, 0, "v"],
  wgToast: ["slice whole-grain toast", 80, 4, 14, 1, 2, "v"],
  scrambled: ["2 scrambled eggs", 190, 13, 2, 14, 0, "e"],
  chickenBreast: ["grilled chicken breast (120 g)", 200, 36, 0, 6, 0, "n"],
  salmon: ["baked salmon (120 g)", 250, 25, 0, 16, 0, "n"],
  tuna: ["can tuna in water (120 g drained)", 130, 29, 0, 1, 0, "n"],
  turkey: ["portion of turkey slices (60 g)", 70, 12, 2, 1.5, 0, "n"],
};

// Meal options: fixed items, one flex item [key, min, max], one optional extra.
const opt = (title, items, flex, extra) => ({ title, items, flex, extra });
const INDIAN = [
  {
    id: "breakfast",
    title: "Breakfast",
    time: "7:30 – 9:30",
    icon: "sunny",
    share: 0.25,
    veg: [
      opt("Moong dal chilla with curd", [["curd", 1]], ["moongChilla", 2, 5], "fruit"),
      opt(
        "Idli, sambar & chutney",
        [
          ["sambar", 1],
          ["chutney", 1],
        ],
        ["idli", 3, 7],
        "milk",
      ),
      opt(
        "Peanut-butter toast with milk",
        [
          ["pb", 1],
          ["milk", 1],
        ],
        ["bread", 1, 4],
        "banana",
      ),
    ],
    nonveg: [
      opt("Veg omelette with toast", [["omelette", 1]], ["bread", 1, 4], "fruit"),
      opt("Egg bhurji with roti", [["eggBhurji", 1]], ["roti", 1, 4], "fruit"),
      opt("Boiled eggs with toast", [["egg", 2]], ["bread", 1, 4], "milk"),
    ],
  },
  {
    id: "lunch",
    title: "Lunch",
    time: "12:30 – 2:00",
    icon: "restaurant",
    share: 0.32,
    veg: [
      opt(
        "Dal, sabzi, roti & salad",
        [
          ["dal", 1],
          ["sabzi", 1],
          ["salad", 1],
        ],
        ["roti", 1, 5],
        "curd",
      ),
      opt(
        "Rajma chawal with salad",
        [
          ["rajma", 1],
          ["salad", 1],
        ],
        ["rice", 1, 5],
        "curd",
      ),
      opt(
        "Palak paneer, roti & salad",
        [
          ["palakPaneer", 1],
          ["salad", 1],
        ],
        ["roti", 1, 5],
        "curd",
      ),
    ],
    nonveg: [
      opt(
        "Chicken curry, roti & salad",
        [
          ["chickenCurry", 1],
          ["salad", 1],
        ],
        ["roti", 1, 5],
        "curd",
      ),
      opt(
        "Fish curry with rice",
        [
          ["fishCurry", 1],
          ["salad", 1],
        ],
        ["rice", 1, 5],
        "curd",
      ),
      opt(
        "Egg curry, rice & salad",
        [
          ["eggCurry", 1],
          ["salad", 1],
        ],
        ["rice", 1, 5],
        "curd",
      ),
    ],
  },
  {
    id: "snack",
    title: "Evening snack",
    time: "4:30 – 6:00",
    icon: "cafe",
    share: 0.13,
    veg: [
      opt("Sprouts chaat", [], ["sprouts", 1, 2], "chaas"),
      opt("Roasted chana with a fruit", [], ["chana", 1, 2], "apple"),
      opt("Makhana with chaas", [["chaas", 1]], ["makhana", 1, 2], "almonds"),
    ],
    nonveg: [
      opt("Boiled eggs with a fruit", [], ["egg", 1, 3], "apple"),
      opt("Chicken soup", [], ["chickenSoup", 1, 2], "fruit"),
      opt("Boiled eggs with chaas", [["chaas", 1]], ["egg", 1, 3], "fruit"),
    ],
  },
  {
    id: "dinner",
    title: "Dinner",
    time: "7:30 – 9:00",
    icon: "moon",
    share: 0.3,
    veg: [
      opt("Veg khichdi with salad", [["salad", 1]], ["khichdi", 1, 2], "curd"),
      opt(
        "Paneer tikka, roti & salad",
        [
          ["paneerTikka", 1],
          ["salad", 1],
        ],
        ["roti", 1, 4],
        "dal",
      ),
      opt(
        "Soya curry, sabzi & roti",
        [
          ["soya", 1],
          ["sabzi", 1],
        ],
        ["roti", 1, 4],
        "curd",
      ),
    ],
    nonveg: [
      opt(
        "Grilled chicken, salad & roti",
        [
          ["grilledChicken", 1],
          ["salad", 1],
        ],
        ["roti", 1, 4],
        "dal",
      ),
      opt(
        "Fish curry, salad & roti",
        [
          ["fishCurry", 1],
          ["salad", 1],
        ],
        ["roti", 1, 4],
        "sabzi",
      ),
      opt(
        "Egg bhurji, salad & roti",
        [
          ["eggBhurji", 1],
          ["salad", 1],
        ],
        ["roti", 1, 4],
        "dal",
      ),
    ],
  },
];

// International menu (US / UK / Europe / Australia and anywhere else).
const INTL = [
  {
    id: "breakfast",
    title: "Breakfast",
    time: "7:00 – 9:00",
    icon: "sunny",
    share: 0.25,
    veg: [
      opt(
        "Greek yogurt bowl",
        [
          ["greekYogurt", 1],
          ["berries", 1],
        ],
        ["granola", 0, 3],
        "almonds",
      ),
      opt("Oatmeal with fruit", [["oatmeal", 1]], ["banana", 0, 1], "almonds"),
      opt(
        "Peanut-butter toast with a banana",
        [
          ["pb", 1],
          ["banana", 1],
        ],
        ["wgToast", 1, 4],
        "berries",
      ),
    ],
    nonveg: [
      opt("Scrambled eggs on toast", [["scrambled", 1]], ["wgToast", 1, 4], "berries"),
      opt(
        "Avocado toast with eggs",
        [
          ["avocado", 1],
          ["wgToast", 1],
        ],
        ["egg", 1, 4],
        "berries",
      ),
      opt(
        "Egg & veggie wrap",
        [
          ["tortilla", 1],
          ["steamedVeg", 1],
        ],
        ["egg", 1, 4],
        "berries",
      ),
    ],
  },
  {
    id: "lunch",
    title: "Lunch",
    time: "12:00 – 1:30",
    icon: "restaurant",
    share: 0.32,
    veg: [
      opt(
        "Lentil soup, salad & toast",
        [
          ["lentilSoup", 1],
          ["sideSalad", 1],
        ],
        ["wgToast", 1, 4],
        "greekYogurt",
      ),
      opt(
        "Bean & rice bowl",
        [
          ["blackBeans", 1],
          ["steamedVeg", 1],
        ],
        ["brownRice", 1, 4],
        "avocado",
      ),
      opt(
        "Tofu stir-fry with rice",
        [
          ["tofu", 1],
          ["steamedVeg", 1],
        ],
        ["brownRice", 1, 4],
        "berries",
      ),
    ],
    nonveg: [
      opt(
        "Grilled chicken & quinoa bowl",
        [
          ["chickenBreast", 1],
          ["sideSalad", 1],
        ],
        ["quinoa", 1, 4],
        "avocado",
      ),
      opt(
        "Tuna & bean wrap",
        [
          ["tuna", 1],
          ["blackBeans", 1],
          ["veggieSticks", 1],
        ],
        ["tortilla", 1, 3],
        "avocado",
      ),
      opt(
        "Chicken, rice & veggies",
        [
          ["chickenBreast", 1],
          ["steamedVeg", 1],
        ],
        ["brownRice", 1, 4],
        "sideSalad",
      ),
    ],
  },
  {
    id: "snack",
    title: "Afternoon snack",
    time: "3:30 – 5:00",
    icon: "cafe",
    share: 0.13,
    veg: [
      opt("Hummus & veggie sticks", [["veggieSticks", 1]], ["hummus", 1, 2], "almonds"),
      opt("Cottage cheese with berries", [["berries", 1]], ["cottage", 1, 2], "almonds"),
      opt("Greek yogurt with berries", [["berries", 1]], ["yogurtPot", 1, 3], "almonds"),
    ],
    nonveg: [
      opt("Boiled eggs & veggie sticks", [["veggieSticks", 1]], ["egg", 1, 3], "apple"),
      opt("Turkey & cheese roll-ups", [["cheese", 1]], ["turkey", 1, 2], "apple"),
      opt("Boiled eggs with a fruit", [], ["egg", 1, 3], "apple"),
    ],
  },
  {
    id: "dinner",
    title: "Dinner",
    time: "6:00 – 8:00",
    icon: "moon",
    share: 0.3,
    veg: [
      opt(
        "Bean chili with a side salad",
        [
          ["beanChili", 1],
          ["sideSalad", 1],
        ],
        ["wgToast", 0, 3],
        "cheese",
      ),
      opt(
        "Veggie pasta with beans",
        [
          ["blackBeans", 1],
          ["steamedVeg", 1],
        ],
        ["pasta", 1, 6],
        "cheese",
      ),
      opt(
        "Tofu, veggies & quinoa",
        [
          ["tofu", 1],
          ["steamedVeg", 1],
        ],
        ["quinoa", 1, 4],
        "sideSalad",
      ),
    ],
    nonveg: [
      opt(
        "Baked salmon, potato & veggies",
        [
          ["salmon", 1],
          ["steamedVeg", 1],
        ],
        ["potato", 0, 2],
        "sideSalad",
      ),
      opt(
        "Chicken stir-fry with rice",
        [
          ["chickenBreast", 1],
          ["steamedVeg", 1],
        ],
        ["brownRice", 1, 4],
        "sideSalad",
      ),
      opt(
        "Grilled chicken, salad & potato",
        [
          ["chickenBreast", 1],
          ["sideSalad", 1],
        ],
        ["potato", 0, 2],
        "steamedVeg",
      ),
    ],
  },
];

/** Food styles. More can be added: a menu in MENUS + an entry here. */
export const CUISINES = {
  indian: { label: "Indian food", sub: "Roti, rice, dal, sabzi, idli, paneer, chicken curry…", flag: "🇮🇳" },
  intl: { label: "International food", sub: "Oatmeal, eggs, yogurt, salads, rice bowls, pasta, chicken…", flag: "🌍" },
};
const MENUS = { indian: INDIAN, intl: INTL };

// Pre-workout on training days (its calories come out of the other meals).
const PRE_WORKOUT = {
  indian: [
    [["banana", 1]],
    [["dates", 4]],
    [
      ["apple", 1],
      ["almonds", 1],
    ],
    [
      ["bread", 1],
      ["pb", 1],
    ],
  ],
  intl: [
    [["banana", 1]],
    [
      ["wgToast", 1],
      ["pb", 1],
    ],
    [
      ["apple", 1],
      ["almonds", 1],
    ],
    [["greekYogurt", 1]],
  ],
};

// ── Calories ────────────────────────────────────────────────────────────────
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
const round10 = (n) => Math.round(n / 10) * 10;

/** Activity factor from training days a week (kept low: short home workouts). */
export const activityFactor = (daysPerWeek) => {
  const d = Number(daysPerWeek) || 0;
  return d >= 5 ? 1.5 : d >= 3 ? 1.4 : d >= 1 ? 1.3 : 1.2;
};

/**
 * Calories and macros for a profile.
 * @param p { weight (kg), height (cm), age, gender, goal, days (array or n) }
 */
export function dailyTargets(p = {}) {
  const weight = num(p.weight) || 65;
  const height = num(p.height) || 165;
  const age = Math.min(90, Math.max(13, num(p.age) || 25));
  const g = String(p.gender || "").toLowerCase();
  const sexAdj = g === "male" ? 5 : g === "female" ? -161 : -78;
  const bmr = 10 * weight + 6.25 * height - 5 * age + sexAdj;
  const days = Array.isArray(p.days) ? p.days.length : Number(p.days) || 0;
  const maintenance = round10(bmr * activityFactor(days));
  const bmi = weight / (height / 100) ** 2;
  const goal = ["weight-loss", "muscle", "flexibility", "fitness"].includes(p.goal) ? p.goal : "fitness";

  let target = maintenance;
  let note = null;
  if (goal === "weight-loss") {
    if (age < 18) note = "Under 18: the plan keeps you at maintenance so you can grow. Move more, eat well.";
    else if (bmi < 18.5) note = "Your BMI is on the low side, so the plan keeps you at maintenance instead of cutting calories.";
    else {
      const floor = Math.max(bmr, g === "male" ? 1500 : 1200);
      target = Math.max(round10(floor), round10(maintenance - Math.min(500, maintenance * 0.2)));
    }
  } else if (goal === "muscle") {
    target = age < 18 ? maintenance : round10(maintenance + Math.min(300, maintenance * 0.1));
  }

  const adjWeight = Math.min(weight, 25 * (height / 100) ** 2);
  const perKg = goal === "weight-loss" ? 1.2 : goal === "muscle" ? 1.6 : 1.0;
  const protein = Math.round(adjWeight * perKg);
  const fat = Math.round((target * 0.25) / 9);
  const carbs = Math.max(0, Math.round((target - protein * 4 - fat * 9) / 4));
  const diff = target - maintenance;
  return {
    goal,
    bmr: Math.round(bmr),
    maintenance,
    target,
    diff,
    bmi: Math.round(bmi * 10) / 10,
    protein,
    carbs,
    fat,
    fibre: Math.round((target / 1000) * 14), // ~14 g per 1000 kcal
    note,
    outlook: outlook(goal, diff, note),
    weight,
  };
}

/** What 28 days at this target usually looks like (never a promise). */
function outlook(goal, diff, note) {
  if (note) return { title: "Keep your weight steady", text: "Eating around maintenance fuels your workouts while you get fitter and stronger." };
  if (goal === "weight-loss" && diff > -150) {
    return {
      title: "Steady eating, more movement",
      text: "Your body already needs fairly few calories, so the plan keeps meals steady and leans on daily walks and your workouts. Bodies differ, so treat it as a guide.",
    };
  }
  if (goal === "weight-loss") {
    const kg = (-diff * 28) / 7700;
    const lo = Math.max(0.5, Math.round(kg * 0.6 * 2) / 2);
    const hi = Math.max(lo + 0.5, Math.round(kg * 2) / 2);
    return {
      title: `About ${lo}–${hi} kg in 28 days`,
      text: "That's a steady, healthy pace if you follow the plan most days. Bodies differ, so treat it as a guide, not a promise.",
    };
  }
  if (goal === "muscle" && diff > 0) {
    return {
      title: "A slow, lean gain",
      text: "Around 0.5–1 kg in 28 days, with your strength workouts. Slow gains are mostly muscle; results differ from person to person.",
    };
  }
  return {
    title: "Keep your weight steady",
    text: "Eating around maintenance fuels your workouts while you get fitter and stronger.",
  };
}

// ── Meals ───────────────────────────────────────────────────────────────────
const sumItems = (items) => {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
  for (const it of items) {
    const f = F[it.key];
    t.kcal += f[1] * it.qty;
    t.protein += f[2] * it.qty;
    t.carbs += f[3] * it.qty;
    t.fat += f[4] * it.qty;
    t.fibre += f[5] * it.qty;
  }
  return { kcal: Math.round(t.kcal), protein: Math.round(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat), fibre: Math.round(t.fibre) };
};

const itemOf = (key, qty) => ({ key, qty, label: labelOf(key, qty) });
function labelOf(key, qty) {
  const name = F[key][0];
  if (qty === 1) return /^[\d½¼]/.test(name) ? name : `1 ${name}`;
  // "½ cup rice" × 3 → "1½ cups rice", never "3 ½ cup" (reads as 3.5 cups).
  const frac = name.match(/^(½|¼) cups? (.*)$/);
  if (frac) {
    const total = qty * (frac[1] === "½" ? 0.5 : 0.25);
    const whole = Math.floor(total);
    const part = { 0.25: "¼", 0.5: "½", 0.75: "¾" }[total - whole] || "";
    return `${whole || ""}${part} ${total > 1 ? "cups" : "cup"} ${frac[2]}`;
  }
  const plural = name
    .replace(/^(small )?(roti|katori|plate|bowl|slice|handful|idli)\b/, "$1$2s")
    .replace(/^glass\b/, "glasses")
    .replace(/^(cup|portion|can)\b/, "$1s")
    .replace(/^medium baked potato\b/, "medium baked potatoes")
    .replace(/tortilla$/, "tortillas")
    .replace(/^cheese stick$/, "cheese sticks")
    .replace(/^boiled egg$/, "boiled eggs")
    .replace(/chilla$/, "chillas");
  return `${qty} ${plural}`;
}

/** One option sized to `kcal`: fixed items, the flex count, maybe the extra. */
export function sizeOption(o, kcal) {
  const fixed = o.items.map(([k, q]) => itemOf(k, q));
  const [fk, min, max] = o.flex;
  // Every flex count, with and without the extra: keep the closest to `kcal`.
  let best = null;
  for (let n = min; n <= max; n++) {
    for (const extra of o.extra ? [false, true] : [false]) {
      const items = [...(n > 0 ? [itemOf(fk, n)] : []), ...fixed, ...(extra ? [itemOf(o.extra, 1)] : [])];
      const total = sumItems(items);
      const err = Math.abs(total.kcal - kcal);
      if (!best || err < best.err) best = { err, items, total };
    }
  }
  const { items, total } = best;
  return { title: o.title, items, ...total, veg: items.every((it) => F[it.key][6] === "v"), egg: items.some((it) => F[it.key][6] === "e") };
}

const dayIndex = (date) => Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 86400000);

/**
 * Today's meals. `workoutDay` adds a pre-workout snack (its calories come
 * out of the other meals). Options rotate by date so each day starts with a
 * different suggestion; all three stay available.
 * Returns { meals: [{ id, title, time, icon, target, veg:[3], nonveg:[3] }], pre }
 */
export function mealsFor(targets, { date = new Date(), workoutDay = false, cuisine = "indian" } = {}) {
  const n = dayIndex(date);
  const menu = MENUS[cuisine] ? cuisine : "indian";
  let pre = null;
  if (workoutDay) {
    const list = PRE_WORKOUT[menu];
    const items = list[n % list.length].map(([k, q]) => itemOf(k, q));
    pre = { title: "Before your workout", time: "30–60 min before", items, ...sumItems(items) };
  }
  // Training day: the pre-workout snack's calories come out of every meal.
  const forMeals = targets.target - (pre ? pre.kcal : 0);
  const meals = MENUS[menu].map((m) => {
    const kcal = forMeals * m.share;
    const rot = (list) => list.map((_, i) => list[(i + n) % list.length]);
    return {
      id: m.id,
      title: m.title,
      time: m.time,
      icon: m.icon,
      target: Math.round(kcal),
      veg: rot(m.veg).map((o) => sizeOption(o, kcal)),
      nonveg: rot(m.nonveg).map((o) => sizeOption(o, kcal)),
    };
  });
  return { meals, pre };
}

/** Totals of the first (suggested) option of every meal, for one diet. */
export function dayTotals(plan, diet = "veg") {
  const items = [...plan.meals.flatMap((m) => m[diet][0].items), ...(plan.pre?.items || [])];
  return sumItems(items);
}

// ── Guidance (static) ───────────────────────────────────────────────────────
/** Friendly rules; examples follow the food style. */
export const rulesFor = (cuisine = "indian") => {
  const intl = cuisine === "intl";
  return [
    ["happy", "80/20 is enough", "Follow the plan on most days. A meal out or a dessert now and then is fine."],
    ["swap-horizontal", "Swap freely", "Any option in the same meal works, and they're all counted. Pick what you have at home."],
    [
      "egg",
      "Protein at every meal",
      intl
        ? "Eggs, yogurt, beans, tofu, chicken or fish. It keeps you full and helps your muscles recover."
        : "Dal, paneer, curd, eggs, chicken or sprouts. It keeps you full and helps your muscles recover.",
    ],
    ["water", "Water before meals", "A glass before each meal helps you notice when you're full."],
    ["time", "Don't skip meals", "Skipping usually leads to overeating later. Smaller, regular meals are easier."],
    ["bed", "Sleep 7–8 hours", "Poor sleep makes cravings stronger. A regular bedtime helps more than any food."],
  ];
};

const MORE = {
  indian: {
    "weight-loss": [
      "Vegetables and salad: fill half your plate",
      "Dal, curd, paneer, eggs, chicken, sprouts",
      "Whole fruits instead of juice",
      "Roasted snacks: chana, makhana",
      "Chaas, lemon water, green tea",
    ],
    muscle: [
      "Protein at every meal: dal, paneer, eggs, chicken, soya",
      "Milk or curd after workouts",
      "Roti, rice, oats and poha for energy",
      "Peanuts, almonds and peanut butter",
      "Bananas and dates before training",
    ],
    fitness: [
      "Dal, sabzi, roti or rice: a balanced thali",
      "Curd, paneer, eggs or chicken daily",
      "2–3 fruits a day",
      "Nuts and seeds, a small handful",
      "Plenty of water",
    ],
    flexibility: [
      "Colourful vegetables and fruits",
      "Dal, curd, paneer or eggs daily",
      "Nuts and seeds for healthy fats",
      "Milk or curd for calcium",
      "Plenty of water",
    ],
  },
  intl: {
    "weight-loss": [
      "Vegetables and salad: fill half your plate",
      "Eggs, Greek yogurt, beans, chicken, fish, tofu",
      "Whole fruits instead of juice",
      "Snacks like veggie sticks, hummus, berries",
      "Water, sparkling water, unsweetened tea",
    ],
    muscle: [
      "Protein at every meal: eggs, chicken, fish, yogurt, tofu, beans",
      "Milk or Greek yogurt after workouts",
      "Oats, rice, potatoes and whole-grain bread for energy",
      "Nuts and peanut butter",
      "A banana before training",
    ],
    fitness: [
      "A balanced plate: protein, whole grains, vegetables",
      "Eggs, yogurt, beans, chicken or fish daily",
      "2–3 fruits a day",
      "Nuts and seeds, a small handful",
      "Plenty of water",
    ],
    flexibility: [
      "Colourful vegetables and fruits",
      "Eggs, yogurt, beans or fish daily",
      "Nuts, seeds and olive oil for healthy fats",
      "Milk, yogurt or cheese for calcium",
      "Plenty of water",
    ],
  },
};
const LESS = {
  indian: {
    "weight-loss": [
      "Fried snacks: samosa, pakoda, namkeen",
      "Sugary tea, cold drinks and packaged juice",
      "Sweets and bakery items",
      "Large portions of rice late at night",
      "Mindless eating in front of screens",
    ],
    muscle: [
      "Skipping breakfast or post-workout food",
      "Too many fried snacks for 'easy calories'",
      "Sugary drinks",
      "Very late, very heavy dinners",
    ],
    other: ["Fried and packaged snacks", "Sugary drinks and sweets", "Very late dinners"],
  },
  intl: {
    "weight-loss": [
      "Fried food: fries, chips, fried chicken",
      "Soda, sweet coffee drinks and juice",
      "Pastries, cookies and candy",
      "Large portions late at night",
      "Mindless eating in front of screens",
    ],
    muscle: ["Skipping breakfast or post-workout food", "Fast food for 'easy calories'", "Sugary drinks", "Very late, very heavy dinners"],
    other: ["Fried and packaged snacks", "Soda and sweets", "Very late dinners"],
  },
};
export const eatMore = (goal, cuisine = "indian") => (MORE[cuisine] || MORE.indian)[goal] || (MORE[cuisine] || MORE.indian).fitness;
export const eatLess = (goal, cuisine = "indian") => {
  const l = LESS[cuisine] || LESS.indian;
  return l[goal] || l.other;
};

/**
 * Daily needs for adults with everyday sources. Indian food: ICMR-NIN (2020);
 * international: US NIH recommended amounts.
 */
export const focusNutrients = (gender, cuisine = "indian") => {
  const female = String(gender || "").toLowerCase() === "female";
  if (cuisine === "intl") {
    return [
      {
        name: "Iron",
        amount: female ? "18 mg" : "8 mg",
        from: "Beans, lentils, spinach, eggs, red meat. Add vitamin C (citrus, peppers) for better absorption.",
      },
      { name: "Calcium", amount: "1,000 mg", from: "Milk, yogurt, cheese, fortified plant milk, tofu." },
      { name: "Vitamin B12", amount: "2.4 µg", from: "Milk, yogurt, eggs, fish, chicken. Vegetarians: dairy or fortified foods daily." },
      { name: "Vitamin D", amount: "Sunlight", from: "15–20 minutes of daylight on your arms and face, plus eggs, oily fish, fortified milk." },
    ];
  }
  return [
    { name: "Iron", amount: female ? "29 mg" : "19 mg", from: "Spinach, rajma, chana, jaggery, eggs, meat. Add lemon for better absorption." },
    { name: "Calcium", amount: "1,000 mg", from: "Milk, curd, paneer, ragi, sesame (til)." },
    { name: "Vitamin B12", amount: "2.5 µg", from: "Milk, curd, eggs, fish, chicken. Vegetarians: dairy daily." },
    { name: "Vitamin D", amount: "Sunlight", from: "15–20 minutes of morning sun on your arms and face." },
  ];
};
export const nutrientSource = (cuisine) =>
  cuisine === "intl" ? "Daily needs for adults from the US NIH." : "Daily needs for adults from ICMR-NIN (2020).";

export const PLAN_DISCLAIMER =
  "Calories and portions are estimates for home-style food, for general fitness guidance only. It is not medical advice: if you have diabetes, a thyroid, kidney or heart condition, are pregnant or breastfeeding, or are under 18, check with your doctor before changing your diet.";

// ── Day state: diet tab and "I ate this" (per calendar day) ────────────────
const kv = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};
const DIET_KEY = "diet_pref_v1";
const DAY_KEY = "diet_day_v1";
export const localDayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Food style: chosen once on the plan screen; suggested from the phone's
// region (no location permission, nothing sent anywhere).
const CUISINE_KEY = "diet_cuisine_v1";
const SOUTH_ASIA = ["IN", "PK", "BD", "NP", "LK", "BT", "MV"];
export const suggestCuisine = () => {
  try {
    const region = require("expo-localization").getLocales?.()?.[0]?.regionCode;
    return SOUTH_ASIA.includes(String(region || "").toUpperCase()) ? "indian" : region ? "intl" : "indian";
  } catch {
    return "indian";
  }
};
/** The chosen style, or null before the user picked one. */
export const getCuisine = () => {
  try {
    const v = kv()?.getItemSync(CUISINE_KEY);
    return MENUS[v] ? v : null;
  } catch {
    return null;
  }
};
export const setCuisine = (c) => {
  try {
    if (MENUS[c]) kv()?.setItemSync(CUISINE_KEY, c);
  } catch {}
};

export const getDietPref = () => {
  try {
    return kv()?.getItemSync(DIET_KEY) === "nonveg" ? "nonveg" : "veg";
  } catch {
    return "veg";
  }
};
export const setDietPref = (d) => {
  try {
    kv()?.setItemSync(DIET_KEY, d === "nonveg" ? "nonveg" : "veg");
  } catch {}
};

/** { [mealId]: { diet, option } } for today; older days are dropped. */
export function eatenToday(day = localDayKey()) {
  try {
    const v = JSON.parse(kv()?.getItemSync(DAY_KEY) || "null");
    return v && v.day === day && v.eaten && typeof v.eaten === "object" ? v.eaten : {};
  } catch {
    return {};
  }
}
export function setEaten(mealId, pick, day = localDayKey()) {
  const eaten = { ...eatenToday(day) };
  if (pick) eaten[mealId] = pick;
  else delete eaten[mealId];
  try {
    kv()?.setItemSync(DAY_KEY, JSON.stringify({ day, eaten }));
  } catch {}
  return eaten;
}

/** A new food style means new meals: today's ticks no longer match. */
export function clearEatenToday() {
  try {
    kv()?.setItemSync(DAY_KEY, JSON.stringify({ day: localDayKey(), eaten: {} }));
  } catch {}
  return {};
}

/** Totals of what was ticked as eaten today. */
export function eatenTotals(plan, eaten) {
  const items = [];
  for (const m of plan.meals) {
    const p = eaten[m.id];
    const o = p && m[p.diet]?.[p.option];
    if (o) items.push(...o.items);
  }
  if (eaten.pre && plan.pre) items.push(...plan.pre.items);
  return sumItems(items);
}

// Seen-today marker for the once-a-day "Today's plan is ready" pop-up.
const SEEN_KEY = "today_plan_seen_v1";
export const planSeenToday = () => {
  try {
    return kv()?.getItemSync(SEEN_KEY) === localDayKey();
  } catch {
    return true;
  }
};
export const markPlanSeen = () => {
  try {
    kv()?.setItemSync(SEEN_KEY, localDayKey());
  } catch {}
};

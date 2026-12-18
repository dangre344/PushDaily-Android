// ─── What to eat around a workout, by time of day (Pro programs) ────────────
// Refuel card on the Congrats screen and the pre-workout reminder.
//
// Google Play health policy: general healthy-eating suggestions only. No
// promised results, nothing medical, "can help" rather than "will". Everyday
// Indian food with a vegetarian option in every list.

const WINDOWS = [
  {
    id: "breakfast",
    from: 4 * 60,
    to: 10 * 60 + 30,
    title: "Refuel with breakfast",
    sub: "A protein-rich breakfast can help you stay full till lunch.",
    eat: ["Poha with peanuts and veggies", "Moong dal chilla", "2 eggs with a toast", "Oats with fruit", "Idli with sambar"],
    avoid: ["Sugary tea with biscuits", "Oily puri or paratha", "Packaged fruit juice"],
  },
  {
    id: "lunch",
    from: 10 * 60 + 30,
    to: 15 * 60,
    title: "Time for a balanced lunch",
    sub: "Start with salad, then dal, sabzi and roti or rice.",
    eat: ["Dal, sabzi and 2 rotis", "Salad first", "Curd or raita", "Paneer, chicken or rajma", "Small bowl of rice with dal"],
    avoid: ["Fried snacks", "Sweets after the meal", "Sugary cold drinks"],
  },
  {
    id: "snack",
    from: 15 * 60,
    to: 19 * 60,
    title: "A light evening snack",
    sub: "Something small now can help you skip the late-night cravings.",
    eat: ["Sprouts chaat", "Roasted chana or makhana", "A glass of chaas", "A fruit with a few peanuts", "Boiled egg"],
    avoid: ["Samosa or pakoda", "Biscuits and namkeen", "Sweet tea or coffee"],
  },
  {
    id: "dinner",
    from: 19 * 60,
    to: 23 * 60,
    title: "Keep dinner light",
    sub: "A lighter dinner 2–3 hours before bed can help you sleep well.",
    eat: ["Dal or khichdi with veggies", "Grilled paneer or chicken with salad", "Vegetable soup and a roti", "Curd"],
    avoid: ["Heavy fried food", "Desserts", "Eating right before bed"],
  },
  {
    id: "late",
    from: 23 * 60,
    to: 28 * 60, // wraps past midnight to 4 am
    title: "Late workout? Keep it small",
    sub: "If you're hungry, have something light and get some sleep.",
    eat: ["Warm milk (haldi doodh)", "A small bowl of curd", "A banana"],
    avoid: ["A full heavy meal", "Caffeine", "Sugary snacks"],
  },
];

/** The refuel suggestion for a finish time (Date, default now). */
export function refuelFor(date = new Date()) {
  let m = date.getHours() * 60 + date.getMinutes();
  if (m < 4 * 60) m += 24 * 60;
  return WINDOWS.find((w) => m >= w.from && m < w.to) || WINDOWS[0];
}

// Quick energy 30–60 minutes before a workout. One per day, in turn.
export const PRE_WORKOUT_FUEL = [
  "a banana",
  "a few dates",
  "an apple or a pear",
  "a small handful of nuts and raisins",
  "a slice of toast with peanut butter",
  "a small bowl of curd with fruit",
  "a glass of chaas with a few roasted chana",
];
export const fuelFor = (day) => PRE_WORKOUT_FUEL[(Math.max(1, Number(day) || 1) - 1) % PRE_WORKOUT_FUEL.length];

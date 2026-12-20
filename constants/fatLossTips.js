// ─── 28-Day Fat Loss: one small habit and one snack idea per day ────────────
// Shown on the plan screen and in the evening snack reminder.
//
// Wording rules (Google Play health & misleading-claims policies):
//   • general healthy-living guidance only, nothing medical
//   • no promised results ("lose X kg"), no "burns fat" claims for food/water
//   • "can help", never "will"
// Snacks are everyday Indian options with a vegetarian choice in each.

export const FAT_LOSS_TIPS = [
  { habit: "Start the day with a glass of water", snack: "Roasted chana, a small handful" },
  { habit: "Add a bowl of salad or sabzi to lunch", snack: "Sprouts chaat with lemon and onion" },
  { habit: "Walk for 10 minutes after dinner", snack: "A fruit and a few peanuts" },
  { habit: "Swap one sugary drink for water or chaas", snack: "A glass of chaas (buttermilk)" },
  { habit: "Eat slowly: put your spoon down between bites", snack: "Roasted makhana, lightly salted" },
  { habit: "Aim for 7–8 hours of sleep tonight", snack: "Cucumber and carrot sticks with curd dip" },
  { habit: "Rest day: enjoy a relaxed walk outside", snack: "A boiled egg or a few paneer cubes" },
  { habit: "Add protein to breakfast: eggs, paneer, curd or dal", snack: "Fruit chaat with a pinch of chaat masala" },
  { habit: "Try a smaller plate at dinner", snack: "Green tea and 5–6 almonds" },
  { habit: "Take the stairs whenever you can", snack: "Two idlis with sambar" },
  { habit: "Finish dinner 2–3 hours before bed", snack: "Corn chaat with tomato and onion" },
  { habit: "Fill half your plate with vegetables", snack: "A small bowl of curd with fruit" },
  { habit: "Stretch for 5 minutes before bed", snack: "Two pieces of dhokla" },
  { habit: "Rest day: plan tomorrow's meals", snack: "Coconut water" },
  { habit: "Pick roti or rice at one meal, not both", snack: "A small moong dal chilla" },
  { habit: "Keep a water bottle where you can see it", snack: "Roasted makhana with spices" },
  { habit: "Choose roasted over fried for snacks today", snack: "Chana chaat with cucumber" },
  { habit: "Walk while you're on phone calls", snack: "An apple with a spoon of peanut butter" },
  { habit: "Cook with a little less oil today", snack: "A small bowl of vegetable poha" },
  { habit: "Light day: an easy walk counts", snack: "A cup of vegetable soup" },
  { habit: "Rest day: notice how your body feels", snack: "Boiled sweet potato (shakarkandi)" },
  { habit: "Have fruit instead of a sweet after lunch", snack: "Guava or an orange" },
  { habit: "Stand up and move for a minute every hour", snack: "A small besan chilla" },
  { habit: "Eat dinner without a screen", snack: "Egg bhurji (1 egg) or tofu bhurji" },
  { habit: "Drink a glass of water before each meal", snack: "A small bowl of oats with fruit" },
  { habit: "Get 10 minutes of morning sunlight", snack: "Sprouts with tomato and lemon" },
  { habit: "Light day: stretch and walk", snack: "A glass of chaas" },
  { habit: "Finish line! Celebrate how far you've come", snack: "Your favourite healthy snack from this plan" },
];

// 28-Day Body Sculpt: its own habits (posture, sleep, self-care). Nothing here
// asks anyone to eat less. Snack ideas are shared with the list above.
const SCULPT_HABITS = [
  "Stand tall: shoulders back, chin level",
  "Drink a glass of water when you wake up",
  "Hold your phone at eye level today",
  "Wash your face before bed",
  "Add protein to breakfast: eggs, paneer, curd or dal",
  "Aim for 7–8 hours of sleep tonight",
  "Rest day: take a relaxed walk outside",
  "Put on sunscreen before you go out",
  "Sit with both feet flat and your back supported",
  "Add a colourful sabzi or salad to lunch",
  "Roll your shoulders 10 times every few hours",
  "Put your phone away 30 minutes before bed",
  "Stretch for 5 minutes before bed",
  "Rest day: do one thing just for you",
  "Have a fruit you enjoy today",
  "Relax your jaw: teeth apart, shoulders down",
  "Stand up and move for a minute every hour",
  "Add dal, curd, eggs or paneer to dinner",
  "Take the stairs when you can",
  "Light day: five slow, deep breaths",
  "Rest day: write down one thing you're proud of",
  "Keep a water bottle where you can see it",
  "Check your posture each time you pass a mirror",
  "Walk while you're on phone calls",
  "Moisturise after your shower",
  "Get 10 minutes of morning sunlight",
  "Light day: stretch and unwind",
  "Finish line! Wear something you feel great in",
];

/** The two habits on every day's checklist, plus the day's own. */
export const DAILY_HABITS = [
  { id: "water", icon: "water", label: "Drink 8 glasses of water" },
  { id: "walk", icon: "walk", label: "Walk for 20 minutes" },
];

/** The day's habit and snack for a program ("fatloss" unless told otherwise). */
export const tipFor = (day, key) => {
  const i = Math.min(Math.max(1, Number(day) || 1), FAT_LOSS_TIPS.length) - 1;
  const tip = FAT_LOSS_TIPS[i];
  return key === "sculpt" ? { ...tip, habit: SCULPT_HABITS[i] } : tip;
};

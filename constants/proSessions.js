import { workoutListGlobal } from "./Constants";

// ─── Pro sessions ───────────────────────────────────────────────────────────
// Ready-made workouts built only from exercises that already exist in the app
// (so every move has its video/photo). Each move names the plan it is taken
// from (`from`) so the right exercise and stats credit are used; `sec` makes a
// move timed, `reps` overrides the count.
//
// Shown in Discover with a PRO badge. They are FREE for now: `PRO_LOCKED`
// flips them behind the paywall once subscriptions exist.

export const PRO_LEVEL = "Pro";
export const PRO_LOCKED = true;
const ID_BASE = 800000;

// Portrait 4:5 art (600 x 750) for Discover cards and the square grid.
const TALL = {
  cardio10: require("../assets/images/pro/cardio10_tall.webp"),
  express7: require("../assets/images/pro/express7_tall.webp"),
  bellyfat: require("../assets/images/pro/bellyfat_tall.webp"),
  killerabs: require("../assets/images/pro/killerabs_tall.webp"),
  lowimpact: require("../assets/images/pro/lowimpact_tall.webp"),
  boxing: require("../assets/images/pro/boxing_tall.webp"),
  pushup: require("../assets/images/pro/pushup_tall.webp"),
  arms: require("../assets/images/pro/arms_tall.webp"),
  booty: require("../assets/images/pro/booty_tall.webp"),
  legday: require("../assets/images/pro/legday_tall.webp"),
  back: require("../assets/images/pro/back_tall.webp"),
  morning: require("../assets/images/pro/morning_tall.webp"),
  bedtime: require("../assets/images/pro/bedtime_tall.webp"),
  pelvic: require("../assets/images/pro/pelvic_tall.webp"),
};
// Tall photo posters whose faces sit near the top: square crops ("See all",
// search) keep the top so heads aren't cut. Others crop from the centre.
const TALL_PHOTO = new Set([
  "cardio10", "express7", "boxing", "lowimpact", "bellyfat", "morning", "bedtime",
]);

// Listing-screen headers (1080 x 684): no text, safe to crop. Also the art
// behind the paywall wall and the unlock sheet.
const HEADERS = {
  cardio10: require("../assets/images/pro/cardio10_header.webp"),
  express7: require("../assets/images/pro/express7_header.webp"),
  bellyfat: require("../assets/images/pro/bellyfat_header.webp"),
  killerabs: require("../assets/images/pro/killerabs_header.webp"),
  lowimpact: require("../assets/images/pro/lowimpact_header.webp"),
  boxing: require("../assets/images/pro/boxing_header.webp"),
  pushup: require("../assets/images/pro/pushup_header.webp"),
  arms: require("../assets/images/pro/arms_header.webp"),
  booty: require("../assets/images/pro/booty_header.webp"),
  legday: require("../assets/images/pro/legday_header.webp"),
  back: require("../assets/images/pro/back_header.webp"),
  desk: require("../assets/images/pro/desk_header.webp"),
  morning: require("../assets/images/pro/morning_header.webp"),
  warmup: require("../assets/images/pro/warmup_header.webp"),
  bedtime: require("../assets/images/pro/bedtime_header.webp"),
  pelvic: require("../assets/images/pro/pelvic_header.webp"),
};

const T = (name, from, sec) => ({ name, from, sec });
const R = (name, from, reps) => ({ name, from, reps });
const M = (name, from) => ({ name, from });

export const PRO_SESSIONS = [
  {
    key: "cardio10",
    perks: [{ icon: "flame", label: "Burns fat fast" }, { icon: "heart", label: "Boosts stamina" }, { icon: "home", label: "No equipment" }],
    title: "10-Min Cardio Blast",
    blurb: "Non-stop moves to get your heart pumping and burn calories fast.",
    difficulty: "All levels",
    tags: ["fatburn", "quick", "beginner"],
    moves: [
      T("Jumping Jacks", "HIIT", 30),
      T("High Knees", "HIIT", 30),
      T("Butt Kicks", "HIIT", 30),
      T("Mountain Climbers", "HIIT", 30),
      T("Skater Steps", "HIIT", 30),
      T("Fast Feet", "HIIT", 30),
      T("Jump Squats", "HIIT", 30),
      T("Plank Jacks", "HIIT", 30),
      T("Burpees (Half)", "HIIT", 30),
      T("Jumping Jacks", "HIIT", 30),
    ],
  },
  {
    key: "express7",
    perks: [{ icon: "timer", label: "Quick full body" }, { icon: "flame", label: "Burns calories" }, { icon: "home", label: "No equipment" }],
    title: "5-Min Express",
    blurb: "Six fast full-body moves, 20 s each. No time is no excuse.",
    difficulty: "All levels",
    tags: ["quick", "fatburn", "strength"],
    moves: [
      T("Jumping Jacks", "Full Body", 20),
      T("Bodyweight Squats", "Full Body", 20),
      T("Push-Ups", "Full Body", 20),
      T("High Knees", "Full Body", 20),
      T("Lunges", "Full Body", 20),
      T("Plank", "Abs", 20),
    ],
  },
  {
    key: "bellyfat",
    perks: [{ icon: "flame", label: "Torches belly fat" }, { icon: "body", label: "Tighter waist" }, { icon: "flash", label: "Cardio + core" }],
    title: "Belly Fat Burner",
    blurb: "Cardio and core back to back to torch calories and tighten your waist.",
    difficulty: "Beginner+",
    tags: ["fatburn", "abs"],
    moves: [
      R("Mountain Climbers", "Abs", 16),
      R("Bicycle Crunches", "Abs", 16),
      T("High Knees", "HIIT", 30),
      T("Plank Jacks", "HIIT", 30),
      R("Reverse Crunches", "Abs", 12),
      M("Burpees (Half)", "HIIT"),
      R("Toe Touches", "Abs", 12),
      M("Plank Shoulder Taps", "Abs"),
      T("Flutter Kicks", "Abs", 30),
    ],
  },
  {
    key: "killerabs",
    perks: [{ icon: "body", label: "Defined six-pack" }, { icon: "shield-checkmark", label: "Stronger core" }, { icon: "trending-up", label: "Advanced burn" }],
    title: "Killer Abs",
    blurb: "An advanced core burner for a stronger, more defined six-pack.",
    difficulty: "Advanced",
    tags: ["abs", "advanced", "strength"],
    moves: [
      R("V-Ups", "Abs", 15),
      T("Hollow Hold", "Abs", 40),
      R("Leg Raises", "Abs", 15),
      R("Bicycle Crunches", "Abs", 20),
      R("Scissor Kicks", "Abs", 16),
      R("Plank to Knee Tap", "Abs", 16),
      T("Side Plank (Left)", "Abs", 30),
      T("Side Plank (Right)", "Abs", 30),
      R("Mountain Climbers", "Abs", 20),
      T("Flutter Kicks", "Abs", 40),
    ],
  },
  {
    key: "lowimpact",
    free: true, // open to everyone — a taste of the sessions
    perks: [{ icon: "walk", label: "No jumping" }, { icon: "heart", label: "Knee friendly" }, { icon: "flame", label: "Still burns fat" }],
    title: "Low-Impact Fat Burn",
    blurb: "No jumping. Kind to knees and quiet enough for any apartment.",
    difficulty: "Beginner",
    tags: ["fatburn", "beginner"],
    moves: [
      T("Marching in Place", "HIIT", 40),
      T("Side Steps", "HIIT", 30),
      R("Bodyweight Squats", "HIIT", 12),
      T("Mountain Climbers (Slow)", "HIIT", 30),
      M("Step Back Lunges", "HIIT"),
      R("Standing Toe Touch", "HIIT", 12),
      R("Squat to Calf Raise", "Legs", 12),
      T("Plank", "HIIT", 30),
      R("Glute Bridges", "Glutes", 12),
    ],
  },
  {
    key: "boxing",
    perks: [{ icon: "hand-left", label: "Fun boxing moves" }, { icon: "flame", label: "High calorie burn" }, { icon: "flash", label: "Faster reflexes" }],
    title: "Boxing Burn",
    blurb: "Punch, move and sweat. A fun shadow-boxing cardio session.",
    difficulty: "Intermediate",
    tags: ["fatburn", "upper", "intermediate"],
    moves: [
      T("Shadow Boxing", "Upper Body", 40),
      T("Punches", "Upper Body", 30),
      T("Punch Combo", "Upper Body", 40),
      M("Skater Steps", "HIIT"),
      T("Punches Fast", "Upper Body", 30),
      M("Squat Pulses", "HIIT"),
      T("Shadow Boxing Fast", "Upper Body", 40),
      M("Plank Jack", "Upper Body"),
    ],
  },
  {
    key: "pushup",
    perks: [{ icon: "barbell", label: "Bigger chest" }, { icon: "fitness", label: "Stronger triceps" }, { icon: "trending-up", label: "More push-ups" }],
    title: "Push-Up Power",
    blurb: "Eight push-up variations to build a bigger chest and stronger triceps.",
    difficulty: "Intermediate+",
    tags: ["strength", "upper", "intermediate"],
    moves: [
      R("Wide Push Ups", "Chest", 12),
      M("Diamond Push Ups", "Chest"),
      M("Decline Push Ups", "Chest"),
      M("Push Up Pulses", "Chest"),
      M("Bench Dips", "Arms"),
      R("Archer Push Ups", "Chest", 10),
      R("Explosive Push Ups", "Chest", 10),
      T("Push Up Hold Bottom", "Chest", 30),
    ],
  },
  {
    key: "arms",
    perks: [{ icon: "fitness", label: "Toned arms" }, { icon: "home", label: "Towel + chair only" }, { icon: "barbell", label: "Biceps & triceps" }],
    title: "Arm Sculpt",
    blurb: "Tone biceps and triceps with just a towel and a chair.",
    difficulty: "All levels",
    tags: ["strength", "upper", "beginner"],
    moves: [
      M("Towel Bicep Curls", "Arms"),
      M("Bench Dips", "Arms"),
      M("Towel Iso Curl Hold", "Arms"),
      R("Close Grip Push Ups", "Arms", 8),
      M("Floor Towel Curls", "Arms"),
      T("Wall Bicep Hold (Isometric)", "Arms", 30),
      T("Forearm Plank Hold", "Arms", 30),
      R("Arm Circles", "Arms", 16),
    ],
  },
  {
    key: "booty",
    perks: [{ icon: "sparkles", label: "Lifted glutes" }, { icon: "body", label: "Both sides worked" }, { icon: "barbell", label: "Shapes hips" }],
    title: "Booty Builder",
    blurb: "Lift and shape your glutes with targeted moves for both sides.",
    difficulty: "Intermediate",
    tags: ["lower", "strength", "women", "intermediate"],
    moves: [
      M("Hip Thrust", "Glutes"),
      R("Donkey Kicks (Left)", "Glutes", 12),
      R("Donkey Kicks (Right)", "Glutes", 12),
      R("Fire Hydrants (Left)", "Glutes", 12),
      R("Fire Hydrants (Right)", "Glutes", 12),
      M("Frog Pumps", "Glutes"),
      M("Curtsy Lunges", "Glutes"),
      R("Bulgarian Split Squats (Left)", "Glutes", 10),
      R("Bulgarian Split Squats (Right)", "Glutes", 10),
      M("Squat Pulses", "Glutes"),
      T("Glute Bridge Hold", "Glutes", 40),
    ],
  },
  {
    key: "legday",
    perks: [{ icon: "walk", label: "Stronger legs" }, { icon: "flame", label: "Big calorie burn" }, { icon: "body", label: "Toned thighs" }],
    title: "Leg Day Burnout",
    blurb: "Squats, lunges and holds for strong, toned legs.",
    difficulty: "Intermediate+",
    tags: ["lower", "strength", "fatburn", "intermediate"],
    moves: [
      M("Jump Squats", "Legs"),
      M("Step Back Lunges", "Legs"),
      M("Plie Squats", "Legs"),
      T("Squat Hold + Pulses", "Legs", 40),
      M("Lateral Lunges", "Legs"),
      M("Skater Bounds", "Legs"),
      R("Calf Raises", "Legs", 16),
      T("Wall Sit", "Legs", 40),
    ],
  },
  {
    key: "back",
    perks: [{ icon: "shield-checkmark", label: "Protects spine" }, { icon: "body", label: "Better posture" }, { icon: "happy", label: "Less back pain" }],
    title: "Strong Back & Spine",
    blurb: "Strengthen your back and protect your spine. Great after long sitting.",
    difficulty: "All levels",
    tags: ["strength", "upper", "stretch", "beginner"],
    moves: [
      R("Superman", "Back", 10),
      M("Prone Y-T Raises", "Shoulder"),
      R("Reverse Snow Angels", "Back", 10),
      R("Bird-Dog", "Back", 10),
      M("Swimmer Kicks", "Back"),
      M("Back Extension Pulses", "Back"),
      T("Superman Hold", "Back", 30),
      T("Cobra Stretch Hold", "Back", 30),
    ],
  },
  {
    key: "desk",
    free: true, // open to everyone — a taste of the sessions
    hidden: true, // off Discover and search; stays so old history still opens
    perks: [{ icon: "desktop", label: "Office friendly" }, { icon: "happy", label: "Less neck pain" }, { icon: "body", label: "Better posture" }],
    title: "Desk Fix",
    blurb: "Undo hours of sitting. Neck, shoulders and posture, mostly standing.",
    difficulty: "All levels",
    tags: ["stretch", "quick", "recovery", "beginner"],
    moves: [
      M("Chin Tucks", "Posture Correction"),
      M("Neck Side Stretch", "Posture Correction"),
      M("Shoulder Rolls", "Posture Correction"),
      M("Shoulder Blade Squeeze", "Posture Correction"),
      R("Wall Angels", "Posture Correction", 10),
      M("Chest Stretch", "Posture Correction"),
      M("Seated Spine Stretch", "Posture Correction"),
      M("Thoracic Rotation", "Posture Correction"),
      M("Wall Posture Hold", "Posture Correction"),
    ],
  },
  {
    key: "morning",
    free: true, // open to everyone — a taste of the sessions
    perks: [{ icon: "sunny", label: "More energy" }, { icon: "leaf", label: "Looser body" }, { icon: "timer", label: "Only 8 min" }],
    title: "Morning Wake-Up Stretch",
    blurb: "Loosen up and start the day feeling light and energised.",
    difficulty: "All levels",
    tags: ["stretch", "quick", "beginner"],
    moves: [
      R("Arm Circles", "Mobility & Flexibility", 12),
      M("Standing Arm Swings", "Mobility & Flexibility"),
      M("Cat Cow Stretch", "Mobility & Flexibility"),
      M("Thoracic Rotation", "Mobility & Flexibility"),
      M("Hip Flexor Stretch", "Mobility & Flexibility"),
      M("Hamstring Stretch", "Mobility & Flexibility"),
      M("Standing Toe Touch", "Mobility & Flexibility"),
      M("Child's Pose Breathing", "Mobility & Flexibility"),
    ],
  },
  {
    key: "warmup",
    free: true, // open to everyone — a taste of the sessions
    hidden: true, // off Discover and search; stays so old history still opens
    perks: [{ icon: "shield-checkmark", label: "Prevents injury" }, { icon: "flash", label: "Ready to train" }, { icon: "timer", label: "Quick and easy" }],
    title: "Quick Warm-Up",
    blurb: "Do this before any workout to warm your muscles and avoid injury.",
    difficulty: "All levels",
    tags: ["quick", "beginner", "stretch"],
    moves: [
      T("Marching in Place", "HIIT", 30),
      R("Arm Circles", "Mobility & Flexibility", 12),
      M("Shoulder Rolls", "Mobility & Flexibility"),
      M("Leg Circles", "Mobility & Flexibility"),
      R("Bodyweight Squats", "HIIT", 10),
      R("Inchworm to Shrug", "Mobility & Flexibility", 6),
      T("Jumping Jacks", "HIIT", 30),
    ],
  },
  {
    key: "bedtime",
    perks: [{ icon: "moon", label: "Sleep better" }, { icon: "leaf", label: "Releases tension" }, { icon: "happy", label: "Calm mind" }],
    title: "Bedtime Stretch",
    blurb: "Slow, calming stretches to release tension and sleep better.",
    difficulty: "All levels",
    tags: ["stretch", "quick", "recovery", "beginner"],
    moves: [
      T("Cobra Stretch Hold", "Mobility & Flexibility", 30),
      T("Child's Pose Breathing", "Mobility & Flexibility", 40),
      T("Seated Spine Stretch", "Mobility & Flexibility", 30),
      M("Hamstring Stretch", "Mobility & Flexibility"),
      M("Hip Flexor Stretch", "Mobility & Flexibility"),
      T("Chest Stretch", "Mobility & Flexibility", 30),
      T("Neck Side Stretch", "Mobility & Flexibility", 30),
    ],
  },
  {
    key: "pelvic",
    perks: [{ icon: "shield-checkmark", label: "Pelvic strength" }, { icon: "body", label: "Stronger core" }, { icon: "heart", label: "Gentle & safe" }],
    title: "Women's Core & Pelvic Floor",
    blurb: "Gentle core and pelvic-floor work for strength, control and posture.",
    difficulty: "Beginner",
    tags: ["women", "abs", "beginner"],
    moves: [
      M("Kegel Breathing", "Kegel Stamina"),
      M("Bridge with Kegel", "Kegel Stamina"),
      M("Dead Bug", "Kegel Stamina"),
      M("Clamshells", "Kegel Stamina"),
      R("Pelvic Tilts", "Kegel Stamina", 10),
      M("Marching Glute Bridge", "Kegel Stamina"),
      M("Bird Dog", "Kegel Stamina"),
      M("Child's Pose Breathing", "Kegel Stamina"),
    ],
  },
];

// ── Build ──────────────────────────────────────────────────────────────────

const norm = (s) => String(s ?? "").toLowerCase().trim();

/** Exercise by name, preferring the named source plan, else any plan. */
function findExercise(name, from) {
  const n = norm(name);
  let fallback = null;
  for (const plan of workoutListGlobal) {
    for (const ex of plan.workoutList || []) {
      if (norm(ex?.name) !== n) continue;
      if (norm(plan.bodyPart) === norm(from)) return { ex, plan };
      if (!fallback) fallback = { ex, plan };
    }
  }
  return fallback;
}

let built = null;

/** All sessions in the same shape as a built-in plan. Built once. */
export function getProSessions() {
  if (built) return built;
  built = PRO_SESSIONS.map((s, i) => {
    const workoutList = s.moves
      .map((m) => {
        const hit = findExercise(m.name, m.from);
        if (!hit) return null; // never break if an exercise is renamed
        const { ex, plan } = hit;
        const { reps: baseReps, time: baseTime, ...rest } = ex;
        const amount = m.sec
          ? { time: `${m.sec}s` }
          : m.reps
            ? { reps: m.reps }
            : baseTime && !baseReps
              ? { time: baseTime }
              : { reps: Number(baseReps) || 10 };
        return {
          ...rest,
          ...amount,
          _srcWorkoutId: plan.workoutId,
          _srcBodyPart: plan.bodyPart,
          _srcLevel: plan.level,
        };
      })
      .filter(Boolean);
    const seconds = workoutList.reduce((t, e) => {
      const sec = parseInt(String(e.time ?? "").replace(/[^0-9]/g, ""), 10);
      return t + (sec > 0 ? sec : (Number(e.reps) || 10) * 3) + 30;
    }, 0);
    return {
      bodyPart: s.title,
      level: PRO_LEVEL,
      workoutId: ID_BASE + i + 1,
      pro: !s.free, // free sessions open for everyone (Discover shows "Free")
      free: !!s.free,
      key: s.key,
      blurb: s.blurb,
      perks: s.perks || [],
      difficulty: s.difficulty,
      tags: s.tags,
      img: HEADERS[s.key],
      hidden: !!s.hidden,
      headerImg: HEADERS[s.key],
      tallImg: TALL[s.key],
      tallTop: TALL_PHOTO.has(s.key),
      minutes: Math.max(1, Math.round(seconds / 60)),
      calories: workoutList.reduce((t, e) => t + (Number(e.calories) || 0), 0),
      workoutList,
    };
  }).filter((p) => p.workoutList.length);
  return built;
}

export const getProSession = (workoutId) =>
  getProSessions().find((p) => p.workoutId === Number(workoutId)) || null;


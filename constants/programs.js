import { workoutListGlobal } from "./Constants";

// ─── Day-by-day plans: first push-up, first pull-up, 2-minute plank, and the
// 28-Day Fat Loss and 28-Day Body Sculpt Pro programs ───────────────────────────────────────────────
// Short beginner programs (10-12 days) and two 28-day Pro programs, with rest days. Unlike every other workout they
// remember where you are:
//
//   • Progress moves when you FINISH a workout day, not with the calendar.
//     Miss a few days and the next workout simply waits for you.
//   • After a workout, the rest days that follow count down by calendar day
//     (Day 9 shows as "Rest" the day after Day 8, then Day 10 is ready).
//   • One workout per calendar day. A rest day can be skipped by starting the
//     next workout early ("Feeling fresh?").
//
// Each day's workout plays in the normal workout player (level "Program",
// see findPlan in constants/customWorkouts.js); finishing at least half of
// it marks the day done (app/workouts/workoutdetail.js).
//
// Moves come from exercises already in the app (so they have videos). The
// pull-up specific moves are new: they have sample images in
// assets/images/program/ and no video yet: replace them later.

export const PROGRAM_LEVEL = "Program";
const ID_BASE = 900000; // workoutId = ID_BASE + programIndex * 1000 + day

// ── New exercises (sample images; videos to come) ──────────────────────────
const NEW_EX = {
  "Negative Push-Ups": {
    photo: require("../assets/images/chestImages/slow_pushups.webp"),
    video: "slow_tempo_push_ups", // sample: closest existing clip
    calories: 6,
    description: "Lower yourself as slowly as you can. The lowering part builds the strength for a full push-up.",
    steps: [
      "Start at the top of a push-up, body in a straight line",
      "Lower your chest to the floor slowly, counting 3 to 5 seconds",
      "Drop your knees, push back up and repeat",
    ],
    focus: ["Chest", "Triceps", "Core"],
  },
  "Push-Up Test": {
    photo: require("../assets/images/chestImages/pushups.webp"),
    video: "push_ups",
    calories: 4,
    description: "Your test: as many full push-ups as you can with good form. Even one counts!",
    steps: [
      "Hands under shoulders, body straight from head to heels",
      "Lower until your chest is a fist away from the floor",
      "Push back up. Stop when your form breaks",
    ],
    focus: ["Chest", "Shoulders", "Triceps"],
  },
  "Dead Hang": {
    photo: require("../assets/images/program/dead_hang.webp"),
    calories: 3,
    description: "Hang from the bar to build grip and shoulder strength, the base of every pull-up.",
    steps: ["Grab the bar, hands shoulder-width", "Hang with arms straight, feet off the floor", "Breathe and hold, then step down"],
    focus: ["Grip", "Shoulders", "Back"],
  },
  "Scapular Pulls": {
    photo: require("../assets/images/program/scapular_pulls.webp"),
    calories: 3,
    description: "Small pulls using only your shoulder blades: the first part of a real pull-up.",
    steps: ["Hang from the bar, arms straight", "Pull shoulders down and back, chest up", "Relax slowly back to the hang"],
    focus: ["Back", "Shoulders"],
  },
  "Flexed-Arm Hang": {
    photo: require("../assets/images/program/flexed_arm_hang.webp"),
    calories: 4,
    description: "Hold the top of a pull-up. Builds strength exactly where beginners are weakest.",
    steps: ["Jump or step up so your chin is over the bar", "Squeeze your back and hold", "Lower slowly when you can't hold any more"],
    focus: ["Back", "Biceps", "Grip"],
  },
  "Negative Pull-Ups": {
    photo: require("../assets/images/program/negative_pullups.webp"),
    calories: 5,
    description: "Start at the top and lower yourself slowly. The fastest way to your first pull-up.",
    steps: ["Jump to the top, chin over the bar", "Lower yourself slowly for 3 to 5 seconds", "Step down, reset and repeat"],
    focus: ["Back", "Biceps", "Grip"],
  },
  "Jumping Pull-Ups": {
    photo: require("../assets/images/program/jumping_pullups.webp"),
    calories: 6,
    description: "Your legs help you up, your arms do the rest. Practise the full movement.",
    steps: ["Stand on a step under the bar", "Jump and pull until your chin passes the bar", "Lower slowly and land softly"],
    focus: ["Back", "Biceps", "Legs"],
  },
  "Half Pull-Ups": {
    photo: require("../assets/images/program/half_pullups.webp"),
    calories: 6,
    description: "Pull-ups from halfway: the top half of the movement, with control.",
    steps: ["Hang with elbows bent at 90 degrees", "Pull up until your chin reaches the bar", "Lower back to 90 degrees with control"],
    focus: ["Back", "Biceps"],
  },
  "Pull-Up Test": {
    photo: require("../assets/images/program/pullup_test.webp"),
    calories: 5,
    description: "Your test: as many full pull-ups as you can with good form. Even one counts!",
    steps: ["Hang with arms straight and core tight", "Pull until your chin clears the bar", "Lower with control: that's one!"],
    focus: ["Back", "Biceps", "Grip"],
  },
};

// ── Day builders ───────────────────────────────────────────────────────────
const R = (name, from, reps) => ({ name, from, reps });
const T = (name, from, sec) => ({ name, from, sec });
const sets = (n, move) => Array.from({ length: n }, () => move);
const WORKOUT = (title, moves, extra) => ({ type: "workout", title, moves, ...extra });
const TEST = (title, moves, extra) => ({ type: "test", title, moves, ...extra });

// Warm-up and cool-down used by every push-up / pull-up day.
const PU_WARM = R("Arm Circles", "Arms", 12);
const PU_COOL = T("Wall Chest Stretch", "Neck Recovery", 30);
const PL_WARM = R("Arm Circles", "Arms", 12);
const PL_COOL = T("Child's Pose Breathing", "Mobility & Flexibility", 30);

// Short plans: two workout days, then a rest day. Beginner volume is low, so
// back-to-back days are fine, and 10-12 days keeps people motivated.

// First Push-Up · 10 days: 6 workouts + the test (rest on days 3, 6, 9)
const PUSHUP_WORKOUTS = {
  1: WORKOUT("Wall push-ups + plank", [PU_WARM, ...sets(3, R("Wall Push Ups", "Chest", 10)), ...sets(2, R("Scapular Push Ups", "Shoulder", 6)), ...sets(2, T("Plank", "Abs", 20)), PU_COOL]),
  2: WORKOUT("Incline push-ups", [PU_WARM, ...sets(3, R("Incline Push Ups", "Chest", 8)), T("Wall Push Up Hold", "Chest", 20), ...sets(2, T("Plank", "Abs", 25)), PU_COOL]),
  4: WORKOUT("Knee push-ups", [PU_WARM, ...sets(3, R("Knee Push Ups", "Chest", 8)), R("Incline Push Ups", "Chest", 10), T("Push Up Hold", "Chest", 15), T("Plank", "Abs", 30), PU_COOL]),
  5: WORKOUT("Knee push-ups + negatives", [PU_WARM, ...sets(2, R("Knee Push Ups", "Chest", 10)), ...sets(3, R("Negative Push-Ups", null, 4)), R("Plank Shoulder Tap", "Upper Body", 10), PU_COOL]),
  7: WORKOUT("Negatives + half push-ups", [PU_WARM, ...sets(3, R("Negative Push-Ups", null, 5)), ...sets(2, R("Half Push Ups", "Chest", 6)), T("Push Up Hold", "Chest", 20), T("Plank", "Abs", 35), PU_COOL]),
  8: WORKOUT("First real attempts", [PU_WARM, ...sets(2, R("Half Push Ups", "Chest", 8)), ...sets(2, R("Negative Push-Ups", null, 5)), ...sets(2, R("Push-Up Test", null, 1)), T("Plank", "Abs", 40), PU_COOL]),
  10: TEST("Test day: your first push-up", [PU_WARM, R("Incline Push Ups", "Chest", 8), T("Push Up Hold", "Chest", 15), R("Push-Up Test", null, 3), PU_COOL]),
};

// First Pull-Up · 12 days: 7 workouts + the test (rest on days 3, 6, 9, 11).
// Days 1-2 need only a table; the bar comes in on day 4.
const BAR = { needs: "bar" };
const PULLUP_WORKOUTS = {
  1: WORKOUT("Table rows", [PL_WARM, ...sets(3, R("Inverted Rows (Under Table)", "Arms", 8)), ...sets(2, R("Superman", "Back", 8)), ...sets(2, T("Hollow Hold", "Abs", 20)), PL_COOL]),
  2: WORKOUT("Rows + grip", [PL_WARM, ...sets(3, R("Inverted Rows (Under Table)", "Arms", 8)), ...sets(2, R("Reverse Snow Angels", "Back", 8)), ...sets(2, T("Towel Iso Curl Hold", "Arms", 25)), PL_COOL]),
  4: WORKOUT("First hangs", [PL_WARM, ...sets(3, T("Dead Hang", null, 15)), ...sets(2, R("Scapular Pulls", null, 5)), ...sets(2, R("Inverted Rows (Under Table)", "Arms", 10)), PL_COOL], BAR),
  5: WORKOUT("Hangs + top holds", [PL_WARM, ...sets(2, T("Dead Hang", null, 20)), ...sets(3, T("Flexed-Arm Hang", null, 5)), R("Scapular Pulls", null, 6), R("Inverted Rows (Under Table)", "Arms", 10), PL_COOL], BAR),
  7: WORKOUT("First negatives", [PL_WARM, ...sets(2, T("Flexed-Arm Hang", null, 8)), ...sets(3, R("Negative Pull-Ups", null, 3)), T("Dead Hang", null, 25), PL_COOL], BAR),
  8: WORKOUT("Negatives + jumping pull-ups", [PL_WARM, ...sets(2, R("Jumping Pull-Ups", null, 4)), ...sets(2, R("Negative Pull-Ups", null, 3)), T("Flexed-Arm Hang", null, 10), R("Inverted Rows (Under Table)", "Arms", 10), PL_COOL], BAR),
  10: WORKOUT("Half pull-ups", [PL_WARM, ...sets(2, R("Half Pull-Ups", null, 3)), ...sets(2, R("Negative Pull-Ups", null, 4)), T("Flexed-Arm Hang", null, 12), PL_COOL], BAR),
  12: TEST("Test day: your first pull-up", [PL_WARM, R("Scapular Pulls", null, 6), T("Dead Hang", null, 20), R("Pull-Up Test", null, 3), PL_COOL], BAR),
};

// Hold a 2-Minute Plank · 10 days: 6 workouts + the test (rest on days 3, 6, 9).
// Every move is already in the app (with videos); no equipment.
const PK_WARM = R("Cat Cow Stretch", "Posture Correction", 8);
const PK_COOL = T("Child's Pose Breathing", "Mobility & Flexibility", 30);
const PLANK_WORKOUTS = {
  1: WORKOUT("Plank basics", [PK_WARM, ...sets(3, T("Wall Plank", "Upper Body", 30)), ...sets(2, R("Dead Bug", "Posture Correction", 8)), ...sets(2, R("Bird Dog", "Posture Correction", 8)), ...sets(2, T("Plank", "Abs", 20)), PK_COOL]),
  2: WORKOUT("Core control", [PK_WARM, ...sets(3, T("Plank", "Abs", 25)), ...sets(2, R("Bird Dog", "Posture Correction", 10)), ...sets(2, T("Hollow Hold", "Abs", 15)), PK_COOL]),
  4: WORKOUT("Longer holds", [PK_WARM, ...sets(3, T("Plank", "Abs", 35)), T("Side Plank (Left)", "Abs", 15), T("Side Plank (Right)", "Abs", 15), T("Side Plank (Left)", "Abs", 15), T("Side Plank (Right)", "Abs", 15), ...sets(2, R("Dead Bug", "Posture Correction", 10)), PK_COOL]),
  5: WORKOUT("Plank variations", [PK_WARM, ...sets(2, T("Plank", "Abs", 40)), ...sets(2, R("Plank Shoulder Taps", "Abs", 10)), ...sets(2, T("Bear Crawl Hold", "Upper Body", 20)), T("Reverse Plank Hold", "Back", 20), PK_COOL]),
  7: WORKOUT("Building stamina", [PK_WARM, ...sets(2, T("Plank", "Abs", 50)), T("Side Plank (Left)", "Abs", 20), T("Side Plank (Right)", "Abs", 20), T("Side Plank (Left)", "Abs", 20), T("Side Plank (Right)", "Abs", 20), ...sets(2, R("Plank to Knee Tap", "Abs", 10)), ...sets(2, T("Hollow Hold", "Abs", 20)), PK_COOL]),
  8: WORKOUT("The 1-minute mark", [PK_WARM, ...sets(2, T("Plank", "Abs", 60)), ...sets(2, R("Mountain Climbers (Slow)", "HIIT", 10)), T("Side Plank (Left)", "Abs", 25), T("Side Plank (Right)", "Abs", 25), T("Cobra Stretch Hold", "Back", 30)]),
  10: TEST("Test day: hold 2 minutes", [PK_WARM, R("Bird Dog", "Posture Correction", 8), T("Plank", "Abs", 30), T("Plank", "Abs", 120), PK_COOL]),
};

// 28-Day Fat Loss (Pro) · 4 weeks of: 5 workouts, an active-recovery day,
// a rest day. Week 4 ends with the Day 28 "finish line" instead of a rest.
// For beginners: no jumping in weeks 1-2, short light jumps from week 3, and
// no full burpees, jump lunges or V-ups. Each week mixes strength (legs, push,
// back, core) with cardio, and adds time or rounds to moves already learned.
// Every move is already in the app (with videos); no equipment.
const FL_WARM = [T("Arm Circles", "HIIT", 20), R("Marching in Place", "Legs", 20)];
const FL_COOL = [T("Hamstring Stretch", "Mobility & Flexibility", 30), T("Child's Pose Breathing", "Mobility & Flexibility", 30)];
const rounds = (n, moves) => Array.from({ length: n }, () => moves).flat();
const FL = (title, n, circuit, finisher = []) => WORKOUT(title, [...FL_WARM, ...rounds(n, circuit), ...finisher, ...FL_COOL]);
const RECOVERY = (title) =>
  WORKOUT(title, [
    T("Cat Cow Stretch", "Mobility & Flexibility", 40),
    R("Thoracic Rotation", "Mobility & Flexibility", 10),
    R("Marching in Place", "Legs", 30),
    T("Hip Flexor Stretch", "Mobility & Flexibility", 40),
    T("Hamstring Stretch", "Mobility & Flexibility", 40),
    T("Cobra Stretch Hold", "Mobility & Flexibility", 30),
    T("Child's Pose Breathing", "Mobility & Flexibility", 40),
  ]);
const MARCH = T("Marching in Place", "HIIT", 40);
const FATLOSS_WORKOUTS = {
  // Week 1 · Kick-start: no jumping, wall push-ups, 2 rounds
  1: FL("Full-body basics", 2, [R("Bodyweight Squats", "Legs", 10), R("Wall Push-Ups", "Upper Body", 10), T("Side Steps", "HIIT", 30), R("Glute Bridges", "Legs", 12), R("Bird Dog", "Posture Correction", 8)], [T("Plank", "Abs", 15)]),
  2: FL("Low-impact cardio", 2, [T("Side Steps", "HIIT", 30), T("Punches", "Upper Body", 30), MARCH, R("Standing Toe Touch", "HIIT", 10), R("Squat to Calf Raise", "Legs", 10), R("Skater Steps", "HIIT", 10)]),
  3: FL("Legs, back & core", 2, [R("Step Back Lunges", "Legs", 8), R("Superman", "Back", 8), R("Calf Raises", "Legs", 12), R("Dead Bug", "Posture Correction", 8), R("Glute Bridges", "Legs", 12)], [T("Wall Sit", "Legs", 20)]),
  4: FL("Easy cardio boxing", 2, [T("Punches", "Upper Body", 30), T("Side Steps", "HIIT", 30), R("Bodyweight Squats", "Legs", 10), T("Shadow Boxing", "Upper Body", 30), MARCH, R("Standing Toe Touch", "HIIT", 10)]),
  5: FL("Full-body circuit", 2, [R("Bodyweight Squats", "Legs", 12), R("Incline Push-Ups", "Upper Body", 8), R("Reverse Snow Angels", "Back", 8), R("Skater Steps", "HIIT", 12), R("Crunches", "Abs", 10)], [T("Plank", "Abs", 20)]),
  6: RECOVERY("Active recovery"),
  // Week 2 · Build the burn: 3 rounds, still gentle on the joints
  8: FL("Full-body strength", 3, [R("Bodyweight Squats", "Legs", 12), R("Incline Push-Ups", "Upper Body", 8), R("Glute Bridges", "Legs", 15), R("Superman", "Back", 10)], [T("Plank", "Abs", 20)]),
  9: FL("Low-impact intervals", 3, [T("Side Steps", "HIIT", 40), T("Punches Fast", "Upper Body", 30), R("Squat to Calf Raise", "Legs", 12), T("Mountain Climbers (Slow)", "HIIT", 20), MARCH]),
  10: FL("Legs & core", 3, [R("Step Back Lunges", "Legs", 10), R("Donkey Kicks (Left)", "Glutes", 10), R("Donkey Kicks (Right)", "Glutes", 10), R("Bicycle Crunches", "Abs", 10)], [T("Wall Sit", "Legs", 25)]),
  11: FL("Cardio boxing", 3, [T("Shadow Boxing", "Upper Body", 40), R("Skater Steps", "HIIT", 12), T("Punches Fast", "Upper Body", 30), T("Side Steps", "HIIT", 40), R("Standing Toe Touch", "HIIT", 12)]),
  12: FL("Full-body circuit", 3, [R("Bodyweight Squats", "Legs", 15), R("Knee Push-Ups", "Upper Body", 6), R("Reverse Snow Angels", "Back", 10), T("Mountain Climbers (Slow)", "HIIT", 25)], [T("Plank", "Abs", 25)]),
  13: RECOVERY("Active recovery"),
  // Week 3 · Push harder: the first light jumps, in short bursts
  15: FL("Full-body strength", 3, [R("Bodyweight Squats", "Legs", 15), R("Knee Push-Ups", "Upper Body", 8), R("Step Back Lunges", "Legs", 10), R("Superman", "Back", 12), R("Marching Glute Bridge", "Glutes", 12)], [T("Plank", "Abs", 30)]),
  16: FL("Cardio intervals", 3, [T("Jumping Jacks", "HIIT", 25), T("Side Steps", "HIIT", 40), T("High Knees", "HIIT", 20), T("Punches Fast", "Upper Body", 40), R("Squat to Calf Raise", "Legs", 12)]),
  17: FL("Core & back", 3, [R("Bicycle Crunches", "Abs", 12), R("Bird Dog", "Posture Correction", 10), R("Reverse Crunches", "Abs", 12), R("Reverse Snow Angels", "Back", 12)], [T("Side Plank (Left)", "Abs", 15), T("Side Plank (Right)", "Abs", 15), T("Plank", "Abs", 30)]),
  18: FL("Legs & glutes", 3, [R("Squat Pulses", "Legs", 12), R("Curtsy Lunges", "Legs", 8), R("Hip Thrust", "Glutes", 12), R("Side Leg Raises (Left)", "Legs", 12), R("Side Leg Raises (Right)", "Legs", 12)], [T("Wall Sit", "Legs", 35)]),
  19: FL("Cardio boxing plus", 3, [T("Shadow Boxing", "Upper Body", 45), T("Jumping Jacks", "HIIT", 30), R("Skater Steps", "HIIT", 14), T("Butt Kicks", "HIIT", 25), T("Mountain Climbers (Slow)", "HIIT", 30)]),
  20: RECOVERY("Active recovery"),
  // Week 4 · Finish strong: longer sets of the same moves, nothing advanced
  22: FL("Full-body strength", 3, [R("Plie Squats", "Legs", 15), R("Knee Push-Ups", "Upper Body", 10), R("Step Back Lunges", "Legs", 12), T("Superman Hold", "Upper Body", 20), R("Hip Thrust", "Glutes", 15)], [T("Plank", "Abs", 35)]),
  23: FL("Cardio intervals", 3, [T("Jumping Jacks", "HIIT", 35), R("Bodyweight Squats", "Legs", 12), T("High Knees", "HIIT", 25), T("Punches Fast", "Upper Body", 40), T("Fast Feet", "HIIT", 20)]),
  24: FL("Core & back", 3, [R("Bicycle Crunches", "Abs", 14), R("Dead Bug", "Posture Correction", 12), R("Plank Shoulder Taps", "Abs", 10), R("Reverse Snow Angels", "Back", 12)], [T("Side Plank (Left)", "Abs", 20), T("Side Plank (Right)", "Abs", 20), T("Plank", "Abs", 40)]),
  25: FL("Legs & glutes", 3, [R("Lateral Lunges", "Legs", 10), R("Squat Pulses", "Legs", 15), R("Marching Glute Bridge", "Glutes", 14), R("Curtsy Lunges", "Legs", 10), R("Calf Raises", "Legs", 20)], [T("Wall Sit", "Legs", 40)]),
  26: FL("Total-body circuit", 3, [R("Burpees (Half)", "HIIT", 6), R("Knee Push-Ups", "Upper Body", 10), R("Skater Steps", "HIIT", 16), T("Mountain Climbers (Slow)", "HIIT", 30), R("Squat to Calf Raise", "Legs", 15)], [T("Plank", "Abs", 40)]),
  27: RECOVERY("Active recovery"),
  28: TEST("Finish line: your best effort", [...FL_WARM, ...rounds(3, [R("Bodyweight Squats", "Legs", 15), T("Jumping Jacks", "HIIT", 40), R("Knee Push-Ups", "Upper Body", 10), T("High Knees", "HIIT", 30), R("Glute Bridges", "Legs", 15)]), T("Plank", "Abs", 45), ...FL_COOL]),
};

// 28-Day Body Sculpt (Pro, made for women) · same weekly rhythm as Fat Loss:
// 5 workouts, a light day, a rest day. Each week trains chest & arms, waist &
// core, hips & glutes, neck & posture, then the full body. No jumping at all.
// One-sided moves always come as a left + right pair.
const SC_WARM = [R("Shoulder Rolls", "Posture Correction", 10), R("Marching in Place", "Legs", 20)];
const SC_COOL = [T("Chest Stretch", "Posture Correction", 30), T("Child's Pose Breathing", "Mobility & Flexibility", 30)];
const SC = (title, n, circuit, finisher = []) => WORKOUT(title, [...SC_WARM, ...rounds(n, circuit), ...finisher, ...SC_COOL]);
const SIDE_PLANKS = (sec) => [T("Side Plank (Left)", "Abs", sec), T("Side Plank (Right)", "Abs", sec)];
const DONKEY = (n) => [R("Donkey Kicks (Left)", "Glutes", n), R("Donkey Kicks (Right)", "Glutes", n)];
const HYDRANT = (n) => [R("Fire Hydrants (Left)", "Glutes", n), R("Fire Hydrants (Right)", "Glutes", n)];
const SIDE_LEGS = (n) => [R("Side Leg Raises (Left)", "Legs", n), R("Side Leg Raises (Right)", "Legs", n)];
const SCULPT_WORKOUTS = {
  // Week 1 · Learn the moves (2 rounds)
  1: SC("Chest & arms", 2, [R("Wall Push-Ups", "Upper Body", 10), R("Side Arm Raises", "Shoulder", 10), R("Shoulder Blade Squeeze", "Posture Correction", 10), R("Wall Tricep Push Ups", "Arms", 8)], [T("Plank", "Abs", 15)]),
  2: SC("Waist & core", 2, [T("Side Steps", "HIIT", 30), R("Dead Bug", "Posture Correction", 8), R("Crunches", "Abs", 10), R("Bird Dog", "Posture Correction", 8), R("Standing Toe Touch", "HIIT", 10)]),
  3: SC("Hips & glutes", 2, [R("Bodyweight Squats", "Legs", 10), R("Glute Bridges", "Legs", 12), ...DONKEY(8)], [T("Wall Sit", "Legs", 20)]),
  4: SC("Neck & posture", 2, [R("Gentle Chin Tucks", "Neck Recovery", 8), R("Wall Angels", "Posture Correction", 8), R("Reverse Snow Angels", "Back", 8), T("Punches", "Upper Body", 30)], [T("Neck Side Stretch", "Posture Correction", 30)]),
  5: SC("Full-body tone", 2, [R("Squat to Calf Raise", "Legs", 10), R("Incline Push-Ups", "Upper Body", 8), R("Glute Bridges", "Legs", 12), T("Side Steps", "HIIT", 30), R("Superman", "Back", 8)], [T("Plank", "Abs", 20)]),
  6: RECOVERY("Active recovery"),
  // Week 2 · Build strength (3 rounds)
  8: SC("Chest & arms", 3, [R("Incline Push-Ups", "Upper Body", 8), R("Front Arm Raises", "Shoulder", 10), R("Side Arm Raises", "Shoulder", 10), R("Wall Tricep Push Ups", "Arms", 10)], [T("Plank", "Abs", 20)]),
  9: SC("Waist & core", 3, [T("Side Steps", "HIIT", 40), R("Dead Bug", "Posture Correction", 10), R("Bicycle Crunches", "Abs", 10), T("Shadow Boxing", "Upper Body", 30)], SIDE_PLANKS(10)),
  10: SC("Hips & glutes", 3, [R("Plie Squats", "Legs", 10), R("Marching Glute Bridge", "Glutes", 10), ...HYDRANT(10)], [T("Wall Sit", "Legs", 25)]),
  11: SC("Neck & posture", 3, [R("Gentle Chin Tucks", "Neck Recovery", 10), R("Wall Angels", "Posture Correction", 10), R("Superman", "Back", 10), T("Punches", "Upper Body", 40)], [T("Neck Side Stretch", "Posture Correction", 30)]),
  12: SC("Full-body tone", 3, [R("Step Back Lunges", "Legs", 10), R("Knee Push-Ups", "Upper Body", 6), R("Glute Bridges", "Legs", 15), R("Reverse Snow Angels", "Back", 10), R("Skater Steps", "HIIT", 12)], [T("Plank", "Abs", 25)]),
  13: RECOVERY("Active recovery"),
  // Week 3 · Shape & tone
  15: SC("Chest & arms", 3, [R("Knee Push-Ups", "Upper Body", 8), R("Side Arm Raises", "Shoulder", 12), R("Shoulder Blade Squeeze", "Posture Correction", 12), R("Plank Shoulder Tap", "Upper Body", 8), R("Wall Tricep Push Ups", "Arms", 12)], [T("Plank", "Abs", 30)]),
  16: SC("Waist & core", 3, [R("Skater Steps", "HIIT", 14), R("Bicycle Crunches", "Abs", 12), R("Reverse Crunches", "Abs", 10), T("Shadow Boxing", "Upper Body", 40)], SIDE_PLANKS(15)),
  17: SC("Hips & glutes", 3, [R("Curtsy Lunges", "Legs", 8), R("Frog Pumps", "Glutes", 15), ...SIDE_LEGS(12), R("Squat Pulses", "Legs", 10)], [T("Glute Bridge Hold", "Glutes", 25)]),
  18: SC("Neck & posture", 3, [R("Gentle Chin Tucks", "Neck Recovery", 10), R("Reverse Snow Angels", "Back", 12), R("Bird Dog", "Posture Correction", 12), R("Wall Angels", "Posture Correction", 12), T("Punches Fast", "Upper Body", 30)], [T("Neck Side Stretch", "Posture Correction", 30)]),
  19: SC("Full-body tone", 3, [R("Squat to Calf Raise", "Legs", 14), R("Knee Push-Ups", "Upper Body", 8), R("Lateral Lunges", "Legs", 10), R("Superman", "Back", 12), T("Side Steps", "HIIT", 40)], [T("Plank", "Abs", 30)]),
  20: RECOVERY("Active recovery"),
  // Week 4 · Stand tall: longer sets of moves already learned
  22: SC("Chest & arms", 3, [R("Knee Push-Ups", "Upper Body", 10), R("Front Arm Raises", "Shoulder", 14), R("Side Arm Raises", "Shoulder", 14), R("Plank Shoulder Tap", "Upper Body", 10), R("Wall Tricep Push Ups", "Arms", 14)], [T("Plank", "Abs", 35)]),
  23: SC("Waist & core", 3, [T("Side Steps", "HIIT", 45), R("Bicycle Crunches", "Abs", 14), R("Dead Bug", "Posture Correction", 12), R("Reverse Crunches", "Abs", 12), T("Shadow Boxing", "Upper Body", 45)], SIDE_PLANKS(20)),
  24: SC("Hips & glutes", 3, [R("Plie Squats", "Legs", 15), R("Curtsy Lunges", "Legs", 10), ...DONKEY(12), R("Frog Pumps", "Glutes", 18)], [T("Glute Bridge Hold", "Glutes", 35)]),
  25: SC("Neck & posture", 3, [R("Gentle Chin Tucks", "Neck Recovery", 12), R("Wall Angels", "Posture Correction", 12), T("Superman Hold", "Upper Body", 20), R("Shoulder Blade Squeeze", "Posture Correction", 14), T("Punches Fast", "Upper Body", 40)], [T("Neck Side Stretch", "Posture Correction", 30)]),
  26: SC("Full-body tone", 3, [R("Step Back Lunges", "Legs", 12), R("Knee Push-Ups", "Upper Body", 10), R("Marching Glute Bridge", "Glutes", 14), R("Skater Steps", "HIIT", 16), R("Reverse Snow Angels", "Back", 12)], [T("Plank", "Abs", 40)]),
  27: RECOVERY("Active recovery"),
  28: TEST("Finish line: head to toe", [...SC_WARM, ...rounds(3, [R("Squat to Calf Raise", "Legs", 15), R("Knee Push-Ups", "Upper Body", 10), R("Glute Bridges", "Legs", 18), R("Bicycle Crunches", "Abs", 14), R("Superman", "Back", 12)]), T("Plank", "Abs", 45), ...SC_COOL]),
};

// Each plan is split into short named phases (the calendar's rows).
const buildDays = (count, workouts, phases) =>
  Array.from({ length: count }, (_, i) => {
    const day = i + 1;
    const w = workouts[day];
    const phaseIndex = Math.max(0, phases.findIndex((ph) => day >= ph.from && day <= ph.to));
    return {
      day,
      phase: phases[phaseIndex]?.title || "",
      phaseIndex,
      ...(w || { type: "rest", title: "Rest day" }),
    };
  });

const PUSHUP_PHASES = [
  { title: "Foundation", from: 1, to: 3 },
  { title: "Knee push-ups", from: 4, to: 6 },
  { title: "Your first push-up", from: 7, to: 10 },
];
const PLANK_PHASES = [
  { title: "Foundation", from: 1, to: 3 },
  { title: "Longer holds", from: 4, to: 6 },
  { title: "Your 2 minutes", from: 7, to: 10 },
];
const FATLOSS_PHASES = [
  { title: "Week 1 · Kick-start", from: 1, to: 7 },
  { title: "Week 2 · Build the burn", from: 8, to: 14 },
  { title: "Week 3 · Push harder", from: 15, to: 21 },
  { title: "Week 4 · Finish strong", from: 22, to: 28 },
];
const SCULPT_PHASES = [
  { title: "Week 1 · Learn the moves", from: 1, to: 7 },
  { title: "Week 2 · Build strength", from: 8, to: 14 },
  { title: "Week 3 · Shape & tone", from: 15, to: 21 },
  { title: "Week 4 · Stand tall", from: 22, to: 28 },
];
const PULLUP_PHASES = [
  { title: "Pulling basics", from: 1, to: 3 },
  { title: "Hang time", from: 4, to: 6 },
  { title: "Holds & negatives", from: 7, to: 9 },
  { title: "Your first pull-up", from: 10, to: 12 },
];

const PROGRAM_LIST = [
  {
    key: "pushup",
    title: "First Push-Up",
    headline: "Your first push-up",
    goal: "Your first real push-up in 10 days",
    gradient: ["#FF8A4C", "#E2462B"],
    color: "#FF6B35",
    poster: require("../assets/images/program/pushup_tall.webp"),
    mark: require("../assets/images/program/pushup_mark.png"),
    credit: { workoutId: 4, bodyPart: "Chest" }, // stats credit for new moves
    phases: PUSHUP_PHASES,
    next: { session: "pushup", label: "Push-Up Power" },
    days: buildDays(10, PUSHUP_WORKOUTS, PUSHUP_PHASES),
  },
  {
    key: "pullup",
    title: "First Pull-Up",
    headline: "Your first pull-up",
    goal: "Build up to your first pull-up in 12 days",
    gradient: ["#4F7CFF", "#3B2DBF"],
    color: "#4F46E5",
    poster: require("../assets/images/program/pullup_tall.webp"),
    mark: require("../assets/images/program/pullup_mark.png"),
    credit: { workoutId: 2, bodyPart: "Back" },
    phases: PULLUP_PHASES,
    equipment: "Table for days 1–2 · pull-up bar from day 4",
    next: { session: "back", label: "Strong Back & Spine" },
    days: buildDays(12, PULLUP_WORKOUTS, PULLUP_PHASES),
  },
  {
    key: "plank",
    title: "2-Minute Plank",
    headline: "Hold a 2-minute plank",
    goal: "A 2-minute plank in 10 days",
    gradient: ["#2DD4BF", "#0F766E"],
    color: "#0D9488",
    poster: require("../assets/images/program/plank_tall.webp"),
    mark: require("../assets/images/program/plank_mark.png"),
    credit: { workoutId: 5, bodyPart: "Abs" },
    phases: PLANK_PHASES,
    next: { session: "bellyfat", label: "Belly Fat Burner" },
    keywords: "plank hold core abs stomach",
    days: buildDays(10, PLANK_WORKOUTS, PLANK_PHASES),
  },
  {
    key: "fatloss",
    // Names and copy follow Google Play's health policy: a workout and habit
    // programme, no promised weight loss, no medical claims.
    title: "28-Day Fat Loss",
    headline: "Burn calories, build habits",
    goal: "28 days of home workouts and healthy habits",
    eyebrow: "PRO PROGRAM",
    minutesLabel: "10–25 min/day",
    gradient: ["#FB7185", "#BE123C"],
    color: "#E11D48",
    poster: require("../assets/images/program/fatloss_tall.webp"),
    mark: require("../assets/images/program/fatloss_mark.png"),
    credit: { workoutId: 7, bodyPart: "HIIT" },
    phases: FATLOSS_PHASES,
    // Every day needs Pro (see dayNeedsPro). The way to try it is Pro's own
    // free trial; without Pro the `journey` below is shown, not the workouts.
    pro: { freeDays: 0 },
    cycles: {}, // a new 28 days after each finish (see "Cycles" below)
    journey: {
      title: "Your 28-day journey",
      subtitle: "Four weeks of home workouts and small daily habits",
      weeks: [
        "Find your rhythm and learn the moves.",
        "Build on week 1 as your stamina grows.",
        "Push a little harder, with recovery days built in.",
        "Bring it together and finish with habits you can keep.",
      ],
      gets: [
        ["calendar", "A workout for every training day"],
        ["checkbox", "Daily habit checklist"],
        ["restaurant", "Snack ideas, veg options too"],
        ["notifications", "Workout & water reminders"],
        ["chatbubbles", "Meal guidance from Jack"],
        ["refresh", "New moves every 28 days"],
      ],
      helps: [
        ["repeat", "Habits", "Moving, drinking water and eating at regular times can start to feel normal."],
        ["scale", "Weight", "Regular exercise with balanced meals can help you manage your weight."],
        ["flash", "Fitness", "Steady training can help you build stamina and strength."],
      ],
    },
    habits: true, // daily checklist + snack idea (constants/fatLossTips.js)
    reminders: true, // water / snack / workout nudges (constants/programReminders.js)
    how: [
      ["flame-outline", "5 workouts\na week"],
      ["leaf-outline", "Recovery days\nbuilt in"],
      ["checkbox-outline", "Daily habits\n& snack ideas"],
    ],
    howNote: "Made for beginners: no jumping until week 3, and you can march in place instead of any jump. Results vary from person to person, and food, sleep and daily movement matter as much as workouts. This is general fitness guidance, not medical advice: check with a doctor first if you have a health condition or injury, or are pregnant.",
    next: { session: "express7", label: "Express workouts" },
    keywords: "fat loss weight loss lose weight belly fat burn calories cardio hiit 28 day challenge slim lean",
    days: buildDays(28, FATLOSS_WORKOUTS, FATLOSS_PHASES),
  },
  {
    key: "sculpt",
    // "Sculpt", not "perfect figure": no promised shape or size, no claims that
    // an exercise changes the bust or jawline (Google Play health policy).
    title: "28-Day Body Sculpt",
    headline: "Chest, waist, hips & posture",
    goal: "28 days of toning workouts and healthy habits",
    eyebrow: "PRO PROGRAM FOR WOMEN",
    minutesLabel: "10–25 min/day",
    gradient: ["#C084FC", "#7E22CE"],
    color: "#9333EA",
    poster: require("../assets/images/program/sculpt_tall.webp"),
    mark: require("../assets/images/program/sculpt_mark.png"),
    credit: { workoutId: 7, bodyPart: "HIIT" },
    phases: SCULPT_PHASES,
    pro: { freeDays: 0 }, // every day needs Pro, like Fat Loss
    cycles: { noJump: true }, // a new 28 days after each finish, still no jumping
    journey: {
      title: "Your 28-day journey",
      subtitle: "Four weeks of toning, posture and self-care",
      weeks: [
        "Learn each move at an easy pace.",
        "Add a round and feel steadier.",
        "New moves for your hips, waist and arms.",
        "Put it all together and finish strong.",
      ],
      gets: [
        ["body", "Chest, waist, hips & back"],
        ["happy", "Neck & posture days"],
        ["walk", "No jumping at all"],
        ["checkbox", "Daily habits & snack ideas"],
        ["notifications", "Workout & water reminders"],
        ["refresh", "New moves every 28 days"],
      ],
      helps: [
        ["barbell", "Strength", "Regular training can help your chest, core, hips and arms feel firmer and stronger."],
        ["accessibility", "Posture", "Neck and upper-back moves can help you stand taller, with your chin and shoulders in line."],
        ["sparkles", "Confidence", "Moving, sleeping well and caring for yourself can help you feel good in your body."],
      ],
    },
    habits: true,
    reminders: true,
    how: [
      ["body-outline", "5 workouts\na week"],
      ["leaf-outline", "Recovery days\nbuilt in"],
      ["sparkles-outline", "Daily self-care\n& snack ideas"],
    ],
    howNote: "Every body is different and results vary. Exercise builds muscle, but it can't choose where you lose fat, and bust size and jaw shape are mostly genetic. This is general fitness guidance, not medical advice: check with a doctor first if you have a health condition or injury. If you are pregnant or gave birth recently, use the Pregnancy or Post Pregnancy workouts instead.",
    next: { session: "booty", label: "Booty workout" },
    keywords: "women woman female ladies girls perfect figure body shape hourglass toned tone slim waist hips glutes chest bust jawline jaw neck face posture beauty",
    days: buildDays(28, SCULPT_WORKOUTS, SCULPT_PHASES),
  },
];

export const PROGRAMS = PROGRAM_LIST;
export const getProgram = (key) => PROGRAM_LIST.find((p) => p.key === key) || null;

// ── Building a day's workout for the player ────────────────────────────────
const norm = (s) => String(s ?? "").toLowerCase().trim();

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

const amountOf = (m, base) =>
  m.sec ? { time: `${m.sec}s` } : m.reps ? { reps: m.reps } : base.time && !base.reps ? { time: base.time } : { reps: Number(base.reps) || 10 };

function resolveMove(prog, m) {
  const fresh = NEW_EX[m.name];
  if (fresh) {
    return {
      name: m.name,
      level: "Beginner",
      ...fresh,
      ...amountOf(m, {}),
      _srcWorkoutId: prog.credit.workoutId,
      _srcBodyPart: prog.credit.bodyPart,
      _srcLevel: "Beginner",
    };
  }
  const hit = findExercise(m.name, m.from);
  if (!hit) return null; // never break if an exercise is renamed
  const { ex, plan } = hit;
  const { reps: baseReps, time: baseTime, ...rest } = ex;
  return {
    ...rest,
    ...amountOf(m, { reps: baseReps, time: baseTime }),
    _srcWorkoutId: plan.workoutId,
    _srcBodyPart: plan.bodyPart,
    _srcLevel: plan.level,
  };
}

const secondsOf = (list) =>
  list.reduce((t, e) => {
    const sec = parseInt(String(e.time ?? "").replace(/[^0-9]/g, ""), 10);
    return t + (sec > 0 ? sec : (Number(e.reps) || 10) * 3) + 30;
  }, 0);

// ── Cycles: a new 28 days after each finish (Pro programs with `cycles`) ──
// The same four weeks again would be boring and, for someone who got fitter,
// too easy. After a finish the user says how it felt and the next cycle:
//   • swaps moves for others that train the same muscles (even cycles use
//     SWAP_SAME; odd ones go back to the original moves), so two cycles in a
//     row never repeat the same workout;
//   • sets the effort from `level` (0-4): each level adds 10% reps / time;
//     from level 2, a "felt easy" cycle uses the harder SWAP_UP moves.
// Every swap is an exercise already in the app (with its video); a name that
// can't be found keeps the original move, so nothing can break.
const MAX_LEVEL = 4;
const SWAP_SAME = {
  "Bodyweight Squats": ["Plie Squats", "Legs"],
  "Plie Squats": ["Bodyweight Squats", "Legs"],
  "Side Steps": ["Marching in Place", "HIIT"],
  "Marching in Place": ["Side Steps", "HIIT"],
  Punches: ["Shadow Boxing", "Upper Body"],
  "Shadow Boxing": ["Punches", "Upper Body"],
  "Punches Fast": ["Punch Combo", "Upper Body"],
  "Glute Bridges": ["Frog Pumps", "Glutes"],
  "Bird Dog": ["Dead Bug", "Posture Correction"],
  "Dead Bug": ["Bird Dog", "Posture Correction"],
  "Step Back Lunges": ["Lateral Lunges", "Legs"],
  "Lateral Lunges": ["Step Back Lunges", "Legs"],
  Superman: ["Alternating Superman", "Back"],
  "Calf Raises": ["Standing Calf Raises", "Full Body"],
  Crunches: ["Toe Touches", "Abs"],
  "Reverse Crunches": ["Leg Lifts", "Abs"],
  "Reverse Snow Angels": ["Prone Y-T Raises", "Shoulder"],
  "Skater Steps": ["Lateral Step Overs", "Legs"],
  "Squat to Calf Raise": ["Squat Pulses", "Legs"],
  "Squat Pulses": ["Squat to Calf Raise", "Legs"],
  "Hip Thrust": ["Marching Glute Bridge", "Glutes"],
  "Marching Glute Bridge": ["Hip Thrust", "Glutes"],
  "Donkey Kicks (Left)": ["Fire Hydrants (Left)", "Glutes"],
  "Donkey Kicks (Right)": ["Fire Hydrants (Right)", "Glutes"],
  "Fire Hydrants (Left)": ["Donkey Kicks (Left)", "Glutes"],
  "Fire Hydrants (Right)": ["Donkey Kicks (Right)", "Glutes"],
  "Wall Sit": ["Squat Hold", "Legs"],
  "Jumping Jacks": ["Jump Rope (Simulated)", "Full Body"],
  "High Knees": ["Butt Kicks", "HIIT"],
  "Butt Kicks": ["High Knees", "HIIT"],
  "Knee Push-Ups": ["Wide Knee Push Ups", "Chest"],
  "Wall Push-Ups": ["Wall Tricep Push Ups", "Arms"],
  "Plank Shoulder Taps": ["Plank to Knee Tap", "Abs"],
  "Plank Shoulder Tap": ["Plank to Knee Tap", "Abs"],
  "Mountain Climbers (Slow)": ["Plank to Knee Tap", "Abs"],
  "Bicycle Crunches": ["Toe Touch Crunch", "HIIT"],
  "Curtsy Lunges": ["Step Back Lunges", "Legs"],
  "Side Arm Raises": ["Front Arm Raises", "Shoulder"],
  "Front Arm Raises": ["Side Arm Raises", "Shoulder"],
  "Wall Tricep Push Ups": ["Wall Push-Ups", "Upper Body"],
  "Wall Angels": ["Reverse Snow Angels", "Back"],
  "Shoulder Blade Squeeze": ["Back Arm Squeeze", "Shoulder"],
  "Frog Pumps": ["Glute Bridges", "Legs"],
  "Side Leg Raises (Left)": ["Fire Hydrants (Left)", "Glutes"],
  "Side Leg Raises (Right)": ["Fire Hydrants (Right)", "Glutes"],
  "Fast Feet": ["High Knees", "HIIT"],
};
const SWAP_UP = {
  "Wall Push-Ups": ["Incline Push-Ups", "Upper Body"],
  "Incline Push-Ups": ["Knee Push-Ups", "Upper Body"],
  "Knee Push-Ups": ["Half Push Ups", "Chest"],
  "Glute Bridges": ["Marching Glute Bridge", "Glutes"],
  "Bodyweight Squats": ["Squat Pulses", "Legs"],
  "Mountain Climbers (Slow)": ["Mountain Climbers", "HIIT"],
  "Side Steps": ["Fast Feet", "HIIT"],
  Crunches: ["Bicycle Crunches", "Abs"],
  "Wall Sit": ["Squat Hold + Pulses", "Legs"],
};
const JUMPS = new Set(["Fast Feet", "Jump Rope (Simulated)", "Plank Jacks", "Skater Bounds", "Jumping Jacks"]);
const FEEL_STEP = { easy: 2, right: 1, hard: 0 };

/** { cycle, level } of a plan: cycle 1 / level 0 until a cycle is finished. */
export function cycleOf(key) {
  const st = read(key) || {};
  return {
    cycle: Math.max(1, Number(st.cycle) || 1),
    level: Math.min(MAX_LEVEL, Math.max(0, Number(st.level) || 0)),
    feel: st.feel || null,
  };
}

const scaleAmount = (m, level) => {
  if (!level) return m;
  const f = 1 + 0.1 * level;
  if (m.sec) return { ...m, sec: Math.round((m.sec * f) / 5) * 5 };
  if (m.reps) return { ...m, reps: Math.max(m.reps, Math.round(m.reps * f)) };
  return m;
};

/**
 * The move as this cycle trains it (name, source and amount). `avoid`: names
 * already in that day's workout, never swapped in (no 3 sets of one move).
 */
export function cycleMove(prog, m, { cycle, level, feel }, avoid = null) {
  if (!prog?.cycles || cycle < 2) return m;
  let out = m;
  const ok = (p) => p && !(prog.cycles.noJump && JUMPS.has(p[0])) && !avoid?.has(p[0]);
  const up = level >= 2 && feel === "easy" ? SWAP_UP[m.name] : null;
  const same = cycle % 2 === 0 ? SWAP_SAME[m.name] : null;
  const pick = ok(up) ? up : ok(same) ? same : null;
  if (pick) out = { ...m, name: pick[0], from: pick[1] };
  return scaleAmount(out, level);
}

/**
 * Finish → next cycle. `feel`: "easy" | "right" | "hard". Progress starts at
 * Day 1 again; habits, reminders and workout times are kept.
 */
export function startNextCycle(key, feel) {
  const st = read(key) || {};
  const { cycle, level } = cycleOf(key);
  const step = FEEL_STEP[feel] ?? 1;
  const next = { cycle: cycle + 1, level: Math.min(MAX_LEVEL, level + step), feel: FEEL_STEP[feel] != null ? feel : "right" };
  write(key, {
    startedAt: Date.now(),
    done: {},
    hasBar: !!st.hasBar,
    habits: st.habits,
    remindersOff: st.remindersOff,
    times: st.times,
    ...next,
    cycleStartedAt: Date.now(),
  });
  syncReminders();
  return next;
}

const planCache = new Map();

/** The day's workout in the shape of a built-in plan (null for rest days). */
export function getDayPlan(key, day) {
  const index = PROGRAM_LIST.findIndex((p) => p.key === key);
  const prog = PROGRAM_LIST[index];
  const d = prog?.days[day - 1];
  if (!d || d.type === "rest") return null;
  const id = ID_BASE + index * 1000 + d.day;
  const cyc = prog.cycles ? cycleOf(key) : { cycle: 1, level: 0, feel: null };
  const cacheKey = `${id}:${cyc.cycle}:${cyc.level}:${cyc.feel}`;
  if (planCache.has(cacheKey)) return planCache.get(cacheKey);
  const inDay = new Set(d.moves.map((m) => m.name));
  const workoutList = d.moves
    .map((m) => {
      const moved = cycleMove(prog, m, cyc, inDay);
      return (moved !== m && resolveMove(prog, moved)) || resolveMove(prog, scaleAmount(m, cyc.level));
    })
    .filter(Boolean);
  const plan = {
    bodyPart: `${prog.title} · Day ${d.day}`,
    // Real level so points and the Congrats screen work as usual; the player
    // finds this plan through the "Program" route level.
    level: "Beginner",
    workoutId: id,
    program: { key: prog.key, day: d.day, cycle: cyc.cycle },
    calories: workoutList.reduce((t, e) => t + (Number(e.calories) || 0), 0),
    img: prog.poster,
    headerImg: prog.poster,
    minutes: Math.max(1, Math.round(secondsOf(workoutList) / 60)),
    workoutList,
  };
  planCache.set(cacheKey, plan);
  return plan;
}

/** findPlan() entry point: the player asks for a plan by its workoutId. */
export function getProgramPlan(workoutId) {
  const n = Number(workoutId) - ID_BASE;
  if (!(n > 0)) return null;
  const prog = PROGRAM_LIST[Math.floor(n / 1000)];
  return prog ? getDayPlan(prog.key, n % 1000) : null;
}

/** The day's moves grouped for display: "Knee Push Ups · 3 × 8 reps". */
export function groupedMoves(key, day) {
  const plan = getDayPlan(key, day);
  if (!plan) return [];
  const out = [];
  for (const ex of plan.workoutList) {
    const label = ex.time ? `${parseInt(ex.time, 10)} s` : `${ex.reps} ${Number(ex.reps) === 1 ? "rep" : "reps"}`;
    const last = out[out.length - 1];
    if (last && last.name === ex.name && last.label === label) last.sets += 1;
    else out.push({ name: ex.name, label, sets: 1, exercise: ex });
  }
  return out;
}

// ── Progress (kept on the phone) ───────────────────────────────────────────
const kv = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};
// v2: the plans became 10 and 12 days; older progress doesn't map onto them.
const STORE = (key) => `program_v2_${key}`;
const read = (key) => {
  try {
    const v = JSON.parse(kv()?.getItemSync(STORE(key)) || "null");
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    kv()?.setItemSync(STORE(key), JSON.stringify(value));
  } catch {}
};

// Local calendar day (a workout at 11 pm counts for that evening).
export const localDayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromKey = (k) => {
  const [y, m, d] = String(k).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 86400000);

/**
 * Where the user is today. status:
 *   "new"        never started (Day 1 shown with the intro)
 *   "ready"      a workout is waiting (`day`), maybe after a break (`lateDays`)
 *   "rest"       a rest day (`day`); next workout in `inDays`
 *   "done_today" today's workout is finished (`day`); next is `next`
 *   "finished"   the whole plan is done
 */
export function programState(key, today = localDayKey()) {
  const prog = getProgram(key);
  if (!prog) return null;
  const st = read(key) || {};
  const done = st.done && typeof st.done === "object" ? st.done : {};
  const workoutDays = prog.days.filter((d) => d.type !== "rest");
  const doneCount = workoutDays.filter((d) => done[d.day]).length;
  const lastDone = Math.max(0, ...Object.keys(done).map(Number).filter((n) => n > 0));
  const lastWorkout = workoutDays[workoutDays.length - 1].day;
  const base = {
    prog,
    cycle: Math.max(1, Number(st.cycle) || 1),
    started: !!st.startedAt,
    hasBar: !!st.hasBar,
    done,
    doneCount,
    totalWorkouts: workoutDays.length,
    progress: doneCount / workoutDays.length,
  };

  if (lastDone >= lastWorkout) {
    return { ...base, status: "finished", day: prog.days[prog.days.length - 1], dayNumber: prog.days.length, justFinished: done[lastDone] === today };
  }
  const next = workoutDays.find((d) => d.day > lastDone);
  if (!lastDone) {
    return { ...base, status: st.startedAt ? "ready" : "new", day: next, next, dayNumber: next.day, lateDays: 0 };
  }
  const gap = daysBetween(done[lastDone], today);
  if (gap <= 0) {
    return { ...base, status: "done_today", day: prog.days[lastDone - 1], next, dayNumber: lastDone };
  }
  const restBetween = next.day - lastDone - 1;
  if (gap <= restBetween) {
    return { ...base, status: "rest", day: prog.days[lastDone + gap - 1], next, dayNumber: lastDone + gap, inDays: restBetween - gap + 1 };
  }
  return { ...base, status: "ready", day: next, next, dayNumber: next.day, lateDays: gap - restBetween - 1 };
}

// ── Pro programs: free preview days, then Pro ─────────────────────────────
/** True when nothing of this plan is open to the user: show its journey, not its workouts. */
export const programLocked = (key) => !!getProgram(key)?.journey && dayNeedsPro(key, 1);

/** True when this day is past the free preview of a Pro program and the user isn't Pro. */
export function dayNeedsPro(key, day) {
  const prog = getProgram(key);
  if (!prog?.pro || Number(day) <= prog.pro.freeDays) return false;
  try {
    return !require("./pro").isProActive();
  } catch {
    return true;
  }
}

// ── Daily habits (Pro programs with `habits`) ──────────────────────────────
// Ticked per calendar day: { "2026-12-17": ["water", "walk", "tip"] }. Only
// the last 40 days are kept.
export function habitsFor(key, dayKey = localDayKey()) {
  const list = read(key)?.habits?.[dayKey];
  return Array.isArray(list) ? list : [];
}

export function toggleHabit(key, id, dayKey = localDayKey()) {
  const st = read(key) || {};
  const all = { ...(st.habits || {}) };
  const cur = new Set(Array.isArray(all[dayKey]) ? all[dayKey] : []);
  if (cur.has(id)) cur.delete(id);
  else cur.add(id);
  all[dayKey] = [...cur];
  const keep = Object.keys(all).sort().slice(-40);
  write(key, { ...st, habits: Object.fromEntries(keep.map((k) => [k, all[k]])) });
  return [...cur];
}

/** Program reminders on/off (on unless turned off). */
export const remindersOn = (key) => read(key)?.remindersOff !== true;
export function setRemindersOn(key, on) {
  write(key, { ...(read(key) || {}), remindersOff: !on });
  syncReminders();
}

// Reschedules program reminders after any change (lazy: keeps this file free
// of notification modules for screens that only read plans).
const syncReminders = () => {
  try {
    require("./programReminders")
      .syncProgramReminders()
      .catch(() => {});
  } catch {}
};

/** The plan was opened for a workout: it now counts as started (Workouts tab card). */
export function markStarted(key) {
  const st = read(key) || {};
  if (st.startedAt) return;
  write(key, { ...st, startedAt: Date.now(), done: st.done || {} });
  syncReminders();
}

/**
 * A day's workout was finished. Counts only for the next workout day and at
 * most one per calendar day; replays of earlier days change nothing.
 * Returns true when progress moved.
 */
export function markProgramDay(key, day) {
  const s = programState(key);
  if (!s || s.status === "finished" || s.status === "done_today") return false;
  if (!s.next || s.next.day !== Number(day)) return false;
  const st = read(key) || {};
  const done = { ...(st.done || {}), [day]: localDayKey() };
  const finished = s.next.day === s.prog.days.filter((d) => d.type !== "rest").pop().day;
  // When the workout started (minutes after midnight), for usualWorkoutTime().
  const now = new Date();
  const started = now.getHours() * 60 + now.getMinutes() - (getDayPlan(key, day)?.minutes || 15);
  const times = [...(Array.isArray(st.times) ? st.times : []), (started + 1440) % 1440].slice(-5);
  write(key, { ...st, startedAt: st.startedAt || Date.now(), done, times, ...(finished ? { finishedAt: Date.now() } : null) });
  syncReminders();
  return true;
}

/**
 * When this user usually starts the plan's workouts, from their last few
 * days: { hour, minute } (the median), or null before the first one.
 */
export function usualWorkoutTime(key) {
  const times = read(key)?.times;
  if (!Array.isArray(times) || !times.length) return null;
  const sorted = [...times].filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const m = sorted[Math.floor((sorted.length - 1) / 2)];
  return { hour: Math.floor(m / 60), minute: m % 60 };
}

/** "Too hard? Repeat it": today's finished day becomes the next workout again. */
export function repeatToday(key) {
  const s = programState(key);
  if (!s || s.status !== "done_today") return false;
  const st = read(key) || {};
  const done = { ...(st.done || {}) };
  delete done[s.day.day];
  write(key, { ...st, done });
  syncReminders();
  return true;
}

/** Back to Day 1 (stays on the Workouts tab). Habits and the reminder choice are kept. */
export const restartProgram = (key) => {
  const st = read(key) || {};
  write(key, { startedAt: Date.now(), done: {}, hasBar: !!st.hasBar, habits: st.habits, remindersOff: st.remindersOff, times: st.times, cycle: st.cycle, level: st.level, feel: st.feel });
  syncReminders();
};

/** Leave the plan: progress is cleared and it disappears from the Workouts tab. */
export const stopProgram = (key) => {
  write(key, {});
  syncReminders();
};

export const setHasBar = (key) => write(key, { ...(read(key) || {}), hasBar: true });

/**
 * The ✕ on the Workouts tab card: hides that plan's card there for good.
 * Progress is kept and the plan stays in Discover; restarting it (a fresh
 * run) shows the card again.
 */
export const hideFromWorkouts = (key) => {
  const st = read(key);
  if (st) write(key, { ...st, hiddenAt: Date.now() });
};

/** Plans in progress (plus one finished today), for the Workouts tab. */
export const activePrograms = () =>
  PROGRAM_LIST.filter((p) => !read(p.key)?.hiddenAt)
    .map((p) => programState(p.key))
    .filter((s) => s && s.started && (s.status !== "finished" || s.justFinished));

// ── Discover ───────────────────────────────────────────────────────────────
/** A Discover card / search result for a plan. */
export const discoverItem = (p) => ({
  kind: "plan",
  key: p.key,
  bodyPart: p.title,
  tallImg: p.poster,
  tallTop: true, // square crops keep the title at the top of the poster
  haystack: norm(
    `${p.title} ${p.headline} ${p.key} plan ${p.pro ? "program pro" : "beginner first"} ${
      p.keywords || (p.key === "pushup" ? "push up push-up pushups chest" : "pull up pull-up pullups chin up back bar")
    }`,
  ),
  pro: !!p.pro,
  nameKey: norm(p.title),
});

/** Card subtitle: progress once started. */
export function planMeta(item) {
  const s = programState(item.key);
  if (!s) return "";
  if (s.status === "finished") return "Plan complete 🎉";
  if (s.started) return `Day ${s.dayNumber} of ${s.prog.days.length}`;
  if (s.prog.pro && dayNeedsPro(s.prog.key, s.prog.days.length)) {
    return s.prog.pro.freeDays
      ? `${s.prog.days.length} days · first ${s.prog.pro.freeDays} free`
      : `${s.prog.days.length} days · Pro`;
  }
  return `${s.prog.days.length} days · ${s.totalWorkouts} workouts`;
}

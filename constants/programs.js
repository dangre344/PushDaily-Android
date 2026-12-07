import { workoutListGlobal } from "./Constants";

// ─── Beginner plans: first push-up, first pull-up, 2-minute plank ───────────
// Short day-by-day programs (10-12 days) with rest days. Unlike every other workout they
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
    days: buildDays(10, PLANK_WORKOUTS, PLANK_PHASES),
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

const planCache = new Map();

/** The day's workout in the shape of a built-in plan (null for rest days). */
export function getDayPlan(key, day) {
  const index = PROGRAM_LIST.findIndex((p) => p.key === key);
  const prog = PROGRAM_LIST[index];
  const d = prog?.days[day - 1];
  if (!d || d.type === "rest") return null;
  const id = ID_BASE + index * 1000 + d.day;
  if (planCache.has(id)) return planCache.get(id);
  const workoutList = d.moves.map((m) => resolveMove(prog, m)).filter(Boolean);
  const plan = {
    bodyPart: `${prog.title} · Day ${d.day}`,
    // Real level so points and the Congrats screen work as usual; the player
    // finds this plan through the "Program" route level.
    level: "Beginner",
    workoutId: id,
    program: { key: prog.key, day: d.day },
    calories: workoutList.reduce((t, e) => t + (Number(e.calories) || 0), 0),
    img: prog.poster,
    headerImg: prog.poster,
    minutes: Math.max(1, Math.round(secondsOf(workoutList) / 60)),
    workoutList,
  };
  planCache.set(id, plan);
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

/** The plan was opened for a workout: it now counts as started (Workouts tab card). */
export function markStarted(key) {
  const st = read(key) || {};
  if (st.startedAt) return;
  write(key, { ...st, startedAt: Date.now(), done: st.done || {} });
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
  write(key, { ...st, startedAt: st.startedAt || Date.now(), done, ...(finished ? { finishedAt: Date.now() } : null) });
  return true;
}

/** "Too hard? Repeat it": today's finished day becomes the next workout again. */
export function repeatToday(key) {
  const s = programState(key);
  if (!s || s.status !== "done_today") return false;
  const st = read(key) || {};
  const done = { ...(st.done || {}) };
  delete done[s.day.day];
  write(key, { ...st, done });
  return true;
}

/** Back to Day 1 (stays on the Workouts tab). */
export const restartProgram = (key) => write(key, { startedAt: Date.now(), done: {}, hasBar: !!read(key)?.hasBar });

/** Leave the plan: progress is cleared and it disappears from the Workouts tab. */
export const stopProgram = (key) => write(key, {});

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
  haystack: norm(`${p.title} ${p.headline} ${p.key} beginner plan first ${p.key === "pushup" ? "push up push-up pushups chest" : "pull up pull-up pullups chin up back bar"}`),
  nameKey: norm(p.title),
});

/** Card subtitle: progress once started. */
export function planMeta(item) {
  const s = programState(item.key);
  if (!s) return "";
  if (s.status === "finished") return "Plan complete 🎉";
  if (s.started) return `Day ${s.dayNumber} of ${s.prog.days.length}`;
  return `${s.prog.days.length} days · ${s.totalWorkouts} workouts`;
}

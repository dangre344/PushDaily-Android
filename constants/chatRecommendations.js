import { workoutListGlobal } from "./Constants";
import { isProPlan } from "./proAccess";
import { getProgram, programState } from "./programs";
import { getProSessions } from "./proSessions";

// ─── Workouts Jack recommends in chat ────────────────────────────────────────
// Reads what the user asked ("my lower back hurts", "lose belly fat", "5 min
// workout") and picks up to 3 real workouts from the app: built-in plans
// (including Recover from Injury) and Discover sessions. Injury topics come
// first and always carry a safety line.
//
// A rule: { match, items, say, injury? }
//   items: "s:<sessionKey>" (Discover session) | "p:<bodyPart>" (built-in plan)
//          | "g:<programKey>" (day-by-day plan: pushup / pullup / plank / fatloss / sculpt)
//   say:   Jack's short line when he answers without the AI (plan requests)

const PAIN = String.raw`(pain|painful|hurt|hurts|hurting|ache|aching|achy|sore|stiff|stiffness|strain|strained|sprain|sprained|injur\w*|recover\w*|rehab|surgery|tight|tightness)`;
const near = (area) =>
  new RegExp(String.raw`\b${area}\b[^.?!]{0,30}\b${PAIN}\b|\b${PAIN}\b[^.?!]{0,30}\b${area}\b`, "i");

const SAFETY = "Go slow and stop if anything feels sharp. If the pain lasts more than two weeks, see a doctor.";

const RULES = [
  // ── Injuries / pain: recovery plans first ──
  {
    injury: true,
    match: new RegExp(near(String.raw`(back|lower back|spine|disc|sciatica|lumbar)`).source + String.raw`|slipped disc|sciatica`, "i"),
    items: ["p:Back Recovery", "p:Posture Correction", "p:Mobility & Flexibility"],
    say: "Sorry about your back 😟 These gentle moves ease the pain and rebuild support around your spine.",
  },
  {
    injury: true,
    match: near(String.raw`(neck|cervical)`),
    items: ["p:Neck Recovery", "p:Posture Correction", "s:bedtime"],
    say: "Neck pain is usually stiffness from posture. Start with these slow, small-range moves.",
  },
  {
    injury: true,
    match: near(String.raw`(shoulders?|rotator cuff|frozen shoulder)`),
    items: ["p:Shoulder Recovery", "p:Mobility & Flexibility", "p:Posture Correction"],
    say: "Let's get that shoulder moving again, gently and without load.",
  },
  {
    injury: true,
    match: near(String.raw`(knees?|acl|meniscus)`),
    items: ["p:Knee Recovery", "s:lowimpact", "p:Mobility & Flexibility"],
    say: "Knees love controlled, no-jump moves. These protect the joint while you rebuild strength.",
  },

  // ── Life stages ──
  {
    match: /post[- ]?(partum|pregnancy|natal)|after (delivery|birth|giving birth|pregnancy|c-?section)|new mom|gave birth/i,
    items: ["p:Post Pregnancy", "s:pelvic", "p:Kegel Stamina"],
    say: "Welcome back, mama 💗 Rebuild your core and pelvic floor step by step.",
  },
  {
    match: /pregnan|expecting|trimester|prenatal/i,
    items: ["p:Pregnancy", "s:pelvic"],
    say: "Safe, gentle moves for you and baby 🤰 Check with your doctor first if you have any complications.",
  },
  {
    match: /kegel|pelvic floor|bladder|last longer|stamina in bed|premature/i,
    items: ["p:Kegel Stamina", "s:pelvic"],
    say: "Pelvic-floor training takes just a few minutes a day. Here's where to start.",
  },

  // ── Learning a first push-up / pull-up: the day-by-day beginner plans ──
  {
    match: /\b(how|learn\w*|teach|start\w*|first|begin\w*|can'?t|cannot|unable|not able|struggl\w*|improve|get better|tips?|technique|form|proper|correct\w*|right way|zero|0|one|1|more)\b[^.?!]{0,40}\bpush[- ]?ups?\b|\bpush[- ]?ups?\b[^.?!]{0,30}\b(for beginners?|properly|correctly|the right way|tips?|technique|form|help|hard|difficult|impossible)\b/i,
    items: ["g:pushup", "s:pushup", "p:Chest"],
    say: "Start with the First Push-Up plan 💪 10 days, about 10 minutes a day: wall push-ups, then knee push-ups and negatives, then your first real one. Keep your body in one straight line and lower slowly.",
  },
  {
    match: /\b(pull|chin)[- ]?ups?\b/i,
    items: ["g:pullup", "s:back", "p:Back"],
    say: "Try the First Pull-Up plan 🔥 12 days: table rows first, then hangs, holds and slow negatives until you pull your own weight. From day 4 you'll need a pull-up bar (a doorway bar is fine).",
  },

  {
    match: /\bplanks?\b|\bhold(ing)?\b[^.?!]{0,20}\bplank|\bcore strength\b|\bstronger core\b/i,
    items: ["g:plank", "p:Abs", "s:killerabs"],
    say: "Try the 2-Minute Plank plan 🧱 10 days, about 10 minutes a day, from wall planks to a full 2-minute hold. Keep your hips level and squeeze your glutes.",
  },

  // ── Goals ──
  {
    match: /hour ?glass|(perfect|good|better|nice|toned|feminine) (figure|body|shape)|body shape|jaw ?line|double chin|face fat|(slim|small|thin|tiny)\w* waist|tone my body/i,
    items: ["g:sculpt", "s:booty", "p:Posture Correction"],
    say: "You can't pick where fat comes off, but strong hips, core and chest plus good posture make a real difference. The 28-Day Body Sculpt program trains all of them, with no jumping ✨",
  },
  {
    match: /belly|tummy|stomach fat|love handles?|muffin top|\b(lose|losing|reduce|reducing|shed|cut|burn)\b[^.?!]{0,20}\b(weight|fat|kg|kilos?|pounds|lbs)\b|weight loss|fat loss|get lean|slim down/i,
    items: ["g:fatloss", "s:bellyfat", "p:HIIT"],
    say: "Fat loss = a small calorie deficit + moving every day. The 28-Day Fat Loss program gives you a workout, water reminders and a snack idea for each day 🔥",
  },
  {
    match: /\b(\d+|five|ten|seven)[- ]?min(ute)?s?\b|quick workout|short workout|no time|busy|in a hurry/i,
    items: ["s:express7", "s:cardio10", "p:HIIT"],
    say: "Short on time? Even 5 minutes counts. Pick one and go ⏱️",
  },
  {
    match: /low[- ]?impact|no jump|without jumping|apartment|quiet workout|overweight|heavy|joint friendly|knee friendly/i,
    items: ["s:lowimpact", "p:Full Body"],
    say: "No jumping, kind to your joints, still burns fat.",
  },
  {
    match: /\babs\b|\bcore\b|six[- ]?pack|\bplanks?\b|\bcrunch(es)?\b/i,
    items: ["s:killerabs", "p:Abs", "s:bellyfat"],
    say: "A strong core, and abs that show once body fat drops 💪",
  },
  {
    match: /\bchest\b|\bpecs?\b|push[- ]?ups?\b|bench press/i,
    items: ["s:pushup", "p:Chest", "p:Upper Body"],
    say: "Push-ups build the chest anywhere, no equipment needed.",
  },
  {
    match: /\barms?\b|biceps?|triceps?|forearms?/i,
    items: ["s:arms", "p:Arms"],
    say: "Biceps and triceps, with just a towel and a chair.",
  },
  {
    match: /glutes?|booty|\bbutt\b|\bhips?\b|bum\b/i,
    items: ["s:booty", "p:Glutes"],
    say: "Lift and shape your glutes from both sides 🍑",
  },
  {
    match: /\blegs?\b|squats?|quads?|hamstrings?|thighs?|calf|calves|lower body/i,
    items: ["s:legday", "p:Legs"],
    say: "Strong legs boost metabolism more than anything else.",
  },
  {
    match: /posture|hunch|slouch|desk|sitting all day|office|laptop|text neck/i,
    items: ["p:Posture Correction", "s:back", "p:Mobility & Flexibility"],
    say: "Undo the sitting: open the chest, wake up the upper back.",
  },
  {
    match: /\bback\b|\blats?\b|pull[- ]?ups?\b|\brows?\b/i,
    items: ["s:back", "p:Back"],
    say: "A strong back protects your spine and balances all the pushing.",
  },
  {
    match: /\bshoulders?\b|\bdelts?\b|\boverhead\b/i,
    items: ["p:Shoulder", "p:Upper Body"],
    say: "Rounder, more stable shoulders.",
  },
  {
    match: /sleep|insomnia|relax|stress|calm|bed ?time|unwind/i,
    items: ["s:bedtime", "p:Mobility & Flexibility"],
    say: "Slow stretches before bed help you switch off 😴",
  },
  {
    match: /stretch|flexib|mobility|stiff|loosen|warm[- ]?up|morning routine/i,
    items: ["s:morning", "p:Mobility & Flexibility", "s:bedtime"],
    say: "Loosen up and move freely 🌿",
  },
  {
    match: /boxing|punch|kickbox/i,
    items: ["s:boxing", "p:HIIT"],
    say: "Punch, move, sweat. A fun cardio session 🥊",
  },
  {
    match: /\bhiit\b|\bcardio\b|stamina|endurance|sweat|burn calories/i,
    items: ["s:cardio10", "p:HIIT", "s:boxing"],
    say: "Get your heart rate up and keep it there.",
  },
  {
    match: /full body|whole body|beginner|get fit|start(ing)? out|new to (working out|exercise|fitness)/i,
    items: ["p:Full Body", "s:lowimpact", "s:express7"],
    say: "A balanced full-body session is the best place to start.",
  },
];

const ICONS = {
  "Back Recovery": "medkit",
  "Neck Recovery": "medkit",
  "Shoulder Recovery": "medkit",
  "Knee Recovery": "medkit",
};

// Built-in plan: the user's level if it exists, else the first.
const planFor = (bodyPart, level) => {
  const plans = workoutListGlobal.filter((p) => p.bodyPart === bodyPart);
  if (!plans.length) return null;
  return { plan: plans.find((p) => p.level === level) || plans[0], levels: plans.length };
};

const resolve = (ref, level) => {
  const [kind, name] = [ref.slice(0, 1), ref.slice(2)];
  if (kind === "g") {
    const prog = getProgram(name);
    if (!prog) return null;
    let sub = `${prog.days.length}-day plan · ${(prog.minutesLabel || "10 min/day").replace("/day", " a day")}`;
    try {
      const st = programState(name);
      if (st?.status === "finished") sub = "Plan complete · run it again";
      else if (st && st.status !== "new") sub = `You're on day ${st.dayNumber} of ${prog.days.length}`;
    } catch {}
    return {
      ref,
      kind: "program",
      title: prog.title,
      sub,
      img: prog.poster,
      portrait: true,
      pro: !!prog.pro,
      plan: prog,
      levels: 1,
    };
  }
  if (kind === "s") {
    const s = getProSessions().find((x) => x.key === name && !x.hidden);
    if (!s) return null;
    return {
      ref,
      kind: "session",
      title: s.bodyPart,
      sub: `${s.minutes} min · ${s.difficulty}`,
      img: s.tallImg || s.headerImg || s.img,
      portrait: !!s.tallImg,
      pro: isProPlan(s),
      plan: s,
      levels: 1,
    };
  }
  const hit = planFor(name, level);
  if (!hit) return null;
  const { plan, levels } = hit;
  return {
    ref,
    kind: plan.recovery ? "recovery" : "plan",
    title: plan.bodyPart,
    sub: plan.recovery ? "Recover from injury · gentle" : levels > 1 ? "Pick your level" : plan.level,
    img: plan.headerImg || plan.img,
    portrait: false,
    icon: ICONS[plan.bodyPart] || null,
    pro: isProPlan(plan),
    plan,
    levels,
  };
};

/**
 * Up to `max` workouts for what the user wrote, or null when nothing fits.
 * Returns { items, say, injury }.
 */
export function recommendForMessage(text, { level = "Beginner", max = 3 } = {}) {
  const t = String(text || "");
  if (!t.trim()) return null;
  const hits = RULES.filter((r) => r.match.test(t));
  if (!hits.length) return null;
  const seen = new Set();
  const items = [];
  for (const r of hits) {
    for (const ref of r.items) {
      if (items.length >= max || seen.has(ref)) continue;
      const it = resolve(ref, level);
      if (!it) continue;
      seen.add(ref);
      items.push(it);
    }
  }
  if (!items.length) return null;
  const first = hits[0];
  return {
    items,
    injury: !!first.injury,
    say: first.injury ? `${first.say}\n\n_${SAFETY}_` : first.say,
  };
}

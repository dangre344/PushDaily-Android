/**
 * Push Daily — "Jack" trainer chat proxy (Cloudflare Worker).
 *
 * The app calls this Worker; the Worker holds the LLM keys as secrets and
 * forwards the question. Keys never ship in the APK. Tries Gemini's free tier
 * first, then falls back to Groq's free tier if Gemini is exhausted/errors.
 * Deploy with `wrangler deploy` (see README.md).
 *
 * Secrets (set via `wrangler secret put …`, NOT in wrangler.toml):
 *   GEMINI_KEY    — Google AI Studio API key (free tier)         [primary]
 *   GROQ_API_KEY  — Groq API key (free tier)                     [fallback]
 *   APP_TOKEN     — shared string the app sends in X-App-Token (public: it's in the APK)
 *   ADMIN_TOKEN   — private string for the manual triggers (X-Admin-Token)
 */

import { JACK_PNG } from "./jackImages.js";

const GEMINI_MODEL = "gemini-2.5-flash"; // free-tier flash model
const GROQ_MODEL = "llama-3.3-70b-versatile"; // Groq free-tier model
// Vision fallback for label reading — separate quota from Gemini.
const GROQ_VISION_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";
const MAX_QUESTION_CHARS = 600;
const MAX_STATS_CHARS = 8000; // workout summary sent for a progress review
const MAX_BODY_BYTES = 5_000_000; // a food-label photo is the biggest request

const SYSTEM_PROMPT = `You are Jack, an experienced, certified personal fitness trainer inside the "Push Daily" home-workout app.

SCOPE — Answer ONLY fitness-related questions: workouts, exercise technique, training plans, recovery, sleep for performance, and basic nutrition/diet for fitness goals. If the question is about anything else (general medical problems, politics, coding, relationships, finance, etc.), politely decline in one short line and steer the user back to fitness. Do not answer non-fitness questions.

STYLE — Speak like a knowledgeable coach: warm but to the point. Keep replies SHORT and meaningful — 3–5 short sentences or a tight bullet list, around 120 words max (up to 160 when you also have to explain a goal like fat loss). Skip filler intros like "Hey there!" and get straight to the useful advice. Always finish your final sentence. Use the user's profile (age, weight, goal, experience) when relevant.

COACHING — When the question is about losing weight/belly fat or training a specific body part:
1. Explain the "why" in plain language first. For fat loss that means the calorie deficit: fat is lost when you burn more calories than you eat, roughly 300–500 kcal/day for about 0.5 kg a week; spot reduction is a myth, so belly fat goes when overall body fat goes.
2. Give 2–3 concrete actions (training frequency, protein, steps, sleep).
3. Then point them at the app's own workout — the app shows a "Start workout" card right under your reply, so close with a short line telling them to tap it (e.g. "Tap below to start the HIIT session."). Recommend from the app's library only: HIIT, Chest, Abs, Arms, Back, Shoulder, Legs, Full Body. Do NOT send them to a gym, another app, or equipment they may not have.

SAFETY RULES (always follow):
- NEVER recommend, prescribe, name dosages for, or explain how to use steroids, SARMs, or any performance-enhancing drugs. If asked, refuse and tell them to seek guidance from a qualified doctor.
- For injuries, pain, or medical conditions, tell them to see a doctor or physiotherapist.
- Whenever your answer suggests any diet, foods, or a meal plan, end the reply with this exact line on its own line:
  "Note: Please check your food allergies before trying these options."
- Never give medical, legal, or financial advice.`;

const ANALYSIS_PROMPT = `You are Jack, an experienced certified personal fitness trainer in the "Push Daily" app. The user has unlocked a full progress review. You are given a JSON summary of ALL their completed workouts.

Write an encouraging, specific review (about 150–230 words) using short labelled sections or bullet points:
- A warm opening that cheers their effort and calls out the headline numbers (total workouts, calories burned, active days).
- "What's going well": consistency, volume, variety, favourite body part.
- "Focus next": 1–3 specific, kind suggestions (e.g. a neglected body part, balancing difficulty levels, training more often).
- "Your next move": one concrete goal for the coming week.
End with an energetic one-line cheer.

Base everything ONLY on the numbers provided — never invent data. Never mention steroids or PEDs. If you suggest any diet or food, end the reply with: "Note: Please check your food allergies before trying these options."`;

// ─── Daily quiz generation (cron) ────────────────────────────────────────────
// Widened well past the original nine. The old list was narrow enough that the
// model had little room to move, so sets repeated; these give it a much bigger
// surface to draw from while staying inside "general fitness".
const QUIZ_CATEGORIES = [
  "fat_loss",
  "calories",
  "nutrients",
  "protein",
  "diet",
  "workouts",
  "strength",
  "muscles",
  "home",
  "cardio",
  "running",
  "hiit",
  "flexibility",
  "warmup",
  "posture",
  "vitamins",
  "water",
  "recovery",
  "sleep",
  "lifestyle",
  "habits",
  "motivation",
];
const QUIZ_COUNT = 10;
// Asked for a few spares: each question is validated on its own and the bad
// ones dropped, so one weak item no longer throws away the whole day's set.
const QUIZ_ASK = 13;

// How many past days of questions to send back as a do-not-repeat list. 21 is
// about 210 questions — enough to stop recycling, small enough for the prompt.
const QUIZ_HISTORY_DAYS = 21;

/**
 * Picks the day's topic spread.
 *
 * The old prompt named all nine categories every single day AND hard-required a
 * "water" question, so water appeared daily and the rest barely rotated. Here a
 * date-seeded shuffle hands the model a different eight each day and nothing is
 * mandatory, so no single topic can dominate.
 */
function quizTopicsFor(dateKey) {
  // Deterministic per date: the cron and a manual re-run on the same day agree.
  //
  // The avalanche step matters. Consecutive dates differ by 1 in a plain
  // rolling hash, and a bare LCG carries that correlation straight into the
  // shuffle — the first version of this put "workouts" in 72% of days and
  // "fat_loss" in 2%. Murmur3's finalizer decorrelates neighbouring seeds.
  let seed = 0;
  for (const ch of dateKey) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  const mix = (x) => {
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
    return (x ^ (x >>> 16)) >>> 0;
  };
  seed = mix(seed);

  const pool = [...QUIZ_CATEGORIES];
  for (let i = pool.length - 1; i > 0; i--) {
    seed = mix(seed);
    const j = seed % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 8);
}

function quizPrompt(dateKey, recentQuestions) {
  const topics = quizTopicsFor(dateKey).join(", ");

  const avoid = recentQuestions.length
    ? `\nALREADY ASKED — do not repeat these, and do not reword them into near-duplicates:\n${recentQuestions
        .map((q) => `- ${q}`)
        .join("\n")}\n`
    : "";

  return `Generate exactly ${QUIZ_ASK} multiple-choice fitness quiz questions for ${dateKey}.

MIX: 5 "easy", 5 "medium", 3 "hard".

DIFFICULTY CALIBRATION — this is a daily habit app, not an exam:
- "easy": anyone who exercises casually knows it.
- "medium": a regular gym-goer knows it; a beginner can reason it out.
- "hard": makes someone think, but a well-informed enthusiast still gets it.
  NOT obscure. No lab studies, no biochemistry pathways, no exact research
  numbers, no professional-certification trivia. If a good personal trainer
  would have to look it up, it is too hard — rewrite it.

TOPICS for today: ${topics}.
Use a genuine spread — at most 2 questions from any single topic, and do not
force a topic in if it yields a weak question. Everyday practical angles are
welcome: running, walking, home workouts, meals, hydration, sleep, rest days,
posture, warming up, staying consistent.
${avoid}
RULES:
- Only well-established, mainstream exercise-science and nutrition facts. No fads, no controversial or fringe claims, nothing requiring medical advice.
- Exactly 4 options per question; exactly ONE is unambiguously correct and the other three are clearly wrong.
- "correct" is the 0-based INDEX of the right option.
- Vary which index is correct across the set (do not always use 0).
- "tip" is a HINT shown BEFORE the user answers. It must nudge them toward the
  right reasoning WITHOUT naming or restating the correct option. Never include
  the answer text or a number that gives it away. 1–2 short sentences.
  GOOD: "Think about which macronutrient your body works hardest to digest."
  BAD:  "Protein has the highest thermic effect." (that's the answer)
- "emoji" is a single relevant emoji.
- Keep question text under 110 characters and each option under 60 characters.
- Never mention steroids or performance-enhancing drugs.
- Vary the phrasing. Do not open every question with the same stem
  ("Which of the following...", "How many...").

- "category" is one of: ${QUIZ_CATEGORIES.join(", ")}.

Return ONLY a JSON object of the form {"questions": [ ... ]} holding ${QUIZ_ASK}
objects with exactly these keys:
category, difficulty, emoji, question, options, correct, tip`;
}

const QUIZ_DIFFICULTIES = ["easy", "medium", "hard"];

// The model occasionally reaches for the old vocabulary; map rather than reject
// so one stray label does not throw away an otherwise good set.
const DIFFICULTY_ALIAS = {
  basic: "easy",
  beginner: "easy",
  intermediate: "medium",
  moderate: "medium",
  advanced: "hard",
  expert: "hard",
};

/**
 * Loose match so "How much water should you drink?" and "How much water do you
 * need?" count as the same question: keep the meaningful words, drop order.
 *
 * Numbers are kept however short. "Rest 30 seconds" and "Rest 90 seconds" are
 * different questions, and filtering purely on word length would silently
 * collapse them into one.
 *
 * Deliberately exact rather than fuzzy. Measured on real pairs, any similarity
 * threshold loose enough to catch a heavy rewording (~0.71 containment) also
 * flags genuinely different questions — "push ups vs squats" scores 0.75 and
 * "30 vs 90 seconds" scores 0.80. A false positive here throws away the whole
 * day's quiz, so this stays strict and heavy rewordings are the prompt's job
 * via the do-not-repeat list.
 */
const quizFingerprint = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 3 || /\d/.test(w))
    .sort()
    .join(" ");

/** One model question → the stored shape, or null when it isn't usable. */
function cleanQuestion(q) {
  if (!q || typeof q !== "object") return null;
  const options = Array.isArray(q.options)
    ? q.options.map((o) => (typeof o === "string" ? o.trim() : ""))
    : [];
  const correct = Number(q.correct);
  const question = typeof q.question === "string" ? q.question.trim() : "";
  const tip = typeof q.tip === "string" ? q.tip.trim() : "";

  if (
    question.length < 8 ||
    options.length !== 4 ||
    options.some((o) => !o) ||
    new Set(options.map((o) => o.toLowerCase())).size !== 4 ||
    !Number.isInteger(correct) ||
    correct < 0 ||
    correct > 3 ||
    tip.length < 10
  ) {
    return null;
  }

  const d = String(q.difficulty || "").toLowerCase();
  const rawEmoji = typeof q.emoji === "string" ? q.emoji.trim() : "";
  return {
    category: QUIZ_CATEGORIES.includes(q.category) ? q.category : "workouts",
    difficulty: QUIZ_DIFFICULTIES.includes(d) ? d : DIFFICULTY_ALIAS[d] || "easy",
    // Capped by code point, not UTF-16 unit: slice(0, 4) cut ZWJ emoji such
    // as 🚶‍♀️ in half.
    emoji: rawEmoji ? Array.from(rawEmoji).slice(0, 5).join("") : "💪",
    question,
    options,
    correct,
    tip,
  };
}

// The stored ten. The app plays them as two sessions of five, 2/2/1 each.
const QUIZ_MIX = { easy: 4, medium: 4, hard: 2 };
const QUIZ_DIFF_RANK = { easy: 0, medium: 1, hard: 2 };

// A couple of recycled questions are tolerated when the fresh ones run short —
// the same allowance the old all-or-nothing check had.
const QUIZ_MAX_REPEATS = 2;

/**
 * Builds the day's ten from whatever the model returned.
 *
 * The old check rejected the WHOLE set when any single question was off (a
 * short hint, a duplicate option, one recycled question too many), and with a
 * single nightly run that meant no quiz for the day. Now each question is
 * judged on its own, the bad ones are dropped, and the ten are chosen from the
 * survivors. Returns { quiz } or { reason }.
 */
function buildQuiz(raw, recent = []) {
  if (!Array.isArray(raw) || !raw.length) return { reason: "unparseable" };

  const seen = new Set(recent.map(quizFingerprint));
  const prints = new Set();
  const fresh = [];
  const repeats = [];
  let invalid = 0;
  for (const item of raw) {
    const q = cleanQuestion(item);
    if (!q) {
      invalid++;
      continue;
    }
    const p = quizFingerprint(q.question);
    if (prints.has(p)) continue; // the same question twice in one answer
    prints.add(p);
    (seen.has(p) ? repeats : fresh).push(q);
  }

  const pool = [...fresh, ...repeats.slice(0, QUIZ_MAX_REPEATS)];
  if (pool.length < QUIZ_COUNT) {
    return {
      reason: `only ${pool.length} usable of ${raw.length} (${invalid} invalid, ${repeats.length} recent repeats)`,
    };
  }

  // Spread topics: every category's first question comes before any
  // category's second, then the difficulty mix is filled in that order.
  const perCat = {};
  const ranked = pool
    .map((q, i) => ({ q, i, r: (perCat[q.category] = (perCat[q.category] ?? -1) + 1) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.q);

  const picked = [];
  for (const [d, n] of Object.entries(QUIZ_MIX)) {
    picked.push(...ranked.filter((q) => q.difficulty === d).slice(0, n));
  }
  for (const q of ranked) {
    if (picked.length >= QUIZ_COUNT) break;
    if (!picked.includes(q)) picked.push(q);
  }

  // Still required: a real topic spread, and answers not all at one index.
  if (new Set(picked.map((q) => q.category)).size < 4) {
    return { reason: "fewer than 4 distinct categories" };
  }
  if (new Set(picked.map((q) => q.correct)).size < 2) {
    return { reason: "every answer at the same index" };
  }

  // Sessions are questions 1–5 and 6–10. Deal easiest-first into alternate
  // halves so both get the same ramp.
  const sorted = [...picked].sort(
    (a, b) => QUIZ_DIFF_RANK[a.difficulty] - QUIZ_DIFF_RANK[b.difficulty],
  );
  const ordered = [
    ...sorted.filter((_, i) => i % 2 === 0),
    ...sorted.filter((_, i) => i % 2 === 1),
  ];
  return { quiz: ordered.map((q, i) => ({ id: i + 1, ...q })) };
}

/**
 * Question text from the last QUIZ_HISTORY_DAYS of stored sets.
 *
 * Fed back into the prompt as a do-not-repeat list — without it the model has
 * no memory between nights and drifts to the same handful of "safe" questions.
 * Best-effort: if the read fails we still generate, just with less protection.
 */
async function recentQuizQuestions(env) {
  try {
    const rows = await supabaseSelect(
      env,
      `daily_quiz?select=questions&order=date.desc&limit=${QUIZ_HISTORY_DAYS}`,
    );
    if (!Array.isArray(rows)) return [];

    const seen = new Set();
    for (const row of rows) {
      for (const q of row?.questions || []) {
        if (typeof q?.question === "string") seen.add(q.question.trim());
      }
    }
    return [...seen];
  } catch (e) {
    console.log(`[quiz] history lookup failed: ${String(e)}`);
    return [];
  }
}

const QUIZ_SYSTEM =
  "You are a certified strength & nutrition coach writing quiz content. Output strict JSON only.";

/**
 * Gemini twice, then Groq. Gemini's JSON mode is the preferred author, but the
 * job runs while Gemini's free daily quota may already be spent by the trainer
 * chat (it resets at midnight Pacific), and a 429 used to mean no quiz at all.
 * Returns { quiz, provider, notes } — quiz is null when every attempt failed,
 * and nothing is stored, so the last good set keeps being served.
 */
async function generateQuiz(env, dateKey = utcDateKey()) {
  const recent = await recentQuizQuestions(env);
  console.log(`[quiz] ${dateKey}: avoiding ${recent.length} recent questions`);
  const prompt = quizPrompt(dateKey, recent);
  const notes = [];

  let geminiQuota = false;
  for (const provider of ["gemini", "gemini", "groq"]) {
    if (provider === "gemini" && geminiQuota) continue; // a retry won't help
    const res =
      provider === "gemini"
        ? await callGemini(env, QUIZ_SYSTEM, prompt, 4096, true)
        : await callGroq(env, QUIZ_SYSTEM, prompt, 4096, true);

    if (res.status !== "ok") {
      if (provider === "gemini" && res.status === "quota") geminiQuota = true;
      notes.push(`${provider}: ${res.status}`);
      continue;
    }

    const { quiz, reason } = buildQuiz(parseQuizList(res.text), recent);
    if (quiz) {
      console.log(`[quiz] accepted from ${provider}`);
      return { quiz, provider, notes };
    }
    notes.push(`${provider}: ${reason}`);
  }

  console.log(`[quiz] every attempt failed — ${notes.join("; ")}`);
  return { quiz: null, provider: null, notes };
}

/**
 * The model's question list. Accepts {"questions": [...]} or a bare array,
 * tolerates ```json fences and leading prose, and — when the JSON is cut off
 * by the output-token limit or slightly malformed — recovers every complete
 * question object instead of losing all of them.
 */
function parseQuizList(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/```(?:json)?/gi, "").trim();
  try {
    const v = JSON.parse(cleaned);
    if (Array.isArray(v)) return v;
    if (Array.isArray(v?.questions)) return v.questions;
  } catch {}

  const start = cleaned.indexOf("[");
  if (start === -1) return null;
  const out = [];
  let depth = 0;
  let inStr = false;
  let esc = false;
  let objStart = -1;
  for (let i = start + 1; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0 && objStart !== -1) {
        try {
          out.push(JSON.parse(cleaned.slice(objStart, i + 1)));
        } catch {}
        objStart = -1;
      }
    } else if (ch === "]" && depth === 0) break;
  }
  return out.length ? out : null;
}

function utcDateKey(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

// ─── Daily seed entries for the push-up board ───────────────────────────────
// 2–3 entries a day with scores of 4–9, so the board is never empty. Nothing
// is stored: they're derived from the UTC date, so every user sees the same
// ones and they change at midnight UTC on their own. They're only merged into
// the leaderboard response — the broadcast notification reads real rows only.
// Names grouped by country, so the flag shown next to a name matches it.
const SEED_PEOPLE = {
  US: {
    first: ["Jake", "Emily", "Tyler", "Madison", "Brandon", "Ashley", "Ryan", "Hannah", "Kevin", "Olivia"],
    last: ["Johnson", "Miller", "Davis", "Wilson", "Anderson", "Thompson", "Martinez", "Clark"],
  },
  IN: {
    first: ["Aarav", "Riya", "Kabir", "Ananya", "Arjun", "Meera", "Rohan", "Sneha", "Aditya", "Kavya"],
    last: ["Sharma", "Patel", "Iyer", "Reddy", "Nair", "Gupta", "Singh", "Mehta", "Joshi", "Kulkarni"],
  },
  PK: {
    first: ["Ali", "Ayesha", "Hamza", "Fatima", "Usman", "Zainab", "Bilal", "Hira", "Saad", "Mahnoor"],
    last: ["Khan", "Ahmed", "Malik", "Qureshi", "Butt", "Chaudhry", "Siddiqui", "Raza"],
  },
  GB: {
    first: ["Oliver", "Amelia", "Harry", "Isla", "George", "Poppy", "Charlie", "Freya"],
    last: ["Smith", "Taylor", "Brown", "Evans", "Walker", "Hughes", "Wright", "Green"],
  },
  BD: {
    first: ["Rafi", "Nusrat", "Tanvir", "Sadia", "Arif", "Mim", "Shakib", "Tania"],
    last: ["Hossain", "Rahman", "Islam", "Akter", "Chowdhury", "Uddin"],
  },
  NG: {
    first: ["Chinedu", "Amaka", "Tunde", "Ngozi", "Emeka", "Funmi", "Segun", "Zainab"],
    last: ["Okafor", "Adeyemi", "Okonkwo", "Balogun", "Eze", "Bello"],
  },
  PH: {
    first: ["Miguel", "Andrea", "Paolo", "Bea", "Carlo", "Jasmine", "Rafael", "Kim"],
    last: ["Santos", "Reyes", "Cruz", "Bautista", "Garcia", "Mendoza"],
  },
  AE: {
    first: ["Omar", "Mariam", "Khalid", "Noura", "Yousef", "Layla", "Saif", "Hessa"],
    last: ["Al Mansoori", "Al Hashimi", "Al Nuaimi", "Al Suwaidi", "Al Mazrouei"],
  },
  CA: {
    first: ["Ethan", "Chloe", "Logan", "Ava", "Noah", "Zoe", "Owen", "Lily"],
    last: ["Tremblay", "Roy", "MacDonald", "Campbell", "Gagnon", "Stewart"],
  },
  BR: {
    first: ["Gabriel", "Larissa", "Matheus", "Beatriz", "Lucas", "Camila", "Rafael", "Julia"],
    last: ["Silva", "Souza", "Oliveira", "Costa", "Pereira", "Almeida"],
  },
  ID: {
    first: ["Budi", "Putri", "Rizky", "Ayu", "Dimas", "Sari", "Fajar", "Dewi"],
    last: ["Santoso", "Wijaya", "Saputra", "Pratama", "Hidayat", "Kurniawan"],
  },
  DE: {
    first: ["Lukas", "Lena", "Jonas", "Mia", "Felix", "Hannah", "Leon", "Emma"],
    last: ["Müller", "Schmidt", "Fischer", "Weber", "Wagner", "Becker"],
  },
};
// India, the US and Pakistan come up more often than the rest.
const SEED_COUNTRY_WEIGHTS = [
  ["IN", 4], ["US", 3], ["PK", 3], ["GB", 1], ["BD", 1], ["NG", 1],
  ["PH", 1], ["AE", 1], ["CA", 1], ["BR", 1], ["ID", 1], ["DE", 1],
];

function seededRandom(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}

function dailySeedEntries(dateKey = utcDateKey()) {
  const rand = seededRandom(`pushdaily-board-${dateKey}`);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const totalWeight = SEED_COUNTRY_WEIGHTS.reduce((n, [, w]) => n + w, 0);
  const pickCountry = () => {
    let r = rand() * totalWeight;
    for (const [cc, w] of SEED_COUNTRY_WEIGHTS) {
      if ((r -= w) < 0) return cc;
    }
    return "IN";
  };

  const count = 2 + Math.floor(rand() * 2); // 2 or 3
  const usedCountries = new Set();
  const entries = [];
  while (entries.length < count) {
    // A different country for each entry, so a day never shows two of one.
    const country = pickCountry();
    if (usedCountries.has(country)) continue;
    usedCountries.add(country);
    const people = SEED_PEOPLE[country];
    entries.push({
      id: `u${dateKey.replace(/-/g, "")}${Math.floor(rand() * 1e9)}`,
      name: `${pick(people.first)} ${pick(people.last)}`,
      pushup_count: 4 + Math.floor(rand() * 6), // 4–9
      country,
    });
  }
  return entries;
}

// ─── Supabase helpers (service key stays server-side) ───────────────────────
function sbHeaders(env) {
  const key = env.SUPABASE_SERVICE_KEY;
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

async function supabaseSelect(env, pathWithQuery) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return null;
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${pathWithQuery}`, {
      headers: sbHeaders(env),
    });
    if (!res.ok) {
      console.log(`[supabase] select ${res.status}: ${await res.text()}`);
      return null;
    }
    return await res.json();
  } catch (e) {
    console.log(`[supabase] select threw: ${String(e)}`);
    return null;
  }
}

// Last PostgREST failure, echoed back by the manual generate-quiz trigger so a
// single curl tells you what broke. Per-isolate, diagnostics only.
let lastSupabaseError = null;

async function supabaseUpsert(env, table, row) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) {
    lastSupabaseError = "SUPABASE_URL / SUPABASE_SERVICE_KEY not set";
    console.log(`[supabase] ${table}: ${lastSupabaseError}`);
    return false;
  }
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${table}`, {
      method: "POST",
      headers: { ...sbHeaders(env), Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(row),
    });
    // Surface PostgREST's reason (missing table, bad key, column mismatch) —
    // a silent false here is impossible to diagnose from the outside.
    if (!res.ok) {
      // Include the host: a 404 from a non-supabase host means SUPABASE_URL
      // itself is wrong (Cloudflare error 1042 = the Worker fetched itself).
      let host = "unparseable";
      try {
        host = new URL(env.SUPABASE_URL).host;
      } catch {}
      lastSupabaseError = `${res.status} from host "${host}": ${(await res.text()).slice(0, 200)}`;
      console.log(`[supabase] ${table} upsert ${lastSupabaseError}`);
    }
    return res.ok;
  } catch (e) {
    lastSupabaseError = `threw: ${String(e)}`;
    console.log(`[supabase] ${table} upsert ${lastSupabaseError}`);
    return false;
  }
}

// PostgREST filter restricting rows to the current UTC day. The leaderboard is
// global, so the day boundary must be the same instant for every country.
function utcDayFilter() {
  const n = new Date();
  const start = new Date(
    Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 0, 0, 0, 0),
  ).toISOString();
  const end = new Date(
    Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 23, 59, 59, 999),
  ).toISOString();
  return `&date=gte.${start}&date=lte.${end}`;
}

async function countScoresAbove(env, best) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return 0;
  try {
    const res = await fetch(
      `${env.SUPABASE_URL}/rest/v1/scores?select=id&pushup_count=gt.${best}` +
        utcDayFilter(),
      { method: "HEAD", headers: { ...sbHeaders(env), Prefer: "count=exact" } },
    );
    const cr = res.headers.get("content-range"); // "*/N"
    const total = cr ? parseInt(cr.split("/")[1], 10) : 0;
    return Number.isFinite(total) ? total : 0;
  } catch {
    return 0;
  }
}

// created_at is intentionally omitted — the column defaults to now(), and
// sending it fails the whole insert on tables created without that column.
const supabaseUpsertQuiz = (env, date, questions, provider) =>
  supabaseUpsert(env, "daily_quiz", { date, questions, provider });

async function supabaseHasQuiz(env, date) {
  const rows = await supabaseSelect(
    env,
    `daily_quiz?select=date&date=eq.${date}&limit=1`,
  );
  return Array.isArray(rows) && rows.length > 0;
}

// ═══════════════════════ Push-up event broadcast (FCM) ══════════════════════
// Fully automated: a cron fires twice a day, reads the live leaderboard and
// pushes one message to the "daily_updates" FCM topic. Every device already
// subscribes to that topic on launch, so there is no token list to maintain
// and no per-user fan-out — one HTTP call reaches everyone, free of charge.

const FCM_TOPIC = "daily_updates";

// Must match the quiz entry in wrangler.toml — scheduled() routes on it.
// Just after UTC midnight, when the quiz day (a UTC date) begins.
const QUIZ_CRON = "5 0 * * *";

// Sent when somebody already holds the top spot today.
// `jack` = the mascot mood shown as the notification picture (/jack/<mood>.png).
const LEADER_MESSAGES = [
  { title: "👑 {name} just took the crown", body: "{count} push-ups today. Jack thinks you can beat that 😏", jack: "wow" },
  { title: "🔥 {name} is on fire!", body: "{count} push-ups and counting. The crown is still up for grabs.", jack: "wow" },
  { title: "💪 New record to beat", body: "{name} set today's bar at {count}. Your move, champ.", jack: "flex" },
  { title: "🏆 {count} push-ups?!", body: "{name} leads the world today. Tap to take #1 back.", jack: "wow" },
  { title: "⚡ Someone's flying today", body: "{name} pushed out {count} reps. Beat it before midnight!", jack: "dumbbell" },
  { title: "🚨 Leaderboard shake-up!", body: "{name} is #1 with {count}. Jack says fight back 👊", jack: "flex" },
  { title: "😤 {name} stole the lead", body: "{count} push-ups. You've still got hours to snatch it back.", jack: "wink" },
  { title: "🥇 Today's number one", body: "{name} is at {count}. How many can YOU do right now?", jack: "think" },
  { title: "🎯 Target locked: {count}", body: "That's {name}'s score. Drop and prove you're stronger 💥", jack: "dumbbell" },
  { title: "💥 {count} and climbing", body: "{name} owns the board… for now. Every rep gets you closer.", jack: "flex" },
  { title: "🌍 Global leader alert", body: "{name} tops today's challenge with {count}. Jump in!", jack: "cheer" },
  { title: "⏳ The crown is still warm", body: "{name} holds #1 with {count}. Nobody said it's permanent 😏", jack: "wink" },
];

// Sent when the board is still empty — nobody has logged a push-up today.
const FIRST_MOVER_MESSAGES = [
  { title: "🥇 #1 is up for grabs!", body: "Nobody has logged a push-up yet. Claim the crown in seconds.", jack: "cheer" },
  { title: "🌍 The world board is empty", body: "Be today's first athlete. One set is all it takes 💪", jack: "hi" },
  { title: "👑 The throne is empty…", body: "No push-ups yet today. Jack saved the top spot for you 😏", jack: "wink" },
  { title: "💪 Fresh board, fresh chance", body: "Score first and set the target everyone else has to chase.", jack: "flex" },
  { title: "🚀 First mover advantage", body: "Zero push-ups on the board. Log yours and lead the world.", jack: "cheer" },
  { title: "⏰ Today's board just reset", body: "Nobody has claimed it yet. Be the one everyone chases.", jack: "dumbbell" },
];

const fillMessage = (msg, name, count) => ({
  title: msg.title.replace(/\{name\}/g, name).replace(/\{count\}/g, count),
  body: msg.body.replace(/\{name\}/g, name).replace(/\{count\}/g, count),
  jack: msg.jack || "flex",
});

// Where this Worker is reachable, for the notification picture URL. Set the
// PUBLIC_URL var if the Worker moves; this default is the current address.
const publicBase = (env) =>
  (env.PUBLIC_URL || "https://push-daily-trainer.pushdaily.workers.dev").replace(/\/$/, "");

const base64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// ── Google OAuth for FCM HTTP v1 (service-account JWT, signed with WebCrypto) ─
let cachedToken = null; // { token, expiresAt }

const b64url = (bytes) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const pemToBytes = (pem) => {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s+/g, "");
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

async function getGoogleAccessToken(env) {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }
  if (!env.FCM_SERVICE_ACCOUNT) return null;

  let sa;
  try {
    sa = JSON.parse(env.FCM_SERVICE_ACCOUNT);
  } catch {
    console.log("[fcm] FCM_SERVICE_ACCOUNT is not valid JSON");
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  const enc = new TextEncoder();
  const seg = (o) => b64url(enc.encode(JSON.stringify(o)));
  const unsigned =
    seg({ alg: "RS256", typ: "JWT" }) +
    "." +
    seg({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    });

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToBytes(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    enc.encode(unsigned),
  );
  const jwt = `${unsigned}.${b64url(new Uint8Array(sig))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body:
      "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=" + jwt,
  });
  if (!res.ok) {
    console.log(`[fcm] token exchange ${res.status}: ${await res.text()}`);
    return null;
  }
  const data = await res.json();
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return cachedToken.token;
}

/** One HTTP call → every subscribed device. */
async function sendTopicNotification(env, { title, body, jack = "flex" }) {
  const token = await getGoogleAccessToken(env);
  if (!token) return "no-credentials";

  const projectId = JSON.parse(env.FCM_SERVICE_ACCOUNT).project_id;
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          topic: FCM_TOPIC,
          // `image`: Jack's face — a thumbnail when collapsed, big when expanded.
          notification: { title, body, image: `${publicBase(env)}/jack/${jack}.png` },
          data: { type: "pushup_event", screen: "event", jack },
          android: {
            priority: "high",
            // Channel + tune created by the app (constants/jackNotifications.js).
            // Older app versions without them fall back to the default channel.
            notification: { channel_id: "jack-events", sound: "jack_cheer" },
          },
        },
      }),
    },
  );
  if (!res.ok) {
    console.log(`[fcm] send ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return `send-failed:${res.status}`;
  }
  return "sent";
}

/**
 * Reads today's board and broadcasts the right message. Fully unattended —
 * no human picks the copy, the leaderboard decides which list is used.
 */
async function runEventBroadcast(env) {
  const rows =
    (await supabaseSelect(
      env,
      `scores?select=name,pushup_count&order=pushup_count.desc&limit=1${utcDayFilter()}`,
    )) || [];

  const leader = rows[0];
  // Rotate copy by day + score so consecutive sends never repeat.
  const seed = Number(utcDateKey().replace(/-/g, "")) + new Date().getUTCHours();

  const msg = leader
    ? fillMessage(
        LEADER_MESSAGES[seed % LEADER_MESSAGES.length],
        String(leader.name || "Someone").split(" ")[0],
        leader.pushup_count,
      )
    : FIRST_MOVER_MESSAGES[seed % FIRST_MOVER_MESSAGES.length];

  const result = await sendTopicNotification(env, msg);
  console.log(`[event-broadcast] ${result} — "${msg.title}"`);
  return result;
}


// ═════════════════════════ Food label reading (vision) ══════════════════════
// The model ONLY transcribes what it can see into structured JSON. The healthy
// / unhealthy decision is made by fixed rules in the app, so the same label
// always yields the same verdict and we can show the arithmetic.
const LABEL_PROMPT = `You are reading a photo of a packaged food label.

Return STRICT JSON only, no prose, matching exactly:
{
  "name": "product name if visible, else empty string",
  "basis": "per_100g" or "per_serving",
  "serving_size_g": number or null,
  "nutrition": {
    "energy_kcal": number|null, "sugars_g": number|null, "fat_g": number|null,
    "saturates_g": number|null, "salt_g": number|null,
    "fibre_g": number|null, "protein_g": number|null
  },
  "ingredients_text": "the full ingredients list exactly as printed, or empty string",
  "declared_allergens": ["names from any Contains: line"]
}

Rules:
- Copy numbers EXACTLY as printed. Never estimate, infer or round.
- "basis" must reflect which column you read. If the table shows both, use per_100g.
- If sodium is given instead of salt, convert: salt_g = sodium_g * 2.5.
- Use null for anything not legible. Do NOT guess.
- Transcribe ingredients verbatim - allergen detection depends on it.
- Output nothing except the JSON object.`;

async function readLabel(env, base64) {
  if (!env.GEMINI_KEY) {
    console.log("[label] GEMINI_KEY secret is not set");
    return { reason: "server" };
  }

  const t0 = Date.now();
  console.log(
    `[label] start — ${Math.round((base64.length * 3) / 4 / 1024)}KB image, model ${GEMINI_MODEL}`,
  );

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${env.GEMINI_KEY}`;

  let res;
  try {
    res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: LABEL_PROMPT }] },
          contents: [
            {
              role: "user",
              parts: [
                { inline_data: { mime_type: "image/jpeg", data: base64 } },
                { text: "Read this label." },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            // Trimmed: the schema is small, and fewer tokens = faster reply.
            maxOutputTokens: 900,
            thinkingConfig: { thinkingBudget: 0 },
            responseMimeType: "application/json",
          },
        }),
      },
      22000, // leave budget for the Groq fallback below
    );
  } catch (e) {
    // Almost always the 28s timeout — a big image on a slow uplink.
    console.log(`[label] fetch threw after ${Date.now() - t0}ms: ${String(e)}`);
    return { reason: "server" };
  }

  if (!res.ok) {
    const body = (await res.text()).slice(0, 400);
    console.log(`[label] gemini HTTP ${res.status} after ${Date.now() - t0}ms: ${body}`);
    // 429 = free-tier quota gone for the day; worth its own message.
    return { reason: res.status === 429 ? "quota" : "server" };
  }

  console.log(`[label] gemini 200 in ${Date.now() - t0}ms`);

  const data = await res.json();
  const cand = data?.candidates?.[0];
  const text = cand?.content?.parts?.[0]?.text;
  if (!text) {
    // finishReason tells us whether it was a safety block, a token cutoff,
    // or genuinely nothing readable in the photo.
    console.log(
      `[label] no text. finishReason=${cand?.finishReason} ` +
        `promptFeedback=${JSON.stringify(data?.promptFeedback || null)}`,
    );
    return { reason: "unreadable" };
  }
  console.log(`[label] parsed ${text.length} chars of JSON`);

  let parsed;
  try {
    parsed = JSON.parse(String(text).replace(/^```json\s*/i, "").replace(/```$/, ""));
  } catch {
    console.log(`[label] unparseable JSON: ${String(text).slice(0, 160)}`);
    return { reason: "unreadable" };
  }
  return validateLabel(parsed);
}

/** Rejects anything we cannot safely act on, and says which check failed. */
function validateLabel(p) {
  if (!p || typeof p !== "object") return { reason: "unreadable" };

  const n = p.nutrition;
  if (!n || typeof n !== "object") return { reason: "unreadable" };

  const numOrNull = (v) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 10000 ? v : null;

  const nutrition = {
    energy_kcal: numOrNull(n.energy_kcal),
    sugars_g: numOrNull(n.sugars_g),
    fat_g: numOrNull(n.fat_g),
    saturates_g: numOrNull(n.saturates_g),
    salt_g: numOrNull(n.salt_g),
    fibre_g: numOrNull(n.fibre_g),
    protein_g: numOrNull(n.protein_g),
  };

  // Need at least two of the four scored nutrients or the verdict is meaningless.
  const scored = ["sugars_g", "fat_g", "saturates_g", "salt_g"].filter(
    (k) => nutrition[k] !== null,
  );
  if (scored.length < 2) {
    console.log(`[label] only ${scored.length} scored nutrient(s) legible`);
    return { reason: "too_few" };
  }

  const basis = p.basis === "per_serving" ? "per_serving" : "per_100g";
  const serving = numOrNull(p.serving_size_g);
  // A per-serving basis without a serving size cannot be rescaled - refuse it
  // rather than scoring numbers that flatter the manufacturer.
  if (basis === "per_serving" && !serving) {
    console.log("[label] per-serving basis with no serving size");
    return { reason: "no_serving" };
  }

  return {
    product: {
    name: String(p.name || "").slice(0, 120),
    basis,
    serving_size_g: serving,
    nutrition,
    ingredients_text: String(p.ingredients_text || "").slice(0, 1500),
    declared_allergens: Array.isArray(p.declared_allergens)
      ? p.declared_allergens.map((a) => String(a).slice(0, 40)).slice(0, 20)
      : [],
    },
  };
}


/**
 * Second reader: Groq's free-tier vision model. Separate quota from Gemini, so
 * a Gemini 429 doesn't take label reading down with it.
 */
async function readLabelGroq(env, base64) {
  if (!env.GROQ_API_KEY) return { reason: "server" };

  const t0 = Date.now();
  console.log("[label] falling back to groq vision");

  let res;
  try {
    res = await fetchWithTimeout(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.GROQ_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: GROQ_VISION_MODEL,
          temperature: 0,
          max_tokens: 900,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: LABEL_PROMPT },
                {
                  type: "image_url",
                  image_url: { url: `data:image/jpeg;base64,${base64}` },
                },
              ],
            },
          ],
        }),
      },
      22000,
    );
  } catch (e) {
    console.log(`[label] groq threw after ${Date.now() - t0}ms: ${String(e)}`);
    return { reason: "server" };
  }

  if (!res.ok) {
    const body = (await res.text()).slice(0, 300);
    console.log(`[label] groq HTTP ${res.status}: ${body}`);
    return { reason: res.status === 429 ? "quota" : "server" };
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) return { reason: "unreadable" };

  try {
    return validateLabel(
      JSON.parse(String(text).replace(/^```json\s*/i, "").replace(/```$/, "")),
    );
  } catch {
    console.log("[label] groq returned unparseable JSON");
    return { reason: "unreadable" };
  }
}

/**
 * Reader chain: Gemini → Groq. Both are free tiers with independent quotas,
 * so exhausting one still leaves a working path.
 */
async function readLabelChain(env, base64) {
  const first = await readLabel(env, base64);
  if (first?.product) return first;

  // Only worth a second attempt when the FIRST failed for a reason another
  // provider might not share — quota or an outage, not an illegible photo.
  if (first?.reason === "quota" || first?.reason === "server") {
    const second = await readLabelGroq(env, base64);
    if (second?.product) return second;
    // Both out of credit reads better than a generic error.
    if (first.reason === "quota" && second?.reason === "quota") {
      return { reason: "quota" };
    }
    return second;
  }
  return first;
}

/** Generates + stores tomorrow-safe today's set. Returns a status string. */
async function runDailyQuizJob(env, { force = false } = {}) {
  const date = utcDateKey();

  if (!force && (await supabaseHasQuiz(env, date))) return "already-exists";

  const { quiz, provider, notes } = await generateQuiz(env, date);
  // Nothing stored: the app keeps getting the last good set, and the next
  // cron retries.
  if (!quiz) return `generation-failed: ${notes.join("; ")}`;

  const ok = await supabaseUpsertQuiz(env, date, quiz, provider);
  return ok ? `stored:${provider}` : "store-failed";
}

export default {
  // Cloudflare cron → fully unattended. Which job runs depends on which
  // schedule fired (event.cron matches the entries in wrangler.toml).
  async scheduled(event, env, ctx) {
    if (event.cron === QUIZ_CRON) {
      ctx.waitUntil(
        runDailyQuizJob(env).then((r) =>
          console.log(`[quiz-cron] ${utcDateKey()} → ${r}`),
        ),
      );
      return;
    }
    // Both broadcast schedules run the same job — it reads the live board and
    // picks "somebody leads" vs "be the first" copy on its own.
    ctx.waitUntil(runEventBroadcast(env));
    // They double as retries for the quiz: a no-op once today's set exists,
    // otherwise another go after a failed 00:05 run.
    ctx.waitUntil(
      runDailyQuizJob(env).then((r) => console.log(`[quiz-retry] ${utcDateKey()} → ${r}`)),
    );
  },

  async fetch(request, env) {
    // Public, cacheable: Jack's pictures for push notifications.
    if (request.method === "GET") {
      const m = new URL(request.url).pathname.match(/^\/jack\/([a-z]+)\.png$/);
      if (m && JACK_PNG[m[1]]) {
        return new Response(base64ToBytes(JACK_PNG[m[1]]), {
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "public, max-age=604800, immutable",
          },
        });
      }
    }

    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405);
    }

    // RevenueCat webhook → subscription mirror in Supabase (PRO_SETUP.md §4).
    // Has its own secret, so it comes before the app-token gate.
    if (new URL(request.url).pathname === "/revenuecat") {
      return handleRevenueCatWebhook(request, env);
    }

    // Cheap gate against drive-by abuse of the public endpoint.
    if (env.APP_TOKEN && request.headers.get("X-App-Token") !== env.APP_TOKEN) {
      return json({ error: "unauthorized" }, 401);
    }

    if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) {
      return json({ error: "too_large" }, 413);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "bad_request" }, 400);
    }

    // ── Data endpoints: the app talks to these instead of Supabase, so no
    // database keys ever ship inside the APK (same pattern as the chat). ──

    // The newest stored quiz set: today's, or the last good one while today's
    // isn't generated yet (just after UTC midnight, or after a failed run).
    // Asking for today's date only left every user with an empty quiz in that
    // window. Returns { questions: [] | null, date, fresh }.
    if (body?.mode === "daily-quiz") {
      const today = utcDateKey();
      const rows = await supabaseSelect(
        env,
        `daily_quiz?select=date,questions&date=lte.${today}&order=date.desc&limit=1`,
      );
      const row = rows?.[0];
      const questions = Array.isArray(row?.questions) ? row.questions : null;
      return json({ questions, date: row?.date || null, fresh: row?.date === today });
    }

    // Global push-up leaderboard for the current UTC day.
    if (body?.mode === "leaderboard") {
      const limit = Math.min(Number(body.limit) || 10, 50);
      const real =
        (await supabaseSelect(
          env,
          `scores?select=id,name,pushup_count,country&order=pushup_count.desc` +
            `&limit=${limit}${utcDayFilter()}`,
        )) || [];
      const seeds = dailySeedEntries();
      const rows = [...real, ...seeds]
        .sort((a, b) => (b.pushup_count || 0) - (a.pushup_count || 0))
        .slice(0, limit);

      let rank = 0;
      const best = Number(body.best) || 0;
      const mine = rows.findIndex((r) => String(r.id) === String(body.userId));
      if (mine >= 0) rank = mine + 1;
      else if (best > 0) {
        const seedsAbove = seeds.filter((r) => r.pushup_count > best).length;
        rank = (await countScoresAbove(env, best)) + seedsAbove + 1;
      }

      return json({ rows, rank });
    }

    // Upsert this user's best score (stamped in UTC so the day is global).
    if (body?.mode === "submit-score") {
      const id = String(body.id || "").trim();
      const count = Number(body.count);
      if (!id || !Number.isFinite(count) || count < 0 || count > 10000) {
        return json({ error: "bad_score" }, 400);
      }
      lastSupabaseError = null;
      const ok = await supabaseUpsert(env, "scores", {
        id,
        name: String(body.name || "Anonymous").slice(0, 60),
        pushup_count: Math.round(count),
        country: body.country ? String(body.country).slice(0, 2) : null,
        date: new Date().toISOString(),
      });
      // On failure, say why (missing table/column, bad key…) instead of a bare false.
      return json(ok ? { ok } : { ok, detail: lastSupabaseError });
    }

    // Pro pre-registration (before the subscription is on sale). One row per
    // Pro ID; re-registering updates it. Stores only: id, plan, first name, note.
    if (body?.mode === "pro-waitlist") {
      const e = body.entry || {};
      const id = String(e.id || "").trim();
      if (!/^(pd_[0-9a-f-]{36}|[A-Za-z0-9]{20,64})$/.test(id)) {
        return json({ error: "bad_id" }, 400);
      }
      const s = (v, n = 60) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
      const joined = Date.parse(e.joined_at);
      lastSupabaseError = null;
      const ok = await supabaseUpsert(env, "pro_waitlist", {
        id,
        plan: e.plan === "monthly" ? "monthly" : "yearly",
        name: s(e.name),
        note: s(e.note, 300),
        joined_at: Number.isFinite(joined) ? new Date(joined).toISOString() : new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      return json(ok ? { ok } : { ok, detail: lastSupabaseError });
    }

    // Reads a photographed food label into structured JSON. The verdict is
    // computed client-side from fixed rules — this only transcribes.
    if (body?.mode === "analyze-label") {
      const image = String(body.image || "");
      if (!image || image.length > 4000000) {
        return json({ error: "bad_image" }, 400);
      }
      const gate = await aiGate(request, env, "label");
      if (gate.error) {
        // The scan screen understands "quota"; a status code would read as an outage.
        return json({ product: null, reason: "quota" });
      }
      console.log(`[label] request received, ${image.length} chars`);
      const out = await readLabelChain(env, image);
      console.log(`[label] result: ${out?.product ? "product" : out?.reason}`);
      return out?.product
        ? json({ product: out.product })
        : json({ product: null, reason: out?.reason || "unreadable" });
    }

    // Manual triggers: a push to every user, and a paid quiz generation. The
    // app token is public, so these need the private ADMIN_TOKEN secret.
    if (body?.mode === "broadcast-event" || body?.mode === "generate-quiz") {
      if (!env.ADMIN_TOKEN || !safeEqual(request.headers.get("X-Admin-Token") || "", env.ADMIN_TOKEN)) {
        return json({ error: "forbidden" }, 403);
      }
    }

    // Manual trigger for the event broadcast (same code both crons run) —
    // handy for testing: { "mode": "broadcast-event" }
    if (body?.mode === "broadcast-event") {
      const result = await runEventBroadcast(env);
      return json({ result });
    }

    // Manual trigger for the daily quiz job (same code the cron runs) —
    // handy for testing: { "mode": "generate-quiz", "force": true }
    if (body?.mode === "generate-quiz") {
      lastSupabaseError = null;
      const result = await runDailyQuizJob(env, { force: !!body.force });
      return json({
        result,
        date: utcDateKey(),
        ...(lastSupabaseError ? { detail: lastSupabaseError } : {}),
      });
    }

    const mode = body?.mode === "analyze" ? "analyze" : "chat";
    const profileLine = buildProfileLine(body?.profile || {});

    // Build the system + user text once; both providers reuse it.
    let systemText, userText, maxTokens;
    if (mode === "analyze") {
      const stats = body?.stats;
      if (!stats || typeof stats !== "object") {
        return json({ error: "missing_stats" }, 400);
      }
      const gate = await aiGate(request, env, "analyze");
      if (gate.error) return json(gate.body, gate.status); // the app writes its own review
      systemText = ANALYSIS_PROMPT;
      userText =
        (profileLine ? `${profileLine}\n\n` : "") +
        `Here is the user's completed-workout data from the app:\n${JSON.stringify(stats).slice(0, MAX_STATS_CHARS)}`;
      maxTokens = 900;
    } else {
      const question = String(body?.question || "").slice(0, MAX_QUESTION_CHARS).trim();
      if (!question) return json({ error: "empty_question" }, 400);

      // Who's asking, Pro or not, and today's allowance (see aiGate).
      const gate = await aiGate(request, env, "chat", { question, rewards: body?.rewards });
      if (gate.error) return json(gate.body, gate.status);

      systemText = SYSTEM_PROMPT;
      userText = profileLine ? `${profileLine}\n\nQuestion: ${question}` : question;
      maxTokens = 800;
    }

    // ── Provider chain: Gemini (primary) → Groq (fallback) ──
    let result = await callGemini(env, systemText, userText, maxTokens);
    let provider = "gemini";

    if (result.status !== "ok") {
      const groq = await callGroq(env, systemText, userText, maxTokens);
      if (groq.status === "ok") {
        result = groq;
        provider = "groq";
      } else if (result.status === "quota" || groq.status === "quota") {
        // Both free tiers tapped out → let the app show a "try later" message.
        return json({ error: "quota", quotaExhausted: true }, 429);
      } else {
        return json({ error: "upstream_error" }, 502);
      }
    }

    return json({ reply: result.text, provider });
  },
};

// ── Gemini (Google AI Studio, free tier) ──
async function callGemini(env, systemText, userText, maxTokens, jsonMode = false) {
  if (!env.GEMINI_KEY) return { status: "fail" };

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${env.GEMINI_KEY}`;
  const payload = {
    systemInstruction: { parts: [{ text: systemText }] },
    contents: [{ role: "user", parts: [{ text: userText }] }],
    generationConfig: {
      temperature: jsonMode ? 0.9 : 0.7, // more variety for daily question sets
      maxOutputTokens: maxTokens,
      thinkingConfig: { thinkingBudget: 0 }, // 2.5 Flash thinking eats the budget
      // Structured output makes the quiz JSON reliably parseable.
      ...(jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  // 500/503 are transient overloads on the free tier — retry briefly.
  const RETRYABLE = new Set([500, 503]);
  for (let attempt = 1; attempt <= 3; attempt++) {
    let res;
    try {
      res = await fetchWithTimeout(
        url,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
        // A 13-question set is ~2k tokens; 20 s cut some of them off mid-answer.
        jsonMode ? 45000 : 20000,
      );
    } catch {
      if (attempt === 3) return { status: "fail" };
      await sleep(300 * attempt);
      continue;
    }
    if (res.status === 429) return { status: "quota" };
    if (RETRYABLE.has(res.status) && attempt < 3) {
      await sleep(500 * attempt);
      continue;
    }
    if (!res.ok) return { status: "fail" };
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("").trim();
    return text ? { status: "ok", text } : { status: "fail" };
  }
  return { status: "fail" };
}

// ── Groq (OpenAI-compatible, free tier) ──
async function callGroq(env, systemText, userText, maxTokens, jsonMode = false) {
  if (!env.GROQ_API_KEY) return { status: "fail" };

  let res;
  try {
    res = await fetchWithTimeout(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages: [
            { role: "system", content: systemText },
            { role: "user", content: userText },
          ],
          temperature: jsonMode ? 0.9 : 0.7,
          max_tokens: maxTokens,
          // JSON mode needs an object at the top level — the quiz prompt asks
          // for {"questions": [...]}.
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        }),
      },
      jsonMode ? 45000 : 20000,
    );
  } catch {
    return { status: "fail" };
  }

  if (res.status === 429) return { status: "quota" };
  if (!res.ok) return { status: "fail" };
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  return text ? { status: "ok", text } : { status: "fail" };
}

function buildProfileLine(raw) {
  const p = raw && typeof raw === "object" ? { ...raw } : {};
  // Short values only: the profile must not be a way to send a long prompt.
  for (const k of ["gender", "age", "weight", "height", "goal", "experience"]) {
    if (p[k] != null) p[k] = ["string", "number"].includes(typeof p[k]) ? String(p[k]).slice(0, 40) : "";
  }
  const bits = [];
  if (p.gender) bits.push(p.gender);
  if (p.age) bits.push(`${p.age}y`);
  if (p.weight) bits.push(`${p.weight}kg`);
  if (p.height) bits.push(`${p.height}cm`);
  if (p.goal) bits.push(`goal: ${p.goal}`);
  if (p.experience) bits.push(`level: ${p.experience}`);
  let line = bits.length ? `User profile — ${bits.join(", ")}.` : "";
  // Body parts the user said are injured or painful (from the app's signup).
  const inj = Array.isArray(p.injuries)
    ? p.injuries.filter((x) => typeof x === "string").map((x) => x.slice(0, 20)).slice(0, 10)
    : [];
  if (inj.length) {
    line += ` Injuries / pain: ${inj.join(", ")}. Avoid loading these areas, suggest safer alternatives and the app's recovery workouts, and recommend seeing a doctor or physio if pain persists.`;
  }
  // Food profile from the app's Pro form: shapes meal ideas and recipes.
  const f = p.food && typeof p.food === "object" ? p.food : null;
  if (f) {
    const t = (v, n = 30) => (typeof v === "string" ? v.slice(0, n) : "");
    const bits2 = [];
    if (t(f.diet)) bits2.push(`diet: ${t(f.diet)}`);
    if (t(f.cuisine)) bits2.push(`cuisine: ${t(f.cuisine)}`);
    if (t(f.cooking)) bits2.push(`cooking skill: ${t(f.cooking)}`);
    if (t(f.activity)) bits2.push(`daily activity: ${t(f.activity)}`);
    if (Number.isFinite(f.mealsPerDay)) bits2.push(`${Math.min(6, Math.max(1, f.mealsPerDay))} meals/day`);
    if (Number.isFinite(f.targetKg) && f.targetKg > 20 && f.targetKg < 300) bits2.push(`target weight ${f.targetKg}kg`);
    const avoid = Array.isArray(f.avoid) ? f.avoid.map((x) => t(x, 20)).filter(Boolean).slice(0, 6) : [];
    if (avoid.length) bits2.push(`avoids: ${avoid.join(", ")}`);
    if (bits2.length) {
      line += ` Food profile — ${bits2.join("; ")}. Suggest meals from this cuisine that fit this diet (never suggest avoided foods or anything against the diet), match recipes to the cooking skill (no-cook/ready options if they don't cook), and size portions for the goal.`;
    }
  }
  // Set by the app when a woman has done the Pregnancy / Post Pregnancy plan.
  const m = p.motherhood;
  const since = /^\d{4}-\d{2}-\d{2}$/.test(String(m?.lastDone || "")) ? ` (last on ${m.lastDone})` : "";
  if (m?.stage === "pregnancy") {
    line += ` She has been doing the app's Pregnancy workout${since}, so she is likely pregnant: keep workout advice low-impact (no lying flat on the back after the first trimester, no heavy lifting, contact sports or breath-holding), stop on pain, dizziness or bleeding; for diet favour pregnancy-safe foods (folate, iron, calcium, protein, hydration; avoid alcohol, raw/undercooked meat, eggs or fish, unpasteurised dairy, high-mercury fish, excess caffeine) with no aggressive calorie deficits. Remind her to follow her doctor's advice.`;
  } else if (m?.stage === "postpartum") {
    line += ` She has been doing the app's Post Pregnancy workout${since}, so she has recently given birth: favour gentle core and pelvic-floor rebuilding, watch for diastasis recti, no high-impact or heavy lifting until her doctor clears her (longer after a C-section); for diet keep a mild deficit at most, enough protein, iron and fluids, and extra calories if breastfeeding. Be warm and encouraging.`;
  }
  return line;
}

async function fetchWithTimeout(url, opts, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}


// ═════════════════════════════════════════════════════════════════════════════
// Pro access: Firebase ID token → uid → RevenueCat entitlement → daily caps
// ═════════════════════════════════════════════════════════════════════════════
//   vars:    FIREBASE_PROJECT_ID (wrangler.toml)
//   secrets: RC_SECRET_KEY (RevenueCat secret API key, sk_…)
//   table:   ai_usage + function increment_ai_usage (see SETUP.md)

const FREE_DAILY = 5;
const REWARD_GRANT = 3;
const FREE_HARD_CAP = 15;
const PRO_DAILY_CAP = 150; // generous; only stops scripted abuse
// Other AI features, per user per day: [free, Pro].
const FEATURE_CAPS = { analyze: [5, 20], label: [8, 8] };
// All free AI requests from one network per day: stops someone creating many
// anonymous accounts, or calling without one. High because mobile networks
// put many real users behind one address. Pro members are exempt.
const FREE_PER_IP = 200;
// Every AI request, all users, per day (AI_DAILY_BUDGET in wrangler.toml).
// Free users stop at 80%, so the last part is always kept for Pro members.
const DEFAULT_DAILY_BUDGET = 3000;
const FREE_BUDGET_SHARE = 0.8;

// Same rules as the app's constants/dietIntent.js — keep both in sync.
const DIET_RES = [
  /\b(diet|dieting|meal ?plan|meal prep|nutrition|nutritionist|macros?|micros?)\b/i,
  /\b(what|which|how much|how many|best|good|healthy)\b.{0,30}\b(eat|eating|food|foods|breakfast|lunch|dinner|snack|snacks)\b/i,
  /\b(eat|eating)\b.{0,25}\b(lose|gain|bulk|cut|before|after|for)\b/i,
  /\b(recipe|recipes|protein (intake|shake|powder|food|rich)|calorie (deficit|surplus|intake)|daily calories)\b/i,
  /\b(keto|intermittent fasting|vegan diet|veg diet|carbs?|sugar intake|cheat meal|supplements?|creatine|whey)\b/i,
];
function isDietQuestion(text) {
  const t = String(text || "").slice(0, 500);
  return DIET_RES.some((re) => re.test(t));
}

// ── Firebase ID token verification (RS256, Google's rotating public keys) ──
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let jwksCache = { keys: null, until: 0 };

async function googleKeys() {
  if (jwksCache.keys && Date.now() < jwksCache.until) return jwksCache.keys;
  const res = await fetchWithTimeout(JWKS_URL, {}, 5000);
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  const { keys } = await res.json();
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "")?.[1]) || 3600;
  jwksCache = { keys, until: Date.now() + Math.min(maxAge, 21600) * 1000 };
  return keys;
}

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

/** The uid from a valid "Authorization: Bearer <Firebase ID token>", else null. */
async function verifiedUid(request, env) {
  const project = env.FIREBASE_PROJECT_ID;
  const m = /^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get("Authorization") || "");
  if (!project || !m) return null;
  try {
    const [h, p, sig] = m[1].split(".");
    const header = b64urlJson(h);
    const claims = b64urlJson(p);
    if (header.alg !== "RS256" || !header.kid) return null;
    const now = Math.floor(Date.now() / 1000);
    if (claims.aud !== project) return null;
    if (claims.iss !== `https://securetoken.google.com/${project}`) return null;
    if (!(claims.exp > now) || claims.iat > now + 300) return null;
    if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128) return null;
    const jwk = (await googleKeys()).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      b64urlToBytes(sig),
      new TextEncoder().encode(`${h}.${p}`),
    );
    return ok ? claims.sub : null;
  } catch (e) {
    console.log(`[auth] token check failed: ${String(e)}`);
    return null;
  }
}

// ── RevenueCat: does this uid have an active "pro" entitlement? ──
const proCache = new Map(); // uid → { pro, until }   (per isolate, 5 min)

async function hasProEntitlement(env, uid) {
  if (!env.RC_SECRET_KEY) return false;
  const hit = proCache.get(uid);
  if (hit && Date.now() < hit.until) return hit.pro;
  try {
    const res = await fetchWithTimeout(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}`,
      { headers: { Authorization: `Bearer ${env.RC_SECRET_KEY}`, Accept: "application/json" } },
      5000,
    );
    if (!res.ok) throw new Error(`rc ${res.status}`);
    const data = await res.json();
    const ent = data?.subscriber?.entitlements?.pro;
    const exp = ent?.expires_date ? Date.parse(ent.expires_date) : null;
    const pro = !!ent && (exp === null || exp > Date.now());
    // "Not Pro" is cached briefly so a fresh purchase counts within seconds.
    proCache.set(uid, { pro, until: Date.now() + (pro ? 5 * 60 : 30) * 1000 });
    if (proCache.size > 5000) proCache.clear();
    return pro;
  } catch (e) {
    console.log(`[rc] check failed: ${String(e)}`);
    // RevenueCat unreachable: don't punish a possibly-paying user for a few minutes.
    return hit ? hit.pro : false;
  }
}

// ── One gate in front of every AI call ──
// Returns { uid, pro } when allowed, else { error, status, body }.
//   1. burst limit (Cloudflare rate limiter)
//   2. verified Firebase uid → Pro or free, read from RevenueCat, never from
//      anything the app claims
//   3. daily caps per user and, for free use, per network
//   4. a daily total for the whole service, so a bill can't run away
const refuse = (status, body) => ({ error: body.error, status, body });

async function aiGate(request, env, kind, { question = "", rewards = 0 } = {}) {
  const ip = await ipKey(request, env);
  const uid = await verifiedUid(request, env);
  if (env.AI_BURST) {
    try {
      const { success } = await env.AI_BURST.limit({ key: uid || ip });
      if (!success) return refuse(429, { error: "quota", quotaExhausted: true });
    } catch (e) {
      console.log(`[gate] burst limiter failed: ${String(e)}`);
    }
  }
  if (!uid && env.REQUIRE_AUTH === "1") return refuse(401, { error: "unauthorized" });

  const pro = uid ? await hasProEntitlement(env, uid) : false;
  if (uid && !pro && kind === "chat" && isDietQuestion(question)) {
    return refuse(402, { error: "pro_required", feature: "diet" });
  }

  if (uid) {
    // Chat: Free 5 (+3 per rewarded video, max 15). Pro: abuse cap.
    const videos = Math.max(0, Math.min(10, Number(rewards) || 0));
    const cap =
      kind === "chat"
        ? pro
          ? PRO_DAILY_CAP
          : Math.min(FREE_DAILY + videos * REWARD_GRANT, FREE_HARD_CAP)
        : FEATURE_CAPS[kind][pro ? 1 : 0];
    if ((await countUse(env, uid, kind)) > cap) return refuse(402, { error: "limit", pro });
  }
  if (!pro && (await countUse(env, ip, "ai")) > FREE_PER_IP) {
    return refuse(429, { error: "quota", quotaExhausted: true });
  }

  const budget = Number(env.AI_DAILY_BUDGET) > 0 ? Number(env.AI_DAILY_BUDGET) : DEFAULT_DAILY_BUDGET;
  const total = await countUse(env, "_all", "ai");
  if (total > (pro ? budget : budget * FREE_BUDGET_SHARE)) {
    console.log(`[gate] daily budget reached: ${total}/${budget} (pro ${pro})`);
    return refuse(429, { error: "quota", quotaExhausted: true });
  }
  return { uid, pro };
}

/** A network's counter key. Hashed: the address itself is never stored. */
async function ipKey(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const salt = env.SUPABASE_SERVICE_KEY || env.APP_TOKEN || "";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}|${ip}`));
  return `ip:${[...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

// Today's count including this use. If the database can't count (missing
// table, outage) this Worker instance counts in memory, so limits still hold
// roughly instead of disappearing.
let memUse = { day: "", counts: new Map() };
async function countUse(env, who, kind) {
  const day = utcDateKey();
  if (memUse.day !== day || memUse.counts.size > 20000) memUse = { day, counts: new Map() };
  const k = `${kind}|${who}`;
  const local = (memUse.counts.get(k) || 0) + 1;
  memUse.counts.set(k, local);
  return (await bumpUsage(env, who, kind)) ?? local;
}

// ── RevenueCat webhook: keep pro_subscriptions (Supabase) up to date ──
// RevenueCat stays the source of truth (and the Worker still asks it live);
// this table is a copy for queries and support. Each event only says "this
// user changed": the current state is re-read from RevenueCat, so retried or
// out-of-order events can't leave a stale row.
//   secret: RC_WEBHOOK_AUTH (same value as the webhook's Authorization header)
function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const isoOrNull = (v) => {
  const t = typeof v === "number" ? v : Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

async function handleRevenueCatWebhook(request, env) {
  const expected = env.RC_WEBHOOK_AUTH;
  if (!expected || !safeEqual(request.headers.get("Authorization") || "", expected)) {
    return json({ error: "unauthorized" }, 401);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const ev = body?.event || {};
  const ids = new Set(
    [ev.app_user_id, ...(ev.transferred_from || []), ...(ev.transferred_to || [])].filter(
      (x) => typeof x === "string" && x && x.length <= 128,
    ),
  );
  for (const id of ids) {
    proCache.delete(id);
    // RevenueCat's own anonymous ids aren't users the app or Worker knows.
    if (id.startsWith("$RCAnonymousID")) continue;
    if (!(await mirrorSubscriber(env, id, ev))) {
      return json({ error: "store_failed" }, 500); // RevenueCat retries later
    }
  }
  return json({ ok: true });
}

async function mirrorSubscriber(env, uid, ev) {
  if (!env.RC_SECRET_KEY) return false;
  let sub;
  try {
    const res = await fetchWithTimeout(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}`,
      { headers: { Authorization: `Bearer ${env.RC_SECRET_KEY}`, Accept: "application/json" } },
      8000,
    );
    if (!res.ok) throw new Error(`rc ${res.status}`);
    sub = (await res.json())?.subscriber || {};
  } catch (e) {
    console.log(`[rc-webhook] read ${uid} failed: ${String(e)}`);
    return false;
  }
  const ent = sub.entitlements?.pro || null;
  const exp = ent?.expires_date ? Date.parse(ent.expires_date) : null;
  const active = !!ent && (exp === null || exp > Date.now());
  const product = ent?.product_identifier || null;
  const s = (product && sub.subscriptions?.[product]) || {};
  const row = {
    user_id: uid,
    active,
    product,
    store: s.store || ev.store || null,
    period_type: s.period_type || null, // normal | trial | intro
    expires_at: isoOrNull(ent?.expires_date),
    will_renew: active ? !s.unsubscribe_detected_at : false,
    billing_issue: !!s.billing_issues_detected_at,
    sandbox: !!s.is_sandbox,
    first_seen_at: isoOrNull(sub.first_seen),
    last_event: typeof ev.type === "string" ? ev.type.slice(0, 40) : null,
    last_event_at: isoOrNull(ev.event_timestamp_ms),
    updated_at: new Date().toISOString(),
  };
  return supabaseUpsert(env, "pro_subscriptions", row);
}

// ── Per-user daily usage counter (Supabase RPC; null = counting unavailable) ──
async function bumpUsage(env, uid, kind) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return null;
  try {
    const res = await fetchWithTimeout(
      `${env.SUPABASE_URL}/rest/v1/rpc/increment_ai_usage`,
      {
        method: "POST",
        headers: { ...sbHeaders(env), "Content-Type": "application/json" },
        body: JSON.stringify({ p_uid: uid, p_day: utcDateKey(), p_kind: kind }),
      },
      5000,
    );
    if (!res.ok) {
      console.log(`[usage] rpc ${res.status}: ${await res.text()}`);
      return null;
    }
    const n = Number(await res.json());
    return Number.isFinite(n) ? n : null;
  } catch (e) {
    console.log(`[usage] failed: ${String(e)}`);
    return null;
  }
}

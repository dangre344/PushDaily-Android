import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { memo, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Animated,
  Easing,
  FlatList,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Markdown from "react-native-markdown-display";
import { SafeAreaView } from "react-native-safe-area-context";
import { Toast } from "toastify-react-native";
import { RewardedAdManager } from "../../ads/Admobmanager";
import { isProActive, openPro } from "../../constants/pro";
import { PRO_SALES_OPEN } from "../../constants/proWaitlist";
import { colors } from "../../constants/colors";
import { recommendForMessage } from "../../constants/chatRecommendations";
import { bodyParts } from "../../constants/Constants";
import { Logger } from "../../constants/Logger";
import { trackEvent } from "../../constants/mixpanel";
import {
  analyzeWorkoutsAI,
  askTrainer,
  grantRewardQuestions,
  PRO_CHATS_PER_DAY,
} from "../../constants/trainerAI";
import {
  matchQuestions,
  QUICK_QUESTIONS,
  TRAINER_GREETING,
  TRAINER_NAME,
} from "../../constants/trainerChat";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";
import {
  getAllWorkouts,
  getProfileStats,
  initDB,
} from "../../offlinedb/workoutdb";
import WorkoutLevelModal from "../workouts/Componenets/WorkoutLevelModal";

const ANALYSIS_AD_COUNT = 1; // rewarded ads required to unlock the analysis

// Suggestion chips, paired top/bottom into columns for the two-row strip.
const PLAN_CHIP = "__plan__";
const CHIP_COLUMNS = [PLAN_CHIP, ...QUICK_QUESTIONS].reduce((cols, q, i) => {
  if (i % 2 === 0) cols.push([q]);
  else cols[cols.length - 1].push(q);
  return cols;
}, []);

// The chip strip scrolls sideways, which users didn't notice. Edge fades use
// the screen background so they blend in (must match styles.screen).
const CHIP_FADE_BG = colors.screen;
const CHIP_FADE_CLEAR = "rgba(247,248,250,0)";
// The "it scrolls" nudge plays once per app launch, not on every visit.
let chipsNudged = false;

// Messages that should trigger the "analyse my week → pick a body part" flow
// instead of going to the AI.
const PLAN_INTENT =
  /(plan|suggest|recommend|what)[^?]*\b(workout|train|training|exercise|session)\b|\bweekly plan\b|\bthis week\b|\bwhat should i (train|do)\b|\btoday'?s (workout|plan|session)\b/i;

// Free users asking what Pro is / includes / costs, or about the 28-day plans:
// Jack doesn't describe it in text — he shows the Pro card, which opens the
// real Pro screen (always current prices, plans and terms).
export const PRO_INTENT =
  /\b(pro|premium|subscription|subscribe|membership)\b[^?.!]*\b(plans?|features?|includes?|get|cost|price|worth|offers?|benefits?|has|have|give)\b|\b(what|which|how much|tell me)\b[^?.!]*\b(pro|premium|subscription)\b|\b28[- ]?days?\b|\b(fat[- ]?loss|body sculpt|sculpt) (plans?|programs?|journey)\b|\bupgrade\b/i;

// ─── In-app workout recommendations ──────────────────────────────────────────
// constants/chatRecommendations.js picks up to 3 real workouts (built-in plans,
// Recover from Injury and Discover sessions) for what the user asked.
// A message that clearly asks for a workout ("workout for my back pain") is
// answered right here with Jack's line + the cards; anything else goes to the
// AI first and the cards follow its answer.
const WANTS_WORKOUT = /\b(workouts?|exercises?|routines?|sessions?|moves?|stretch(es)?|train(ing)?|plan)\b/i;

// Push/Pull/Legs split used to suggest today's focus.
const PPL_GROUPS = {
  Push: ["Chest", "Shoulder"],
  Pull: ["Back", "Arms"],
  Legs: ["Legs"],
};

const groupOf = (bodyPart) => {
  for (const [g, parts] of Object.entries(PPL_GROUPS)) {
    if (parts.includes(bodyPart)) return g;
  }
  return null; // e.g. Abs sits outside the rotation
};

// Rotate Push → Pull → Legs based on the most recently trained group.
const suggestTodayGroup = (all) => {
  const order = ["Push", "Pull", "Legs"];
  const sorted = [...all].sort(
    (a, b) => new Date(b.dateTime) - new Date(a.dateTime),
  );
  let last = null;
  for (const w of sorted) {
    const g = groupOf(w.bodyPart);
    if (g) {
      last = g;
      break;
    }
  }
  if (!last) return "Push";
  return order[(order.indexOf(last) + 1) % order.length];
};

const buildPlanMessage = (all, group) => {
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recent = all.filter((w) => new Date(w.dateTime).getTime() >= weekAgo);
  const parts = [...new Set(recent.map((w) => w.bodyPart).filter(Boolean))];
  const intro = recent.length
    ? `This week you trained ${parts.join(", ")} across ${recent.length} session${recent.length > 1 ? "s" : ""}.`
    : `You haven't logged a workout this week yet — let's change that today!`;
  return (
    `${intro}\n\n` +
    `Following a push / pull / legs split, today I suggest a ${group} day ` +
    `(${PPL_GROUPS[group].join(" & ")}) so your other muscles keep recovering.\n\n` +
    `Pick a body part below to start 👇`
  );
};

const ms = (n) => scaling().moderateScale(n);

// Jack's avatar — bundled local photo.
const TRAINER_AVATAR = require("../../assets/images/trainer_avatar.webp");

const timeNow = () =>
  new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// ─── Typing indicator: three bouncing dots ───────────────────────────────────
function TypingDots() {
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const anims = dots.map((dot, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 160),
          Animated.timing(dot, {
            toValue: 1,
            duration: 320,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(dot, {
            toValue: 0,
            duration: 320,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay((2 - i) * 160),
        ]),
      ),
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, []);

  return (
    <View style={styles.typingRow}>
      {dots.map((dot, i) => (
        <Animated.View
          key={i}
          style={[
            styles.typingDot,
            {
              opacity: dot.interpolate({
                inputRange: [0, 1],
                outputRange: [0.35, 1],
              }),
              transform: [
                {
                  translateY: dot.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, -ms(4)],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

// ─── A single chat bubble (entrance animation on mount) ─────────────────────
// memo'd: during streaming the parent re-renders every ~45ms, and re-parsing
// Markdown for every bubble each tick is what made the chat lag.
const Bubble = memo(function Bubble({ message, streamingText }) {
  const isUser = message.role === "user";
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, []);

  // While streaming, show the partial text for this bubble instead.
  const text = message.streaming ? streamingText : message.text;

  // Long-press a finished bubble to copy its text. expo-clipboard is a native
  // module, so lazy-require it and fail gracefully if the app hasn't been
  // rebuilt yet (avoids "Cannot find native module ExpoClipboard" crashing).
  const copyText = async () => {
    if (message.streaming || !text) return;
    try {
      const Clipboard = require("expo-clipboard");
      await Clipboard.setStringAsync(String(text));
      Toast.success("Copied to clipboard", "bottom");
    } catch (e) {
      Toast.info("Rebuild the app to enable copy.", "bottom");
    }
  };

  return (
    <Animated.View
      style={[
        styles.bubbleRow,
        isUser ? styles.bubbleRowUser : styles.bubbleRowTrainer,
        {
          opacity: anim,
          transform: [
            {
              translateY: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [10, 0],
              }),
            },
          ],
        },
      ]}
    >
      {!isUser && (
        <Image
          source={TRAINER_AVATAR}
          style={styles.trainerAvatarSmall}
          contentFit="cover"
        />
      )}

      <TouchableOpacity
        activeOpacity={0.85}
        onLongPress={copyText}
        delayLongPress={250}
        style={[
          styles.bubble,
          isUser ? styles.bubbleUser : styles.bubbleTrainer,
        ]}
      >
        {message.streaming ? (
          // Plain Text while typing — parsing Markdown on every tick is slow.
          <Text
            style={isUser ? styles.bubbleTextUser : styles.bubbleTextTrainer}
          >
            {text}
            <Text style={styles.caret}>▍</Text>
          </Text>
        ) : (
          <Markdown
            style={{
              body: isUser ? styles.bubbleTextUser : styles.bubbleTextTrainer,
              strong: { fontFamily: "OpenSans_700Bold" },
            }}
          >
            {text}
          </Markdown>
        )}

        {!message.streaming && (
          <Text style={isUser ? styles.timeUser : styles.timeTrainer}>
            {message.time}
          </Text>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
});

export default function TrainerChat() {
  const router = useRouter();
  const { user } = useUser();

  // Newest message first — the FlatList is inverted so the latest sits at
  // the bottom and the keyboard never hides new messages.
  const [messages, setMessages] = useState([
    {
      id: "greeting",
      role: "trainer",
      text: TRAINER_GREETING,
      time: timeNow(),
    },
  ]);
  // Opened from an exercise screen? Start with that question already typed so
  // the user just hits send. Read once — editing it must not be overwritten.
  const { prefill } = useLocalSearchParams();
  const [input, setInput] = useState(
    typeof prefill === "string" ? prefill : "",
  );
  const [thinking, setThinking] = useState(false); // dots phase
  const [streamingText, setStreamingText] = useState(""); // token phase
  const [analyzing, setAnalyzing] = useState(false); // workout-analysis flow
  const [hasWorkouts, setHasWorkouts] = useState(false); // gate the analyze button
  const [analysisDone, setAnalysisDone] = useState(false); // hide analyze after use
  const [levelModalVisible, setLevelModalVisible] = useState(false);
  const [selectedBodyPart, setSelectedBodyPart] = useState(null);
  const streamTimer = useRef(null);
  const idRef = useRef(0);
  const { t } = useTranslation();

  // Globally-unique id (time-prefixed) so restored ids never collide with new
  // ones created after reload.
  const newId = (role) => `${role}-${Date.now().toString(36)}-${++idRef.current}`;

  const busy = thinking || analyzing || !!streamTimer.current;
  // Always offer the chips — including on a revisit with saved history.
  const showQuickQuestions = !busy;
  // Live "as you type" suggestions.
  const typeSuggestions = matchQuestions(input);
  const showChipStrip = showQuickQuestions && typeSuggestions.length === 0;

  // ── Chip strip: make "there's more to the right" obvious ──
  // A fade + chevron on the right while more chips are off-screen (tap it to
  // scroll on), a fade on the left once scrolled, and a one-time nudge.
  const chipsRef = useRef(null);
  const chipsMetrics = useRef({ x: 0, width: 0, content: 0 });
  const chipsTimers = useRef([]);
  const [chipsEdge, setChipsEdge] = useState({ atStart: true, atEnd: true });

  const updateChipsEdge = () => {
    const { x, width, content } = chipsMetrics.current;
    if (!width || !content) return;
    const atStart = x <= 4;
    const atEnd = x + width >= content - 4;
    setChipsEdge((prev) =>
      prev.atStart === atStart && prev.atEnd === atEnd ? prev : { atStart, atEnd },
    );
  };

  const maybeNudgeChips = () => {
    const { width, content } = chipsMetrics.current;
    if (chipsNudged || !width || content <= width + 4) return;
    chipsNudged = true;
    const peek = Math.min(ms(70), content - width);
    chipsTimers.current.push(
      setTimeout(() => chipsRef.current?.scrollTo({ x: peek, animated: true }), 700),
      setTimeout(() => chipsRef.current?.scrollTo({ x: 0, animated: true }), 1350),
    );
  };

  const scrollChipsForward = () => {
    const { x, width, content } = chipsMetrics.current;
    const next = Math.min(x + width * 0.75, Math.max(0, content - width));
    chipsRef.current?.scrollTo({ x: next, animated: true });
  };

  // The strip remounts after every answer and starts back at the left edge.
  useEffect(() => {
    if (!showChipStrip) return;
    chipsMetrics.current.x = 0;
    updateChipsEdge();
  }, [showChipStrip]);

  useEffect(() => () => chipsTimers.current.forEach(clearTimeout), []);

  useEffect(() => {
    return () => clearInterval(streamTimer.current);
  }, []);

  // Know up-front whether there's any history (gates the analyze button).
  useEffect(() => {
    // Warm up the rewarded ad so the first "Watch ad" tap doesn't find it cold.
    try {
      RewardedAdManager.getInstance().load();
    } catch {}
    (async () => {
      try {
        await initDB();
        const all = await getAllWorkouts();
        setHasWorkouts((all?.length || 0) > 0);
      } catch {
        setHasWorkouts(false);
      }
    })();
  }, []);

  const streamReply = (fullText, onDone) => {
    const words = fullText.split(" ");
    const msgId = newId("t");
    let i = 0;

    setStreamingText("");
    setMessages((prev) => [
      {
        id: msgId,
        role: "trainer",
        text: "",
        streaming: true,
        time: timeNow(),
      },
      ...prev,
    ]);

    streamTimer.current = setInterval(() => {
      i++;
      setStreamingText(words.slice(0, i).join(" "));
      if (i >= words.length) {
        clearInterval(streamTimer.current);
        streamTimer.current = null;
        setStreamingText("");
        const finalTime = timeNow();
        // Finalize the bubble with the full text.
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? { ...m, text: fullText, streaming: false, time: finalTime }
              : m,
          ),
        );
        onDone?.();
      }
    }, 45);
  };

  const sendMessage = async (raw) => {
    const text = String(raw ?? input).trim();
    if (!text || busy) return;

    // "What's in Pro?", "28-day plan?" (free users) → the Pro card.
    if (!isProActive() && PRO_INTENT.test(text)) {
      setInput("");
      setMessages((prev) => [{ id: newId("u"), role: "user", text, time: timeNow() }, ...prev]);
      trackEvent("Trainer Message Sent", { message: text.slice(0, 500), length: text.length, isQuickQuestion: typeof raw === "string" });
      trackEvent("Chat Pro Gate", { reason: "pro_info", question: text.slice(0, 200) });
      setThinking(true);
      setTimeout(() => {
        setThinking(false);
        setMessages((prev) => [
          {
            id: newId("pro"),
            role: "trainer",
            kind: "pro",
            reason: "pro_info",
            cta: "See what's in Pro",
            title: "Push Daily Pro",
            text: "28-day Fat Loss & Body Sculpt plans that change every cycle, a daily workout + meal plan, and more. Easier to show you than tell 👇",
            time: timeNow(),
          },
          ...prev,
        ]);
      }, 450);
      return;
    }

    // A specific need + a request for a workout ("back pain exercises", "5 min
    // workout") → Jack answers here with matching workouts, no AI needed.
    const recs = recommendForMessage(text, { level: user?.experience || "Beginner" });
    if (recs && (WANTS_WORKOUT.test(text) || PLAN_INTENT.test(text))) {
      setInput("");
      setMessages((prev) => [{ id: newId("u"), role: "user", text, time: timeNow() }, ...prev]);
      trackEvent("Trainer Message Sent", { message: text.slice(0, 500), length: text.length, isQuickQuestion: typeof raw === "string" });
      trackEvent("Chat Recommendations Shown", {
        question: text.slice(0, 200),
        items: recs.items.map((i) => i.ref).join(","),
        source: "local",
      });
      setThinking(true);
      setTimeout(() => {
        setThinking(false);
        streamReply(recs.say, () => addRecCard(recs, text));
      }, 450);
      return;
    }

    // "Plan my workout / what should I train?" → analyse this week's logs and
    // show body-part chips instead of asking the AI.
    if (PLAN_INTENT.test(text)) {
      setInput("");
      runPlanToday(text);
      return;
    }

    setInput("");
    const userMsg = { id: newId("u"), role: "user", text, time: timeNow() };
    setMessages((prev) => [userMsg, ...prev]);

    trackEvent("Trainer Message Sent", {
      message: text.slice(0, 500),
      length: text.length,
      isQuickQuestion: typeof raw === "string",
    });

    // Thinking dots, then stream the reply word by word.
    setThinking(true);

    let result = await askTrainer(text, user);

    // Free AI answers used up → show the rewarded ad directly (no confirm popup).
    if (result?.status === "need_reward") {
      const mgr = RewardedAdManager.getInstance();
      const ready = await waitForAd(mgr); // wait for the first load
      const { earned } = ready ? await mgr.show() : { earned: false };
      if (earned) {
        await grantRewardQuestions();
        trackEvent("Trainer Ad Reward");
        result = await askTrainer(text, user);
      } else {
        result = {
          text: "Couldn't load an ad just now — please try again in a moment, or come back tomorrow for free questions. 💪",
        };
      }
    }

    // Pro-only answer (diet) or free chat finished → a Pro card, not an error.
    if (result?.status === "pro_required" || result?.status === "limit_pro") {
      const diet = result.status === "pro_required";
      trackEvent("Chat Pro Gate", { reason: diet ? "diet" : "limit" });
      setThinking(false);
      setMessages((prev) => [
        {
          id: newId("pro"),
          role: "trainer",
          kind: "pro",
          reason: diet ? "diet" : "limit",
          title: diet ? "Personal diet guidance" : `${PRO_CHATS_PER_DAY} chats a day`,
          text: diet
            ? "Meal ideas and portions sized for your goal. Just tell me what you eat: veg, egg or non-veg. That's part of Pro."
            : `You've used today's free chats. Pro gives you up to ${PRO_CHATS_PER_DAY} chats a day with Jack, plus diet guidance and no ads.`,
          time: timeNow(),
        },
        ...prev,
      ]);
      return;
    }

    const reply =
      result?.text || "Hmm, something went wrong. Please try again.";

    // Question + answer, to debug Jack's replies (capped for Mixpanel limits).
    // The privacy policy says this text is sent: keep the two in step.
    trackEvent("Trainer Reply", {
      question: text.slice(0, 300),
      response: String(reply).slice(0, 500),
      source: result?.source || "unknown", // "ai" | "rule" | "error" | ...
    });

    // If the question was about a goal, body part or injury, follow the answer
    // with real workouts from the app (not after an error message).
    const rec = recs && result?.source !== "error" ? recs : null;
    if (rec) {
      trackEvent("Chat Recommendations Shown", {
        question: text.slice(0, 200),
        items: rec.items.map((i) => i.ref).join(","),
        source: "after_ai",
      });
    }

    const thinkMs = 500 + Math.random() * 500;
    setTimeout(() => {
      setThinking(false);
      streamReply(
        reply,
        rec ? () => addRecCard(rec, text) : undefined,
      );
    }, thinkMs);
  };

  // ─── Analyze my workouts (gated behind 4 rewarded ads) ────────────────────
  const askConfirm = (title, message, okText) =>
    new Promise((resolve) => {
      Alert.alert(
        title,
        message,
        [
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
          { text: okText, onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });

  // Rewarded ads need time to reload between plays — wait until one is ready.
  // Kick a SINGLE load, then just poll; re-calling load() in a tight loop trips
  // AdMob's "too many recently failed requests" rate limit on a no-fill.
  const waitForAd = async (mgr, timeoutMs = 12000) => {
    if (mgr.isLoaded()) return true;
    mgr.load(); // the manager guards against duplicate concurrent loads
    const start = Date.now();
    while (!mgr.isLoaded() && Date.now() - start < timeoutMs) {
      await new Promise((r) => setTimeout(r, 800));
    }
    return mgr.isLoaded();
  };

  const buildSummary = (all, stats) => {
    const byBodyPart = {};
    const byLevel = {};
    const byExercise = {};
    all.forEach((w) => {
      const bp = w.bodyPart || "Other";
      const lv = w.level || "Unknown";
      byBodyPart[bp] = (byBodyPart[bp] || 0) + 1;
      byLevel[lv] = (byLevel[lv] || 0) + 1;
      if (w.name) byExercise[w.name] = (byExercise[w.name] || 0) + 1;
    });
    const dates = all
      .map((w) => new Date(w.dateTime))
      .filter((d) => !isNaN(d))
      .sort((a, b) => a - b);
    const topExercises = Object.entries(byExercise)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([n, c]) => `${n} (${c})`);

    return {
      totalWorkouts: stats?.totalWorkouts ?? all.length,
      totalCalories: stats?.totalCalories ?? 0,
      activeDays: stats?.activeDays ?? 0,
      exercisesLogged: all.length,
      byBodyPart,
      byLevel,
      topExercises,
      firstWorkout: dates[0]?.toISOString().slice(0, 10),
      lastWorkout: dates[dates.length - 1]?.toISOString().slice(0, 10),
    };
  };

  const runAnalysis = async () => {
    if (busy || analyzing) return;

    // Don't make the user watch ads if there's nothing to analyze.
    let all = [];
    try {
      await initDB();
      all = await getAllWorkouts();
    } catch (e) {
      Logger.log("[Analysis] load failed:", String(e));
    }
    if (!all || all.length === 0) {
      Alert.alert(
        "No workouts yet",
        "Complete at least one workout and I'll analyze your progress!",
      );
      return;
    }

    // Pro is ad-free: straight to the report.
    const pro = isProActive();
    const start = pro || await askConfirm(
      "Unlock your AI progress report 🔓",
      `Watch ${ANALYSIS_AD_COUNT === 1 ? "one short ad" : `${ANALYSIS_AD_COUNT} short ads`} and Jack reviews every workout you've done — your strengths, the muscles you're skipping, and what to train next. Ready?`,
      "Unlock",
    );
    if (!start) return;

    setAnalyzing(true);
    const mgr = RewardedAdManager.getInstance();

    for (let i = 1; !pro && i <= ANALYSIS_AD_COUNT; i++) {
      const ready = await waitForAd(mgr);
      if (!ready) {
        setAnalyzing(false);
        Alert.alert(
          "Ads not ready",
          "Couldn't load the ads right now. Check your connection and try again.",
        );
        return;
      }
      const { earned } = await mgr.show();
      if (!earned) {
        setAnalyzing(false);
        Alert.alert(
          "Analysis cancelled",
          `You watched ${i - 1} of ${ANALYSIS_AD_COUNT} ads. Watch all ${ANALYSIS_AD_COUNT} to unlock your full analysis.`,
        );
        return;
      }
    }

    // All ads watched → gather stats and ask Jack to analyze.
    const analyzeMsg = {
      id: newId("u"),
      role: "user",
      text: "🔓 Show my AI progress report",
      time: timeNow(),
    };
    setMessages((prev) => [
      analyzeMsg,
      ...prev,
    ]);
    setThinking(true);

    let summary;
    try {
      const stats = await getProfileStats();
      summary = buildSummary(all, stats);
    } catch (e) {
      summary = buildSummary(all, null);
    }

    const result = await analyzeWorkoutsAI(summary, user);
    trackEvent("Workout Analysis", {
      totalWorkouts: summary.totalWorkouts,
      source: result.source,
    });

    setTimeout(() => {
      setThinking(false);
      setAnalyzing(false);
      setAnalysisDone(true); // hide the analyze button now that it's been used
      streamReply(result.text);
    }, 600);
  };

  // ─── Plan today's workout (FREE — no ad, no quota) ────────────────────────
  const runPlanToday = async (userText) => {
    if (busy) return;

    let all = [];
    try {
      await initDB();
      all = await getAllWorkouts();
    } catch (e) {
      Logger.log("[Plan] load failed:", String(e));
    }

    const planMsg = {
      id: newId("u"),
      role: "user",
      text: userText || "📋 Plan today's workout",
      time: timeNow(),
    };
    setMessages((prev) => [planMsg, ...prev]);
    setThinking(true);

    const group = suggestTodayGroup(all);
    const msg = buildPlanMessage(all, group);

    setTimeout(() => {
      setThinking(false);
      // Once the plan finishes streaming, drop the body-part picker INTO the
      // conversation so it reads in order instead of floating above the chat.
      streamReply(msg, () => {
        setMessages((prev) => [
          {
            id: newId("picker"),
            role: "trainer",
            kind: "picker",
            group,
            time: timeNow(),
          },
          ...prev,
        ]);
      });
    }, 700);
  };

  // Tapping a body-part chip starts the WorkoutScreen flow (level → workout).
  const onPickBodyPart = (bp) => {
    setSelectedBodyPart(bp);
    setLevelModalVisible(true);
  };

  const addRecCard = (rec, question) =>
    setMessages((prev) => [
      { id: newId("rec"), role: "trainer", kind: "rec", rec, question, time: timeNow() },
      ...prev,
    ]);

  // Opens a recommended workout: sessions and single-level plans go straight
  // to the workout (Pro ones unlock at Start); multi-level plans ask the level.
  const openRec = (it, question, position) => {
    trackEvent("Chat Recommendation Opened", {
      item: it.ref,
      kind: it.kind,
      pro: it.pro,
      position,
    });
    if (it.kind === "program") {
      router.push({ pathname: "/discover/program", params: { key: it.plan.key } });
      return;
    }
    if (it.kind !== "session" && it.levels > 1) {
      onPickBodyPart({ id: it.plan.workoutId ?? it.plan.id, bodyPart: it.plan.bodyPart });
      return;
    }
    router.push({
      pathname: "/workouts/workoutlisting",
      params: {
        selectedBodyPart: JSON.stringify({
          id: it.plan.workoutId ?? it.plan.id,
          name: it.plan.bodyPart,
          level: it.plan.level,
        }),
      },
    });
  };

  return (
    <SafeAreaView
      style={styles.screen}
      edges={["top", "left", "right", "bottom"]}
    >
      {/* ─── Header ─── */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={ms(22)} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.trainerAvatar}>
          <Image
            source={TRAINER_AVATAR}
            style={styles.trainerAvatarImg}
            contentFit="cover"
          />
          <View style={styles.onlineDot} />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{TRAINER_NAME}</Text>
          <Text style={styles.headerSubtitle}>
            Personal Trainer • {busy ? "typing…" : "Online"}
          </Text>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons
            name="barbell-outline"
            size={ms(18)}
            color={colors.primary}
          />
        </View>
      </View>

      {/* ─── Top action: Analyze (hides once used) ─── */}
      {hasWorkouts && !analysisDone && (
        <View style={styles.topActions}>
          {/* Curiosity first ("your report is ready"), the ad cost second. */}
          <TouchableOpacity
            style={[styles.analyzeBar, busy && styles.analyzeBarDisabled]}
            onPress={runAnalysis}
            activeOpacity={0.9}
            disabled={busy}
          >
            <View style={styles.analyzeIcon}>
              <Ionicons name="sparkles" size={ms(16)} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.analyzeText} numberOfLines={1}>
                {analyzing
                  ? "Unlocking your report…"
                  : "Your AI progress report is ready"}
              </Text>
              <Text style={styles.analyzeSub} numberOfLines={1}>
                Strengths, weak spots & what to train next
              </Text>
            </View>
            <View style={styles.analyzeBadge}>
              <Ionicons name={isProActive() ? "diamond" : "lock-open"} size={ms(10)} color="#FFFFFF" />
              <Text style={styles.analyzeBadgeText}>
                {isProActive() ? "View" : `${ANALYSIS_AD_COUNT} ad${ANALYSIS_AD_COUNT > 1 ? "s" : ""}`}
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      )}

      {/* Edge-to-edge Android doesn't auto-resize for the keyboard, so use
          "padding" on both platforms to keep the input bar above it. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {/* ─── Messages ─── */}
        <FlatList
          inverted
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) =>
            item.kind === "pro" ? (
              // Pro upsell card (diet guidance / free chat used up).
              <View style={[styles.bubbleRow, styles.bubbleRowTrainer]}>
                <Image source={TRAINER_AVATAR} style={styles.trainerAvatarSmall} contentFit="cover" />
                <View style={[styles.bubble, styles.bubbleTrainer, styles.recBubble]}>
                  <View style={styles.recHead}>
                    <View style={styles.recIcon}>
                      <Ionicons name="diamond" size={ms(16)} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.recEyebrow}>PUSH DAILY PRO</Text>
                      <Text style={styles.recTitle}>{item.title}</Text>
                    </View>
                  </View>
                  <Text style={styles.recWhy}>{item.text}</Text>
                  <TouchableOpacity
                    style={styles.recBtn}
                    activeOpacity={0.9}
                    onPress={() => {
                      trackEvent("Chat Pro Tapped", { reason: item.reason });
                      openPro(router, `chat_${item.reason}`);
                    }}
                  >
                    <Ionicons name="diamond" size={ms(15)} color="#FFFFFF" />
                    <Text style={styles.recBtnText}>{PRO_SALES_OPEN ? item.cta || "Unlock with Pro" : "Pre-register for Pro"}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : item.kind === "rec" ? (
              // Up to 3 workouts from the app for what the user asked.
              <View style={[styles.bubbleRow, styles.bubbleRowTrainer]}>
                <Image source={TRAINER_AVATAR} style={styles.trainerAvatarSmall} contentFit="cover" />
                <View style={[styles.bubble, styles.bubbleTrainer, styles.recBubble]}>
                  <Text style={styles.recEyebrow}>{item.rec.injury ? "GENTLE WORKOUTS FOR YOU" : "RECOMMENDED FOR YOU"}</Text>
                  {(item.rec.items || []).map((it, i) => (
                    <TouchableOpacity
                      key={it.ref}
                      style={[styles.recRow, i > 0 && styles.recRowNext]}
                      activeOpacity={0.85}
                      onPress={() => openRec(it, item.question, i + 1)}
                      accessibilityRole="button"
                      accessibilityLabel={`${it.title}. ${it.sub}`}
                    >
                      <View style={[styles.recThumb, it.portrait && styles.recThumbTall]}>
                        <Image
                          source={it.img}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          contentPosition={it.portrait ? "top" : "center"}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.recRowTitle} numberOfLines={1}>
                          {it.title}
                        </Text>
                        <View style={styles.recMetaRow}>
                          {it.kind === "recovery" ? (
                            <Ionicons name="medkit" size={ms(11)} color="#059669" />
                          ) : null}
                          <Text style={styles.recRowSub} numberOfLines={1}>
                            {it.sub}
                          </Text>
                        </View>
                      </View>
                      <Ionicons name="chevron-forward" size={ms(16)} color={colors.textLight} />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : item.kind === "picker" ? (
              <View style={[styles.bubbleRow, styles.bubbleRowTrainer]}>
                <Image
                  source={TRAINER_AVATAR}
                  style={styles.trainerAvatarSmall}
                  contentFit="cover"
                />
                <View
                  style={[
                    styles.bubble,
                    styles.bubbleTrainer,
                    styles.pickerBubble,
                  ]}
                >
                  <Text style={styles.pickerTitle}>
                    Pick a body part to start{" "}
                    <Text style={styles.pickerHint}>
                      (⭐ = today&apos;s pick)
                    </Text>
                  </Text>

                  <View style={styles.pickerChips}>
                    {bodyParts.map((bp) => {
                      const inGroup = (
                        PPL_GROUPS[item.group] || []
                      ).includes(bp.bodyPart);
                      return (
                        <TouchableOpacity
                          key={bp.id}
                          style={[
                            styles.pickerChip,
                            inGroup && styles.pickerChipSuggested,
                          ]}
                          onPress={() => onPickBodyPart(bp)}
                          activeOpacity={0.85}
                        >
                          <Text
                            style={[
                              styles.pickerChipText,
                              inGroup && styles.pickerChipTextSuggested,
                            ]}
                          >
                            {bp.bodyPart}
                            {inGroup ? " ⭐" : ""}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </View>
            ) : (
              // Only the streaming bubble gets the live text; every other
              // bubble keeps identical props so memo skips re-rendering it.
              <Bubble
                message={item}
                streamingText={item.streaming ? streamingText : null}
              />
            )
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          // Inverted list: header renders at the BOTTOM, right above the input.
          ListHeaderComponent={
            thinking ? (
              <View style={[styles.bubbleRow, styles.bubbleRowTrainer]}>
                <Image
                  source={TRAINER_AVATAR}
                  style={styles.trainerAvatarSmall}
                  contentFit="cover"
                />
                <View style={[styles.bubble, styles.bubbleTrainer]}>
                  <TypingDots />
                </View>
              </View>
            ) : null
          }
        />

        {/* ─── Live suggestions while typing ─── */}
        {typeSuggestions.length > 0 && (
          <View style={styles.suggestBox}>
            {typeSuggestions.map((s) => (
              <TouchableOpacity
                key={s}
                style={styles.suggestRow}
                activeOpacity={0.7}
                onPress={() => sendMessage(s)}
                disabled={busy}
              >
                <Ionicons
                  name="search"
                  size={ms(13)}
                  color={colors.textLight}
                />
                <Text style={styles.suggestText} numberOfLines={1}>
                  {s}
                </Text>
                <Ionicons
                  name="arrow-up-circle"
                  size={ms(15)}
                  color={colors.primary}
                />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* ─── Quick questions (also shown on a revisit with history) ─── */}
        {showChipStrip && (
          <View style={styles.chipsArea}>
          <ScrollView
            ref={chipsRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            // Without flexGrow:0 the ScrollView stretches to fill the column
            // and squashes the chips, which clipped the text.
            style={styles.chipsScroll}
            contentContainerStyle={styles.chipsWrap}
            keyboardShouldPersistTaps="handled"
            onLayout={(e) => {
              chipsMetrics.current.width = e.nativeEvent.layout.width;
              updateChipsEdge();
              maybeNudgeChips();
            }}
            onContentSizeChange={(w) => {
              chipsMetrics.current.content = w;
              updateChipsEdge();
              maybeNudgeChips();
            }}
            onScroll={(e) => {
              chipsMetrics.current.x = e.nativeEvent.contentOffset.x;
              updateChipsEdge();
            }}
            scrollEventThrottle={32}
          >
            {/* Two compact rows instead of one tall row: about twice as many
                questions visible before any scrolling. */}
            {CHIP_COLUMNS.map((col, ci) => (
              <View key={ci} style={styles.chipCol}>
                {col.map((q) =>
                  q === PLAN_CHIP ? (
                    // Analyses this week's data, then body part → level → start.
                    <TouchableOpacity
                      key={q}
                      style={[styles.chip, styles.chipPlan]}
                      onPress={() => runPlanToday()}
                      activeOpacity={0.85}
                      disabled={busy}
                    >
                      <Ionicons name="sparkles" size={ms(11)} color="#FFFFFF" />
                      <Text style={[styles.chipText, styles.chipPlanText]}>
                        Plan today&apos;s workout
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      key={q}
                      style={styles.chip}
                      onPress={() => sendMessage(q)}
                      activeOpacity={0.85}
                      disabled={busy}
                    >
                      <Text style={styles.chipText} numberOfLines={1}>
                        {q}
                      </Text>
                    </TouchableOpacity>
                  ),
                )}
              </View>
            ))}
          </ScrollView>

          {/* Left fade: only once the strip has been scrolled. */}
          {!chipsEdge.atStart ? (
            <LinearGradient
              pointerEvents="none"
              colors={[CHIP_FADE_BG, CHIP_FADE_CLEAR]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[styles.chipsFade, styles.chipsFadeLeft]}
            />
          ) : null}

          {/* Right fade + chevron while more chips are off-screen. */}
          {!chipsEdge.atEnd ? (
            <View pointerEvents="box-none" style={[styles.chipsFade, styles.chipsFadeRight]}>
              <LinearGradient
                pointerEvents="none"
                colors={[CHIP_FADE_CLEAR, CHIP_FADE_BG]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0.55, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
              <TouchableOpacity
                style={styles.chipsMoreBtn}
                onPress={scrollChipsForward}
                activeOpacity={0.8}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="More suggested questions"
              >
                <Ionicons name="chevron-forward" size={ms(16)} color={colors.primary} />
              </TouchableOpacity>
            </View>
          ) : null}
          </View>
        )}

        {/* ─── Input bar ─── */}
        <View style={styles.inputBar}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Ask Jack about workouts or diet…"
            placeholderTextColor={colors.textLight}
            multiline
            maxLength={500}
            onSubmitEditing={() => sendMessage()}
          />
          <TouchableOpacity
            style={[
              styles.sendBtn,
              (!input.trim() || busy) && styles.sendBtnDisabled,
            ]}
            onPress={() => sendMessage()}
            disabled={!input.trim() || busy}
            activeOpacity={0.85}
          >
            <Ionicons name="send" size={ms(18)} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Banner pinned at the very bottom — outside the KeyboardAvoidingView
          so it doesn't ride up while typing (keyboard simply covers it). */}
      {/* <View style={styles.bannerContainer}>
        <BannerAd
          unitId={AD_UNIT_IDS.banner}
          size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
          requestOptions={{ requestNonPersonalizedAdsOnly: false }}
        />
      </View> */}

      {/* Level picker → navigates into the workout, same as the Workout tab. */}
      {levelModalVisible && selectedBodyPart ? (
        <WorkoutLevelModal
          visible={levelModalVisible}
          selectedBodyPart={selectedBodyPart}
          setOpenModal={setLevelModalVisible}
          t={t}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },

  // ── Header ──
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(10),
    paddingHorizontal: ms(14),
    paddingVertical: ms(10),
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  backBtn: {
    width: ms(40),
    height: ms(40),
    borderRadius: ms(20),
    backgroundColor: colors.screen,
    alignItems: "center",
    justifyContent: "center",
  },
  trainerAvatar: {
    width: ms(44),
    height: ms(44),
    borderRadius: ms(22),
    backgroundColor: colors.primary + "16",
    alignItems: "center",
    justifyContent: "center",
  },
  trainerAvatarImg: {
    width: ms(44),
    height: ms(44),
    borderRadius: ms(22),
  },
  onlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: ms(12),
    height: ms(12),
    borderRadius: ms(6),
    backgroundColor: "#22C55E",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  headerTitle: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(16),
    color: colors.text,
  },
  headerSubtitle: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(11),
    color: "#22C55E",
    marginTop: ms(1),
  },
  headerIcon: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: colors.primary + "12",
    alignItems: "center",
    justifyContent: "center",
  },

  // ── Messages ──
  listContent: {
    paddingHorizontal: ms(14),
    paddingVertical: ms(14),
    gap: ms(10),
  },
  bubbleRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: ms(8),
  },
  bubbleRowUser: { justifyContent: "flex-end" },
  bubbleRowTrainer: { justifyContent: "flex-start" },
  trainerAvatarSmall: {
    width: ms(28),
    height: ms(28),
    borderRadius: ms(14),
    backgroundColor: colors.primary + "16",
    alignItems: "center",
    justifyContent: "center",
  },
  trainerAvatarSmallText: { fontSize: ms(14) },
  bubble: {
    maxWidth: "78%",
    borderRadius: ms(18),
    paddingHorizontal: ms(14),
  },
  bubbleUser: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: ms(6),
  },
  bubbleTrainer: {
    backgroundColor: colors.card,
    borderBottomLeftRadius: ms(6),
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  bubbleTextUser: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(13.5),
    color: "#FFFFFF",
  },
  bubbleTextTrainer: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(13.5),
    color: colors.text,
  },
  timeUser: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(9.5),
    color: "rgba(255,255,255,0.75)",
    alignSelf: "flex-end",
    marginTop: ms(4),
    marginBottom: ms(4),
  },
  caret: { color: colors.primary },
  timeTrainer: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(9.5),
    color: colors.textLight,
    alignSelf: "flex-end",
    marginTop: ms(4),
    marginBottom: ms(10),
  },

  // ── Typing dots ──
  typingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(5),
    paddingVertical: ms(4),
    paddingHorizontal: ms(2),
  },
  typingDot: {
    width: ms(8),
    height: ms(8),
    borderRadius: ms(4),
    backgroundColor: colors.primary,
  },

  // ── Quick question chips ──
  // Horizontally scrolling row of suggestion chips
  chipsArea: { position: "relative" },
  chipsFade: {
    position: "absolute",
    top: 0,
    bottom: ms(8), // stops at the strip's bottom padding
  },
  chipsFadeLeft: { left: 0, width: ms(22) },
  chipsFadeRight: {
    right: 0,
    width: ms(64),
    alignItems: "flex-end",
    justifyContent: "center",
    paddingRight: ms(8),
  },
  chipsMoreBtn: {
    width: ms(30),
    height: ms(30),
    borderRadius: ms(15),
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.primary + "4D",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  chipsScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  chipsWrap: {
    flexDirection: "row",
    gap: ms(6),
    paddingHorizontal: ms(12),
    paddingTop: ms(2),
    paddingBottom: ms(8),
  },
  chipCol: {
    gap: ms(6),
    alignItems: "flex-start",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.card,
    borderRadius: ms(999),
    paddingHorizontal: ms(11),
    paddingVertical: ms(4),
    borderWidth: 1,
    borderColor: colors.primary + "4D",
  },
  chipText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(11),
    // Explicit lineHeight + vertical padding — without them the custom font's
    // descenders (y, g, p) get clipped inside the pill on Android.
    lineHeight: ms(16),
    paddingVertical: ms(1),
    color: colors.primary,
  },
  chipPlan: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(5),
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  // Live suggestion list shown above the input while typing
  suggestBox: {
    marginHorizontal: ms(14),
    marginBottom: ms(8),
    backgroundColor: colors.card,
    borderRadius: ms(14),
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  suggestRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(9),
    paddingHorizontal: ms(12),
    paddingVertical: ms(8),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  suggestText: {
    flex: 1,
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(12.5),
    color: colors.text,
  },
  chipPlanText: {
    color: "#FFFFFF",
    fontFamily: "OpenSans_700Bold",
  },

  // ── Analyze my workouts bar ──
  analyzeBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(10),
    marginHorizontal: ms(14),
    marginBottom: ms(8),
    paddingHorizontal: ms(12),
    paddingVertical: ms(9),
    borderRadius: ms(16),
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary + "40",
  },
  analyzeBarDisabled: {
    opacity: 0.55,
  },
  analyzeIcon: {
    width: ms(34),
    height: ms(34),
    borderRadius: ms(11),
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  analyzeText: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(13.5),
    color: colors.text,
  },
  analyzeSub: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(11),
    color: colors.textLight,
    marginTop: 1,
  },
  analyzeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(3),
    backgroundColor: colors.primary,
    borderRadius: ms(999),
    paddingHorizontal: ms(8),
    paddingVertical: ms(4),
  },
  analyzeBadgeText: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(10),
    color: "#FFFFFF",
  },

  // ── Top action bar (Plan / Analyze / picker) ──
  topActions: {
    paddingTop: ms(10),
    backgroundColor: colors.screen,
  },

  // ── Plan today's workout (FREE) ──
  // ── Body-part picker ──
  // ── Recommended workout card (rendered as a trainer bubble) ──
  recBubble: {
    maxWidth: "88%",
    width: "88%",
    paddingHorizontal: ms(12),
    paddingVertical: ms(12),
  },
  recRow: { flexDirection: "row", alignItems: "center", gap: ms(10), marginTop: ms(10) },
  recRowNext: { paddingTop: ms(10), borderTopWidth: 1, borderTopColor: colors.hairline },
  recThumb: {
    width: ms(64),
    height: ms(40),
    borderRadius: ms(9),
    overflow: "hidden",
    backgroundColor: colors.screen,
  },
  recThumbTall: { width: ms(40), height: ms(50) },
  recRowTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.text },
  recMetaRow: { flexDirection: "row", alignItems: "center", gap: ms(4), marginTop: ms(1) },
  recRowSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textLight },
  recPro: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.primary,
  },
  recProText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(9), color: "#FFFFFF" },
  recHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(10),
  },
  recIcon: {
    width: ms(34),
    height: ms(34),
    borderRadius: ms(11),
    backgroundColor: colors.primary + "14",
    alignItems: "center",
    justifyContent: "center",
  },
  recEyebrow: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(8.5),
    letterSpacing: 1,
    color: colors.textLight,
  },
  recTitle: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(14),
    color: colors.text,
    marginTop: ms(1),
  },
  recWhy: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(12),
    color: colors.textLight,
    lineHeight: ms(18),
    marginTop: ms(8),
  },
  recBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: ms(7),
    marginTop: ms(12),
    height: ms(42),
    borderRadius: ms(13),
    backgroundColor: colors.primary,
  },
  recBtnText: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(13),
    color: "#FFFFFF",
  },

  // The picker renders as a trainer bubble inside the conversation, so it
  // needs a little more width than a normal text bubble.
  pickerBubble: {
    maxWidth: "88%",
    paddingHorizontal: ms(12),
    paddingVertical: ms(12),
  },
  pickerTitle: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(12.5),
    color: colors.text,
    marginBottom: ms(10),
  },
  pickerHint: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(11),
    color: colors.textLight,
  },
  pickerChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: ms(8),
  },
  pickerChip: {
    paddingHorizontal: ms(13),
    paddingVertical: ms(8),
    borderRadius: ms(999),
    backgroundColor: colors.screen,
    borderWidth: 1.5,
    borderColor: colors.hairline,
  },
  pickerChipSuggested: {
    backgroundColor: colors.primary + "16",
    borderColor: colors.primary,
  },
  pickerChipText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(12),
    color: colors.text,
  },
  pickerChipTextSuggested: {
    color: colors.primary,
  },

  // ── Input bar ──
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: ms(10),
    paddingHorizontal: ms(14),
    paddingVertical: ms(10),
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  input: {
    flex: 1,
    minHeight: ms(46),
    maxHeight: ms(110),
    borderRadius: ms(23),
    backgroundColor: colors.screen,
    paddingHorizontal: ms(16),
    paddingTop: ms(12),
    paddingBottom: ms(12),
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(13.5),
    color: colors.text,
  },
  sendBtn: {
    width: ms(46),
    height: ms(46),
    borderRadius: ms(23),
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  sendBtnDisabled: {
    backgroundColor: "#CBD5E1",
    shadowOpacity: 0,
    elevation: 0,
  },

  bannerContainer: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    minHeight: ms(52),
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
});

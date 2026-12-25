import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { selectionHaptic, successHaptic, tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { shareImage } from "../../constants/shareImage";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const fmt = (n) => Math.round(n).toLocaleString();
const SLIDE_MS = 6000;
const HOLD_MS = 220; // longer than this is "hold to pause", not a tap
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Big phone font settings must not push the numbers off the screen.
const T = (props) => <Text maxFontSizeMultiplier={1.15} {...props} />;

// White text is readable on every one of these.
const BG = {
  intro: ["#2A1710", "#121318"],
  workouts: ["#E8551F", "#A8330B"],
  food: ["#C81E4A", "#6D1036"],
  favourite: ["#4338CA", "#1E1B4B"],
  streak: ["#B45309", "#5B1D07"],
  month: ["#0F766E", "#07383A"],
  persona: ["#6D28D9", "#2A1065"],
  finish: ["#2A1710", "#121318"],
};

// Two sets of wording: while the year is running, and once it's over.
const wordsFor = (r) => {
  const n = r.workouts;
  const month = r.bestMonth === null ? "" : MONTHS[r.bestMonth];
  return r.over
    ? {
        intro: "that was your",
        introAlone: "That was your",
        introLine: "What a year.",
        workouts: "You showed up for",
        headline: n >= 100 ? "You were unstoppable." : n >= 30 ? "You built a habit." : n >= 5 ? "You kept coming back." : "You started. That was the hard part.",
        food: "You burned about",
        quiz: "What did you train most?",
        quizAnswer: "It was",
        streak: "That was your best streak.",
        month: `${month} was your month`,
        persona: `In ${r.year}, you were our`,
        next: `Make ${r.year + 1} yours`,
        share: `My ${r.year} in workouts 💪 How was yours?`,
      }
    : {
        intro: "here's your",
        introAlone: "Here's your",
        introLine: "so far",
        workouts: "You've shown up for",
        headline: n >= 100 ? "You're unstoppable." : n >= 30 ? "That's a habit now." : n >= 5 ? "You keep coming back." : "You've started. That's the hard part.",
        food: "You've burned about",
        quiz: "What do you train most?",
        quizAnswer: "It's",
        streak: "Your best streak so far.",
        month: `${month} is your top month`,
        persona: "You're an official",
        next: `Get ready for ${r.year + 1}`,
        share: `My ${r.year} in workouts so far 💪 How is yours going?`,
      };
};

/** Slides this user has data for. */
export const slidesFor = (r) =>
  [
    "intro",
    "workouts",
    r.foods.length && "food",
    r.favourite && "favourite",
    r.streak >= 3 && "streak",
    r.bestMonth !== null && "month",
    r.persona && "persona",
    "finish",
  ].filter(Boolean);

// ─── Small animated pieces ───────────────────────────────────────────────────

/** Counts up to `to`. The final number is right even if animations are off. */
function CountUp({ to, still, style, duration = 1100 }) {
  const [n, setN] = useState(still ? to : 0);
  useEffect(() => {
    if (still) {
      setN(to);
      return;
    }
    const start = Date.now();
    const id = setInterval(() => {
      const p = Math.min(1, (Date.now() - start) / duration);
      setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p >= 1) clearInterval(id);
    }, 32);
    return () => clearInterval(id);
  }, [to, still, duration]);
  return (
    <T style={style} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={fmt(to)}>
      {fmt(n)}
    </T>
  );
}

/** Fades and lifts its children in. */
function Rise({ delay = 0, still, style, children }) {
  const v = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) {
      v.setValue(1);
      return;
    }
    const a = Animated.timing(v, { toValue: 1, duration: 480, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v, delay, still]);
  return (
    <Animated.View
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

/** Pops in with a small bounce, then gently breathes. */
function Pop({ delay = 0, still, children }) {
  const v = useRef(new Animated.Value(still ? 1 : 0)).current;
  const b = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) {
      v.setValue(1);
      return;
    }
    const a = Animated.sequence([
      Animated.delay(delay),
      Animated.spring(v, { toValue: 1, friction: 4, tension: 70, useNativeDriver: true }),
    ]);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(b, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(b, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    a.start();
    loop.start();
    return () => {
      a.stop();
      loop.stop();
    };
  }, [v, b, delay, still]);
  return (
    <Animated.View style={{ transform: [{ scale: v }, { scale: b.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] }) }] }}>
      {children}
    </Animated.View>
  );
}

const DROPS = Array.from({ length: 14 }, (_, i) => ({
  x: ((i * 37) % 100) / 100,
  size: 20 + ((i * 11) % 18),
  delay: (i * 260) % 2600,
  time: 3000 + ((i * 410) % 1800),
  spin: i % 2 ? "200deg" : "-160deg",
}));

function Drop({ d, emoji, width, height }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.delay(d.delay),
        Animated.timing(v, { toValue: 1, duration: d.time, easing: Easing.linear, useNativeDriver: true }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [v, d]);
  return (
    <Animated.Text
      style={{
        position: "absolute",
        left: d.x * (width - 40),
        top: -50,
        fontSize: ms(d.size),
        opacity: 0.5,
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, height + 100] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", d.spin] }) },
        ],
      }}
    >
      {emoji}
    </Animated.Text>
  );
}

/** Emoji falling behind the text. Decoration only. */
function Rain({ emoji, still }) {
  const { width, height } = useWindowDimensions();
  if (still) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {DROPS.map((d, i) => (
        <Drop key={`${emoji}${i}`} d={d} emoji={emoji} width={width} height={height} />
      ))}
    </View>
  );
}

function MonthBar({ share, letter, best, index, still }) {
  const v = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) {
      v.setValue(1);
      return;
    }
    const a = Animated.spring(v, { toValue: 1, delay: 200 + index * 60, friction: 6, tension: 60, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v, index, still]);
  const h = Math.max(ms(6), share * ms(150));
  return (
    <View style={styles.barCol}>
      <Animated.View
        style={[
          styles.bar,
          { height: h, backgroundColor: best ? "#FFD23F" : "rgba(255,255,255,0.35)" },
          { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [h / 2, 0] }) }, { scaleY: v }] },
        ]}
      />
      <T style={[styles.barLetter, best && { color: "#FFD23F" }]}>{letter}</T>
    </View>
  );
}

// ─── The story ───────────────────────────────────────────────────────────────

/**
 * Full-screen, tap-through recap. Tap right = next, left = back, hold = pause.
 * `recap` comes from constants/recap.js.
 */
export default function RecapStory({ recap, name, onClose, onStart }) {
  const insets = useSafeAreaInsets();
  const slides = useMemo(() => slidesFor(recap), [recap]);
  const w = useMemo(() => wordsFor(recap), [recap]);
  const [i, setI] = useState(0);
  const [food, setFood] = useState(0);
  const [guess, setGuess] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [motion, setMotion] = useState(null); // null until the phone's settings are read
  const progress = useRef(new Animated.Value(0)).current;
  const at = useRef(0); // progress of this slide when paused
  const anim = useRef(null);
  const pressedAt = useRef(0);
  const pressedX = useRef(999);
  const opened = useRef(Date.now());
  const done = useRef(false);
  const cardRef = useRef(null);

  const slide = slides[i];
  const isLast = i === slides.length - 1;
  const still = motion?.reduce === true;
  // The quiz waits for an answer, the last slide for a choice.
  const waits = isLast || (slide === "favourite" && !guess);

  useEffect(() => {
    let alive = true;
    Promise.all([
      AccessibilityInfo.isReduceMotionEnabled().catch(() => false),
      AccessibilityInfo.isScreenReaderEnabled().catch(() => false),
    ]).then(([reduce, reader]) => alive && setMotion({ reduce: !!reduce, manual: !!reduce || !!reader }));
    return () => {
      alive = false;
    };
  }, []);

  const go = useCallback(
    (step) => {
      const next = i + step;
      if (next < 0 || next >= slides.length) return;
      selectionHaptic();
      setI(next);
    },
    [i, slides.length],
  );

  const pause = useCallback(() => {
    anim.current?.stop();
    anim.current = null;
    progress.stopAnimation((v) => {
      at.current = v;
    });
  }, [progress]);

  const play = useCallback(() => {
    if (!motion || motion.manual || waits) return;
    anim.current?.stop();
    const a = Animated.timing(progress, {
      toValue: 1,
      duration: Math.max(0, (1 - at.current) * SLIDE_MS),
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.current = a;
    a.start(({ finished }) => finished && setI((n) => Math.min(n + 1, slides.length - 1)));
  }, [motion, waits, progress, slides.length]);

  // New slide: start its bar from zero.
  useEffect(() => {
    at.current = 0;
    progress.setValue(0);
  }, [i, progress]);
  useEffect(() => {
    play();
    return pause;
  }, [i, play, pause]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => (s === "active" ? play() : pause()));
    return () => sub?.remove?.();
  }, [play, pause]);

  useEffect(() => {
    if (isLast && !done.current) {
      done.current = true;
      successHaptic();
    }
  }, [isLast]);

  const leave = (how, then) => {
    tapHaptic();
    trackEvent("Recap Closed", {
      how,
      slide,
      completed: done.current,
      seconds: Math.round((Date.now() - opened.current) / 1000),
    });
    then?.();
  };

  const nextFood = () => {
    selectionHaptic();
    const n = (food + 1) % recap.foods.length;
    setFood(n);
    trackEvent("Recap Food Switched", { option: recap.foods[n].id });
  };

  const answer = (option) => {
    if (guess) return;
    const correct = option === recap.favourite.name;
    (correct ? successHaptic : tapHaptic)();
    setGuess(option);
    trackEvent("Recap Quiz Answered", { correct });
  };

  const share = async () => {
    if (sharing) return;
    tapHaptic();
    setSharing(true);
    const ok = await shareImage(cardRef, {
      title: `My ${recap.year} on Push Daily`,
      message: w.share,
      campaign: "recap",
    });
    setSharing(false);
    if (ok) trackEvent("Recap Shared", { day: recap.activeDays });
  };

  const first = String(name || "").trim().split(/\s+/)[0];
  const f = recap.foods[food];

  const body = {
    intro: () => (
      <>
        <Rise still={still}>
          <T style={styles.kicker}>{first ? `${first}, ${w.intro}` : w.introAlone}</T>
        </Rise>
        <Pop still={still} delay={250}>
          <T style={styles.giant}>{recap.year}</T>
        </Pop>
        <Rise still={still} delay={700}>
          <T style={styles.line}>{w.introLine}</T>
        </Rise>
      </>
    ),
    workouts: () => (
      <>
        <Rise still={still}>
          <T style={styles.kicker}>{w.workouts}</T>
        </Rise>
        <CountUp to={recap.workouts} still={still} style={styles.giant} />
        <Rise still={still} delay={300}>
          <T style={styles.unit}>{recap.workouts === 1 ? "workout" : "workouts"}</T>
        </Rise>
        <Rise still={still} delay={1100}>
          <T style={styles.line}>{w.headline}</T>
        </Rise>
      </>
    ),
    food: () => (
      <>
        <Pop still={still} key={f.id}>
          <T style={styles.bigEmoji}>{f.emoji}</T>
        </Pop>
        <T style={styles.kicker}>{w.food}</T>
        <CountUp key={`n${f.id}`} to={f.count} still={still} style={styles.giant} />
        <T style={styles.unit}>{f.label}</T>
        <Rise still={still} delay={900}>
          <T style={styles.line}>{fmt(recap.calories)} kcal, gone.</T>
        </Rise>
      </>
    ),
    favourite: () => {
      const fav = recap.favourite.name;
      return (
        <>
          <Rise still={still}>
            <T style={styles.title}>{guess ? (guess === fav ? "You know yourself! 🎯" : "Surprise! 👀") : w.quiz}</T>
          </Rise>
          {guess ? <T style={styles.line}>{w.quizAnswer} {fav}.</T> : null}
        </>
      );
    },
    streak: () => (
      <>
        <Pop still={still}>
          <T style={styles.bigEmoji}>🔥</T>
        </Pop>
        <CountUp to={recap.streak} still={still} style={styles.giant} />
        <T style={styles.unit}>days in a row</T>
        <Rise still={still} delay={900}>
          <T style={styles.line}>{w.streak}</T>
        </Rise>
      </>
    ),
    month: () => (
      <>
        <Rise still={still}>
          <T style={styles.title}>{w.month}</T>
        </Rise>
        <View style={styles.bars} accessible accessibilityLabel={`${recap.months[recap.bestMonth]} workouts in ${MONTHS[recap.bestMonth]}`}>
          {recap.months.map((n, k) => (
            <MonthBar
              key={MONTHS[k]}
              index={k}
              still={still}
              letter={MONTHS[k][0]}
              best={k === recap.bestMonth}
              share={n / recap.months[recap.bestMonth]}
            />
          ))}
        </View>
        <Rise still={still} delay={1000}>
          <T style={styles.line}>{recap.months[recap.bestMonth]} workouts</T>
        </Rise>
      </>
    ),
    persona: () => (
      <>
        <Pop still={still}>
          <T style={styles.bigEmoji}>{recap.persona.emoji}</T>
        </Pop>
        <Rise still={still} delay={250}>
          <T style={styles.kicker}>{w.persona}</T>
        </Rise>
        <Rise still={still} delay={450}>
          <T style={styles.title}>{recap.persona.title}</T>
        </Rise>
        <Rise still={still} delay={900}>
          <T style={styles.line}>{recap.over ? recap.persona.line : recap.persona.now}</T>
        </Rise>
      </>
    ),
    finish: () => <RecapCard ref={cardRef} recap={recap} />,
  };

  const top = insets.top + ms(10);
  return (
    <View style={styles.root}>
      <LinearGradient key={slide} colors={BG[slide]} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 0.7, y: 1 }} />
      {slide === "food" ? <Rain emoji={f.emoji} still={still || !motion} /> : null}
      {slide === "finish" ? <Rain emoji="🎉" still={still || !motion} /> : null}

      {/* Tap zones sit under the buttons: left third = back, the rest = next. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPressIn={(e) => {
          pressedAt.current = Date.now();
          pressedX.current = e?.nativeEvent?.locationX ?? 999;
          pause();
        }}
        onPressOut={play}
        onPress={() => {
          // A screen reader's tap has no press-in and no position: it means "next".
          const byTouch = pressedAt.current > 0;
          const held = byTouch && Date.now() - pressedAt.current > HOLD_MS;
          pressedAt.current = 0;
          if (held) return;
          const x = byTouch ? pressedX.current : 999;
          if (x < ms(110)) go(-1);
          else if (slide !== "favourite" || guess) go(1);
        }}
        accessibilityRole="button"
        accessibilityLabel={isLast ? "Your recap" : "Next"}
      />

      {motion ? (
        <View key={slide} style={styles.center} pointerEvents="none" accessibilityLiveRegion="polite">
          {body[slide]()}
        </View>
      ) : null}

      <View style={[styles.actions, { bottom: insets.bottom + ms(28) }]} pointerEvents="box-none">
        {slide === "food" && recap.foods.length > 1 ? (
          <Pressable onPress={nextFood} style={({ pressed }) => [styles.pill, pressed && styles.pressed]} accessibilityRole="button">
            <Ionicons name="shuffle" size={ms(16)} color="#FFFFFF" />
            <T style={styles.pillText}>Try another food</T>
          </Pressable>
        ) : null}

        {slide === "favourite" && motion ? (
          <View style={{ gap: ms(10), alignSelf: "stretch" }}>
            {recap.favourite.options.map((o) => {
              const right = guess && o === recap.favourite.name;
              const wrong = guess === o && !right;
              return (
                <Pressable
                  key={o}
                  onPress={() => (guess ? go(1) : answer(o))}
                  style={({ pressed }) => [styles.option, right && styles.optionRight, wrong && styles.optionWrong, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <T style={[styles.optionText, right && { color: "#1E1B4B" }]}>{o}</T>
                  {right ? <Ionicons name="checkmark-circle" size={ms(20)} color="#1E1B4B" /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {slide === "finish" ? (
          <>
            <Pressable onPress={share} disabled={sharing} style={({ pressed }) => [styles.cta, pressed && styles.pressed]} accessibilityRole="button">
              {sharing ? (
                <ActivityIndicator color="#0F172A" />
              ) : (
                <>
                  <Ionicons name="share-social" size={ms(18)} color="#0F172A" />
                  <T style={styles.ctaText}>Share my {recap.year}</T>
                </>
              )}
            </Pressable>
            <Pressable onPress={() => leave("start", onStart)} style={({ pressed }) => [styles.pill, pressed && styles.pressed]} accessibilityRole="button">
              <T style={styles.pillText}>{w.next}</T>
              <Ionicons name="arrow-forward" size={ms(16)} color="#FFFFFF" />
            </Pressable>
          </>
        ) : null}
      </View>

      <View style={[styles.top, { top }]} pointerEvents="box-none">
        <View style={styles.segments} pointerEvents="none">
          {slides.map((s, k) => (
            <View key={s} style={styles.segment}>
              {k < i || (k === i && (isLast || motion?.manual)) ? (
                <View style={[styles.fill, { width: "100%" }]} />
              ) : k === i ? (
                <Animated.View style={[styles.fill, { width: progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }]} />
              ) : null}
            </View>
          ))}
        </View>
        <View style={styles.topRow} pointerEvents="box-none">
          <T style={styles.brand}>PUSH DAILY</T>
          <Pressable onPress={() => leave("x", onClose)} hitSlop={14} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={ms(26)} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** The picture people share. No name, body details or private workouts on it. */
function RecapCard({ ref, recap }) {
  const f = recap.foods[0];
  const cells = [
    { v: fmt(recap.workouts), l: recap.workouts === 1 ? "workout" : "workouts" },
    { v: fmt(recap.activeDays), l: recap.activeDays === 1 ? "active day" : "active days" },
    { v: fmt(recap.calories), l: "kcal burned" },
    recap.streak >= 2 ? { v: fmt(recap.streak), l: "day streak" } : { v: fmt(recap.exercises), l: "exercises" },
  ];
  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <LinearGradient colors={["#E8551F", "#A8330B"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cardIn}>
        <T style={styles.cardBrand}>PUSH DAILY</T>
        <T style={styles.cardYear}>My {recap.year}</T>
        <View style={styles.grid}>
          {cells.map((c) => (
            <View key={c.l} style={styles.cell}>
              <T style={styles.cellValue} numberOfLines={1} adjustsFontSizeToFit>
                {c.v}
              </T>
              <T style={styles.cellLabel}>{c.l}</T>
            </View>
          ))}
        </View>
        {f ? (
          <T style={styles.cardLine}>
            {f.emoji} About {fmt(f.count)} {f.label}
          </T>
        ) : null}
        {recap.persona ? (
          <T style={styles.cardLine}>
            {recap.persona.emoji} {recap.persona.title}
          </T>
        ) : null}
      </LinearGradient>
    </View>
  );
}

const XB = "OpenSans_800ExtraBold";
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#121318", overflow: "hidden" },
  center: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingHorizontal: ms(26), paddingBottom: ms(90) },
  kicker: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(19), color: "#FFFFFF", textAlign: "center" },
  giant: { fontFamily: XB, fontSize: ms(104), lineHeight: ms(126), color: "#FFFFFF", textAlign: "center" },
  unit: { fontFamily: XB, fontSize: ms(26), color: "#FFD23F", textAlign: "center" },
  title: { fontFamily: XB, fontSize: ms(33), lineHeight: ms(42), color: "#FFFFFF", textAlign: "center" },
  line: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(17), color: "#FFFFFF", textAlign: "center", marginTop: ms(14) },
  bigEmoji: { fontSize: ms(84), lineHeight: ms(104), textAlign: "center" },

  bars: { flexDirection: "row", alignItems: "flex-end", alignSelf: "stretch", marginTop: ms(34), height: ms(180) },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
  bar: { width: "62%", borderRadius: ms(6) },
  barLetter: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: "#FFFFFF", marginTop: ms(6) },

  top: { position: "absolute", left: ms(14), right: ms(14) },
  segments: { flexDirection: "row", gap: ms(4) },
  segment: { flex: 1, height: ms(3), borderRadius: 2, backgroundColor: "rgba(255,255,255,0.3)", overflow: "hidden" },
  fill: { height: "100%", backgroundColor: "#FFFFFF" },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: ms(12) },
  brand: { fontFamily: XB, fontSize: ms(12), letterSpacing: 2, color: "#FFFFFF" },

  actions: { position: "absolute", left: ms(24), right: ms(24), alignItems: "center", gap: ms(12) },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(8),
    minHeight: ms(48),
    paddingHorizontal: ms(22),
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.28)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
  },
  pillText: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: "#FFFFFF" },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  option: {
    minHeight: ms(54),
    borderRadius: ms(16),
    paddingHorizontal: ms(18),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  optionRight: { backgroundColor: "#FFD23F", borderColor: "#FFD23F" },
  optionWrong: { opacity: 0.55 },
  optionText: { fontFamily: "OpenSans_700Bold", fontSize: ms(16), color: "#FFFFFF" },
  cta: {
    alignSelf: "stretch",
    minHeight: ms(54),
    borderRadius: 999,
    backgroundColor: "#FFD23F",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: ms(8),
  },
  ctaText: { fontFamily: XB, fontSize: ms(16), color: "#0F172A" },

  card: { width: ms(290), borderRadius: ms(26), overflow: "hidden" },
  cardIn: { padding: ms(22), alignItems: "center" },
  cardBrand: { fontFamily: XB, fontSize: ms(11), letterSpacing: 2, color: "#FFFFFF" },
  cardYear: { fontFamily: XB, fontSize: ms(38), lineHeight: ms(50), color: "#FFFFFF", marginBottom: ms(12) },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: ms(10), marginBottom: ms(10), alignSelf: "stretch" },
  cell: { width: "48%", borderRadius: ms(16), backgroundColor: "rgba(0,0,0,0.2)", paddingVertical: ms(12), paddingHorizontal: ms(6), alignItems: "center" },
  cellValue: { fontFamily: XB, fontSize: ms(24), color: "#FFFFFF" },
  cellLabel: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11), color: "#FFFFFF" },
  cardLine: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: "#FFFFFF", marginTop: ms(6), textAlign: "center" },
});

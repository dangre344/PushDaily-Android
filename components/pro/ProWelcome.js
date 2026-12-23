import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import LottieView from "lottie-react-native";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../../constants/colors";
import { successHaptic, tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { onProWelcome } from "../../constants/pro";
import { PRO_CHATS_PER_DAY } from "../../constants/trainerAI";
import { scaling } from "../../constants/useScaling";
import { useUser } from "../../constants/UserContext";
import { EXPRESSION_IMAGES } from "../../constants/widgetPromo";

const ms = (n) => scaling().moderateScale(n);

// ─── "You're Pro now" ───────────────────────────────────────────────────────
// Shown once, right after a purchase in the app (or when a pending UPI
// payment goes through): confetti, Jack cheering, what Pro now includes and
// how long it runs. Mounted once in app/_layout.tsx, above every screen.

const PERKS = [
  ["ban", "No ads, anywhere in the app"],
  ["flame", "Fat Loss & Body Sculpt plans"],
  ["refresh", "New moves every 28 days"],
  ["chatbubbles", `${PRO_CHATS_PER_DAY} chats a day with Jack`],
  ["restaurant", "Meal guidance & snack ideas"],
];

const fmtDate = (ms_) => {
  try {
    return new Date(ms_).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
};

/** "Yearly Pro · renews 23 Dec 2027" and the like. */
export function planLine(s) {
  if (!s) return "";
  const id = String(s.product || "").toLowerCase();
  const name = /month/.test(id) ? "Monthly Pro" : /annual|year/.test(id) ? "Yearly Pro" : "Pro";
  if (!s.expires) return name;
  const date = fmtDate(s.expires);
  if (s.trial) return `${name} · free trial until ${date}`;
  return `${name} · ${s.willRenew === false ? "active until" : "renews"} ${date}`;
}

export default function ProWelcome() {
  const { user } = useUser() || {};
  const [info, setInfo] = useState(null);
  const pop = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;

  useEffect(
    () =>
      onProWelcome((s) => {
        successHaptic();
        setInfo(s);
        trackEvent("Pro Welcome Shown", {
          product: s?.product || null,
          restored: !!s?.restored,
          trial: !!s?.trial,
        });
      }),
    [],
  );

  useEffect(() => {
    if (!info) return;
    let loop = null;
    let alive = true;
    pop.setValue(0);
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!alive) return;
        if (reduce) {
          pop.setValue(1);
          return;
        }
        Animated.spring(pop, {
          toValue: 1,
          friction: 6,
          tension: 70,
          useNativeDriver: true,
        }).start();
        // Jack floats gently while the card is open.
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(float, {
              toValue: 1,
              duration: 1400,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(float, {
              toValue: 0,
              duration: 1400,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ]),
        );
        loop.start();
      });
    return () => {
      alive = false;
      loop?.stop();
    };
  }, [info, pop, float]);

  if (!info) return null;

  const female =
    String(user?.gender || "")
      .trim()
      .toLowerCase() === "female";
  const planKey = female ? "sculpt" : "fatloss";
  const close = (how) => {
    tapHaptic();
    trackEvent("Pro Welcome Closed", { how });
    setInfo(null);
  };
  const startPlan = () => {
    close("start_plan");
    setTimeout(
      () =>
        router.push({
          pathname: "/discover/program",
          params: { key: planKey },
        }),
      250,
    );
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => close("back")}>
      <View style={styles.backdrop}>
        <Animated.View
          style={[
            styles.card,
            {
              opacity: pop,
              transform: [
                {
                  scale: pop.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.85, 1],
                  }),
                },
              ],
            },
          ]}
        >
          <LinearGradient colors={["#FF8A4C", "#FF6B35", "#E8551F"]} style={styles.hero}>
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <LottieView source={require("../../assets/animations/fireworks.json")} autoPlay loop style={StyleSheet.absoluteFill} />
            </View>
            <Animated.View
              style={{
                transform: [
                  {
                    translateY: float.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, -ms(8)],
                    }),
                  },
                  {
                    rotate: float.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["-3deg", "3deg"],
                    }),
                  },
                ],
              }}
            >
              <Image source={EXPRESSION_IMAGES.cheer} style={styles.jack} contentFit="contain" accessibilityIgnoresInvertColors />
            </Animated.View>
            <View style={styles.proPill}>
              <Ionicons name="diamond" size={ms(12)} color="#FF6B35" />
              <Text style={styles.proPillText}>PRO</Text>
            </View>
          </LinearGradient>

          <View style={styles.body}>
            <Text style={styles.title}>{info.restored ? "Welcome back to Pro! 🎉" : "You're Pro now! 🎉"}</Text>
            <Text style={styles.plan}>{planLine(info)}</Text>
            <View style={styles.perks}>
              {PERKS.map(([icon, label]) => (
                <View key={label} style={styles.perk}>
                  <View style={styles.perkIcon}>
                    <Ionicons name={icon} size={ms(14)} color={colors.primary} />
                  </View>
                  <Text style={styles.perkText}>{label}</Text>
                </View>
              ))}
            </View>
            <Pressable onPress={startPlan} accessibilityRole="button" style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9 }]}>
              <Text style={styles.ctaText}>Start my 28-day plan</Text>
            </Pressable>
            <Pressable onPress={() => close("later")} accessibilityRole="button" style={styles.later}>
              <Text style={styles.laterText}>Maybe later</Text>
            </Pressable>
          </View>
        </Animated.View>

        {/* Confetti over everything; touches pass through to the card. */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <LottieView source={require("../../assets/animations/congrats.json")} autoPlay loop={false} style={StyleSheet.absoluteFill} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: ms(20),
  },
  card: {
    width: "100%",
    maxWidth: ms(380),
    borderRadius: ms(24),
    overflow: "hidden",
    backgroundColor: colors.card,
  },
  hero: {
    height: ms(170),
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: ms(10),
  },
  jack: { width: ms(120), height: ms(120) },
  proPill: {
    position: "absolute",
    top: ms(12),
    left: ms(12),
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  proPillText: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(11),
    color: "#FF6B35",
    letterSpacing: 1,
  },
  body: {
    paddingHorizontal: ms(20),
    paddingTop: ms(16),
    paddingBottom: ms(12),
  },
  title: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(22),
    color: colors.text,
    textAlign: "center",
  },
  plan: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(12.5),
    color: colors.textLight,
    textAlign: "center",
    marginTop: 4,
  },
  perks: { marginTop: ms(14), gap: ms(8) },
  perk: { flexDirection: "row", alignItems: "center", gap: 10 },
  perkIcon: {
    width: ms(26),
    height: ms(26),
    borderRadius: ms(13),
    backgroundColor: "rgba(255,107,53,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  perkText: {
    flex: 1,
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(13.5),
    color: colors.text,
  },
  cta: {
    marginTop: ms(18),
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: ms(13),
    alignItems: "center",
  },
  ctaText: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(15),
    color: "#FFFFFF",
  },
  later: { alignSelf: "center", paddingVertical: ms(10) },
  laterText: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(13),
    color: colors.textLight,
  },
});

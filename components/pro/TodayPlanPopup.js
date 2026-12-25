import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../../constants/colors";
import { markPlanSeen, planSeenToday } from "../../constants/dietPlan";
import { tapHaptic } from "../../constants/haptics";
import { getHomeSnapshot } from "../../constants/homeSnapshot";
import { isProActive } from "../../constants/pro";
import { claimStartupSlot, startupSlotTaken } from "../../constants/proOffer";
import { buildTodayPlan, refreshWidgetPlan, startTodayWorkout, trackPlanAction } from "../../constants/todayPlan";
import { scaling } from "../../constants/useScaling";
import { useUser } from "../../constants/UserContext";
import { EXPRESSION_IMAGES } from "../../constants/widgetPromo";

const ms = (n) => scaling().moderateScale(n);
const DELAY_MS = 2500;

/**
 * "Your plan for today is ready" — Pro only, at most once a day (not at all
 * once the plan screen was opened that day), and only when no other start-up
 * prompt took the slot. Mounted in app/home/_layout.js.
 */
export default function TodayPlanPopup({ blocked = false }) {
  const { user } = useUser() || {};
  const [plan, setPlan] = useState(null);
  const pop = useRef(new Animated.Value(0)).current;
  const checked = useRef(false);

  useEffect(() => {
    if (blocked || !user?._id || checked.current) return;
    checked.current = true;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        // Every app open: today's plan onto the home-screen widget (Pro), or
        // off it (not Pro, e.g. after expiry or a refund).
        if (!isProActive()) {
          refreshWidgetPlan(user);
          return;
        }
        const p = await buildTodayPlan(user, (await getHomeSnapshot()).snapshot);
        refreshWidgetPlan(user, p);
        if (!alive || !isProActive() || planSeenToday() || startupSlotTaken() || !claimStartupSlot()) return;
        markPlanSeen();
        setPlan(p);
        trackPlanAction("Today Plan Popup Shown", { workout: p.workout.kind });
        Animated.spring(pop, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true }).start();
      } catch {}
    }, DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [blocked, user, pop]);

  if (!plan) return null;
  const close = (how) => {
    tapHaptic();
    trackPlanAction("Today Plan Popup Closed", { how });
    setPlan(null);
  };
  const { workout, targets } = plan;
  const canStart = workout.start && workout.kind !== "done" && workout.kind !== "rest";

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => close("back")}>
      <View style={styles.backdrop}>
        <Animated.View
          style={[styles.card, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}
        >
          <Pressable onPress={() => close("x")} hitSlop={12} style={styles.x} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={ms(20)} color={colors.textLight} />
          </Pressable>
          <Image source={EXPRESSION_IMAGES.hi} style={styles.jack} contentFit="contain" />
          <Text style={styles.title}>Your plan for today is ready ☀️</Text>
          <View style={styles.line}>
            <Ionicons
              name={workout.kind === "done" ? "checkmark-circle" : workout.kind === "rest" ? "bed" : "barbell"}
              size={ms(18)}
              color={colors.primary}
            />
            <Text style={styles.lineText}>{workout.title}</Text>
          </View>
          <View style={styles.line}>
            <Ionicons name="restaurant" size={ms(18)} color="#10B981" />
            <Text style={styles.lineText}>
              Meals for about {Math.round(targets.target).toLocaleString("en-IN")} kcal · {targets.protein} g protein
            </Text>
          </View>
          {canStart ? (
            <Pressable
              onPress={() => {
                close("start");
                setTimeout(() => startTodayWorkout(workout, "today_plan_popup"), 200);
              }}
              style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9 }]}
              accessibilityRole="button"
            >
              <Ionicons name="play" size={ms(15)} color="#FFFFFF" />
              <Text style={styles.ctaText}>Start workout</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => {
              close("meals");
              setTimeout(() => router.push({ pathname: "/plan/today", params: { source: "popup" } }), 200);
            }}
            style={({ pressed }) => [canStart ? styles.second : styles.cta, pressed && { opacity: 0.9 }]}
            accessibilityRole="button"
          >
            <Ionicons name="restaurant" size={ms(15)} color={canStart ? colors.primary : "#FFFFFF"} />
            <Text style={canStart ? styles.secondText : styles.ctaText}>See today&apos;s meals</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", padding: ms(22) },
  card: { width: "100%", maxWidth: ms(370), backgroundColor: colors.card, borderRadius: ms(22), padding: ms(20), alignItems: "stretch" },
  x: { position: "absolute", top: ms(12), right: ms(12), zIndex: 1 },
  jack: { width: ms(84), height: ms(84), alignSelf: "center" },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(19), color: colors.text, textAlign: "center", marginTop: ms(6), marginBottom: ms(8) },
  line: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: ms(8) },
  lineText: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(13.5), color: colors.text },
  cta: {
    marginTop: ms(16),
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: ms(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  ctaText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14.5), color: "#FFFFFF" },
  second: {
    marginTop: ms(10),
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.primary,
    paddingVertical: ms(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  secondText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14), color: colors.primary },
});

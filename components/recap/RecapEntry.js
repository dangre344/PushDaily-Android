import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { claimStartupSlot, startupSlotTaken } from "../../constants/proOffer";
import { loadRecap, markRecapSeen, recapPopupDue, recapYear } from "../../constants/recap";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const GRADIENT = ["#E8551F", "#A8330B"];
const DELAY_MS = 1400; // before the water prompt, the plan pop-up and offers

const open = (source) => router.push({ pathname: "/recap", params: { source } });

/** Card on the Workouts tab while the recap runs, once there's a workout. */
export function RecapCard() {
  const focused = useIsFocused();
  const [recap, setRecap] = useState(null);

  useEffect(() => {
    if (!focused) return;
    if (!recapYear()) {
      setRecap(null);
      return;
    }
    let alive = true;
    loadRecap().then((r) => alive && setRecap(r));
    return () => {
      alive = false;
    };
  }, [focused]);

  if (!recap) return null;
  const { year, over } = recap;
  return (
    <Pressable
      onPress={() => {
        tapHaptic();
        open("home_card");
      }}
      style={({ pressed }) => [styles.cardWrap, pressed && { opacity: 0.9 }]}
      accessibilityRole="button"
      accessibilityLabel={`Your ${year} recap. Play`}
    >
      <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <Text style={styles.cardEmoji}>🎬</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Your {year} recap</Text>
          <Text style={styles.cardSub}>{over ? "See how your year went" : "See your year so far"}</Text>
        </View>
        <View style={styles.play}>
          <Ionicons name="play" size={ms(18)} color={GRADIENT[1]} />
        </View>
      </LinearGradient>
    </Pressable>
  );
}

/** The recap pop-up: shown once, only if no other start-up prompt showed. */
export function RecapPopup({ blocked = false }) {
  const [recap, setRecap] = useState(null);
  const pop = useRef(new Animated.Value(0)).current;
  const checked = useRef(false);
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;

  useEffect(() => {
    if (blocked || checked.current || !recapYear()) return;
    let alive = true;
    const t = setTimeout(async () => {
      checked.current = true;
      const r = await loadRecap();
      if (!alive || blockedRef.current || !recapPopupDue(r) || startupSlotTaken() || !claimStartupSlot()) return;
      markRecapSeen(r.year);
      setRecap(r);
      trackEvent("Recap Popup Shown");
      Animated.spring(pop, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }).start();
    }, DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [blocked, pop]);

  if (!recap) return null;
  const close = (how) => {
    tapHaptic();
    trackEvent("Recap Popup Closed", { how });
    setRecap(null);
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => close("back")}>
      <View style={styles.backdrop}>
        <Animated.View
          style={[styles.pop, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}
        >
          <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.popIn}>
            <Text style={styles.popYear}>{recap.year}</Text>
            <Text style={styles.popTitle}>{recap.over ? "Look how your year went 🎬" : "Your year so far 🎬"}</Text>
            <Pressable
              onPress={() => {
                close("play");
                setTimeout(() => open("popup"), 200);
              }}
              style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9 }]}
              accessibilityRole="button"
            >
              <Ionicons name="play" size={ms(17)} color="#0F172A" />
              <Text style={styles.ctaText}>Play my recap</Text>
            </Pressable>
            <Pressable onPress={() => close("later")} style={styles.later} accessibilityRole="button">
              <Text style={styles.laterText}>Later</Text>
            </Pressable>
          </LinearGradient>
        </Animated.View>
      </View>
    </Modal>
  );
}

const XB = "OpenSans_800ExtraBold";
const styles = StyleSheet.create({
  cardWrap: { marginHorizontal: ms(16), marginTop: ms(12), borderRadius: ms(18), overflow: "hidden" },
  card: { flexDirection: "row", alignItems: "center", gap: ms(12), padding: ms(14) },
  cardEmoji: { fontSize: ms(28) },
  cardTitle: { fontFamily: XB, fontSize: ms(16), color: "#FFFFFF" },
  cardSub: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: "#FFFFFF" },
  play: { width: ms(38), height: ms(38), borderRadius: ms(19), backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },

  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: ms(26) },
  pop: { width: "100%", maxWidth: ms(340), borderRadius: ms(28), overflow: "hidden" },
  popIn: { alignItems: "center", paddingHorizontal: ms(24), paddingTop: ms(26), paddingBottom: ms(12) },
  popYear: { fontFamily: XB, fontSize: ms(80), lineHeight: ms(100), color: "#FFFFFF" },
  popTitle: { fontFamily: XB, fontSize: ms(20), color: "#FFFFFF", marginBottom: ms(20) },
  cta: {
    alignSelf: "stretch",
    minHeight: ms(52),
    borderRadius: 999,
    backgroundColor: "#FFD23F",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: ms(8),
  },
  ctaText: { fontFamily: XB, fontSize: ms(16), color: "#0F172A" },
  later: { minHeight: ms(46), justifyContent: "center", paddingHorizontal: ms(20) },
  laterText: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: "#FFFFFF" },
});

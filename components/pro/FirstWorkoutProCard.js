import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { isProActive, openPro, purchasesAvailable } from "../../constants/pro";
import { isOnWaitlist, PRO_SALES_OPEN } from "../../constants/proWaitlist";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const KEY = "pro_first_workout_card_v1";

const storage = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};

/**
 * Shown on the Congrats screen after the user's FIRST finished workout only —
 * the moment motivation is highest. Never again after that, never for Pro
 * members, and not while plans can't be bought.
 */
export default function FirstWorkoutProCard() {
  const router = useRouter();
  const [show] = useState(() => {
    try {
      if (isProActive() || (PRO_SALES_OPEN ? !purchasesAvailable() : isOnWaitlist())) return false;
      if (storage()?.getItemSync(KEY) === "1") return false;
      storage()?.setItemSync(KEY, "1"); // once, even if they ignore it
      return true;
    } catch {
      return false;
    }
  });
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (show) trackEvent("First Workout Pro Card Shown");
  }, [show]);

  if (!show || dismissed) return null;

  return (
    <LinearGradient colors={["#FF8A4C", "#FF6B35"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
      <Pressable onPress={() => setDismissed(true)} hitSlop={10} style={styles.close} accessibilityLabel="Dismiss">
        <Ionicons name="close" size={ms(16)} color="#FFFFFF" />
      </Pressable>
      <Text style={styles.kicker}>FIRST WORKOUT DONE 🎉</Text>
      <Text style={styles.title}>Keep this momentum with Pro</Text>
      <View style={styles.perks}>
        {["Every Pro session", "More Jack chats + diet", "No ads"].map((t) => (
          <View key={t} style={styles.perk}>
            <Ionicons name="checkmark-circle" size={ms(14)} color="#FFFFFF" />
            <Text style={styles.perkText}>{t}</Text>
          </View>
        ))}
      </View>
      <Pressable
        onPress={() => {
          tapHaptic();
          trackEvent("First Workout Pro Card Tapped");
          openPro(router, "first_workout");
        }}
        style={({ pressed }) => [styles.btn, pressed && { opacity: 0.9 }]}
        accessibilityRole="button"
      >
        <Text style={styles.btnText}>{PRO_SALES_OPEN ? "See Pro plans" : "Pre-register for Pro"}</Text>
        <Ionicons name="arrow-forward" size={ms(16)} color="#FF6B35" />
      </Pressable>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: { width: "100%", borderRadius: 20, padding: 16, marginBottom: 12 },
  close: {
    position: "absolute",
    top: 10,
    right: 10,
    width: ms(26),
    height: ms(26),
    borderRadius: ms(13),
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  kicker: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(11), color: "#FFE9DD", letterSpacing: 0.8 },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(17), color: "#FFFFFF", marginTop: 2 },
  perks: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
  perk: { flexDirection: "row", alignItems: "center", gap: 4 },
  perkText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: "#FFFFFF" },
  btn: {
    marginTop: 14,
    height: ms(42),
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  btnText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14), color: "#FF6B35" },
});

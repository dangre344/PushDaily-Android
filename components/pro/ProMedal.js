import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";

import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);

/** Gold crown medal with a PRO ribbon: shown on a Pro member's profile. */
export default function ProMedal() {
  return (
    <View style={styles.wrap} accessible accessibilityLabel="Pro member">
      <LinearGradient colors={["#FFF3B0", "#F5B301", "#B45309"]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={styles.rim}>
        <LinearGradient colors={["#FFD75E", "#F59E0B"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.face}>
          <View style={styles.shine} />
          <MaterialCommunityIcons name="crown" size={ms(25)} color="#FFFFFF" />
        </LinearGradient>
      </LinearGradient>
      <LinearGradient colors={["#FF9A5C", "#FF6B35"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.ribbon}>
        <Text style={styles.ribbonText}>PRO</Text>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  rim: { width: ms(50), height: ms(50), borderRadius: ms(25), padding: 3 },
  face: { flex: 1, borderRadius: ms(22), alignItems: "center", justifyContent: "center", overflow: "hidden" },
  shine: {
    position: "absolute",
    top: -ms(14),
    left: -ms(6),
    width: ms(36),
    height: ms(28),
    borderRadius: ms(18),
    backgroundColor: "rgba(255,255,255,0.32)",
  },
  ribbon: {
    marginTop: -ms(9),
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    paddingHorizontal: ms(9),
    paddingVertical: 1,
  },
  ribbonText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10), color: "#FFFFFF", letterSpacing: 1 },
});

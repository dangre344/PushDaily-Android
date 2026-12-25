import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../../constants/colors";
import { selectionHaptic, successHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";
import { logWeight, MAX_KG, MIN_KG } from "../../constants/weightLog";

const ms = (n) => scaling().moderateScale(n);
const round1 = (n) => Math.round(n * 10) / 10;

/** Bottom sheet with a −/+ stepper (0.1 kg, hold to repeat). */
export default function WeightUpdateSheet({ visible, onClose, onSaved, from = "unknown" }) {
  const { user, updateUser } = useUser() || {};
  const start = Number(user?.weight) || 65;
  const [kg, setKg] = useState(start);
  const repeat = useRef(null);

  useEffect(() => {
    if (visible) setKg(Number(user?.weight) || 65);
  }, [visible, user?.weight]);
  useEffect(() => () => clearInterval(repeat.current), []);

  const bump = (d) => {
    selectionHaptic();
    setKg((v) => Math.min(MAX_KG, Math.max(MIN_KG, round1(v + d))));
  };
  const hold = (d) => {
    clearInterval(repeat.current);
    repeat.current = setInterval(() => setKg((v) => Math.min(MAX_KG, Math.max(MIN_KG, round1(v + d)))), 70);
  };
  const release = () => clearInterval(repeat.current);

  const save = async () => {
    const v = round1(kg);
    await logWeight(v);
    try {
      await updateUser?.({ weight: v, weightLbs: String(Math.round(v * 2.20462)) });
    } catch {}
    successHaptic();
    trackEvent("Weight Updated", { from, kg: v, change: round1(v - start) });
    onSaved?.(v);
    onClose?.();
  };

  const diff = round1(kg - start);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <Text style={styles.title}>Update your weight</Text>
        <Text style={styles.sub}>Track it weekly to see your progress graph</Text>

        <View style={styles.stepper}>
          {[-1, 1].map((sign) =>
            sign < 0 ? (
              <Pressable key="m" style={styles.stepBtn} onPress={() => bump(-0.1)} onLongPress={() => hold(-0.1)} onPressOut={release}>
                <Ionicons name="remove" size={ms(26)} color={colors.primary} />
              </Pressable>
            ) : (
              <View key="v" style={styles.valueBox}>
                <Text style={styles.value}>{kg.toFixed(1)}</Text>
                <Text style={styles.unit}>kg</Text>
              </View>
            ),
          )}
          <Pressable style={styles.stepBtn} onPress={() => bump(0.1)} onLongPress={() => hold(0.1)} onPressOut={release}>
            <Ionicons name="add" size={ms(26)} color={colors.primary} />
          </Pressable>
        </View>
        <Text style={[styles.diff, { color: diff < 0 ? colors.success : diff > 0 ? "#F59E0B" : colors.textMuted }]}>
          {diff === 0 ? "Same as last time" : `${diff > 0 ? "+" : ""}${diff.toFixed(1)} kg from last time`}
        </Text>

        <Pressable style={styles.save} onPress={save}>
          <Text style={styles.saveText}>Save</Text>
        </Pressable>
        <Pressable onPress={onClose} hitSlop={8}>
          <Text style={styles.skip}>Not now</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    alignItems: "center",
  },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.track, marginBottom: 14 },
  title: { fontFamily: "OpenSans_700Bold", fontSize: ms(17), color: colors.text },
  sub: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted, marginTop: 2 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 18, marginTop: 20 },
  stepBtn: {
    width: ms(52),
    height: ms(52),
    borderRadius: ms(26),
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  valueBox: { flexDirection: "row", alignItems: "flex-end", minWidth: ms(130), justifyContent: "center" },
  value: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(40), color: colors.text },
  unit: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(16), color: colors.textMuted, marginLeft: 4, marginBottom: ms(8) },
  diff: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), marginTop: 6 },
  save: {
    marginTop: 20,
    alignSelf: "stretch",
    height: ms(46),
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: "#FFFFFF" },
  skip: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.textMuted, marginTop: 12 },
});

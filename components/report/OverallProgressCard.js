import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import StatsModal from "../../app/profile/StatsModal";
import { colors } from "../../constants/colors";
import { tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { getProfileSnapshot, readCachedProfileSnapshot } from "../../constants/profileStatsCache";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);

// 18400 → "18.4k", so the numbers always fit their tile.
const compact = (n) => {
  const v = Number(n) || 0;
  if (v >= 10000) return `${Math.round(v / 1000)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/.0$/, "")}k`;
  return String(v);
};

const bmiOf = (kg, cm) => (kg && cm ? (kg / ((cm / 100) * (cm / 100))).toFixed(1) : null);
const bmiColor = (b) => {
  const v = parseFloat(b);
  if (!b) return colors.muted;
  if (v < 18.5) return "#3B8BD4";
  if (v < 25) return "#1D9E75";
  if (v < 30) return "#EF9F27";
  return "#E24B4A";
};

/**
 * Report tab: overall progress (moved here from Profile). Level and streak on
 * top, four totals below, tap for the detailed stats sheet. Reads the same
 * cached snapshot as Profile, so it costs no extra database work.
 */
export default function OverallProgressCard() {
  const { user } = useUser() || {};
  const [snap, setSnap] = useState(null);
  const [statsOpen, setStatsOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      readCachedProfileSnapshot().then((s) => alive && s && setSnap((p) => p || s));
      getProfileSnapshot()
        .then((s) => alive && s && setSnap(s))
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, []),
  );

  const stats = snap?.stats || { totalWorkouts: 0, totalCalories: 0, activeDays: 0 };
  const streak = snap?.streak || 0;
  const badge = snap?.badge;
  const bmi = bmiOf(Number(user?.weight), Number(user?.height));

  const cols = [
    { value: compact(stats.totalWorkouts), label: "Workouts" },
    { value: compact(stats.totalCalories), label: "kcal" },
    { value: compact(stats.activeDays), label: "Active days" },
    { value: bmi || "—", label: "BMI", dot: bmi ? bmiColor(bmi) : null },
  ];
  const openStats = () => {
    tapHaptic();
    trackEvent("Report Stats Opened");
    setStatsOpen(true);
  };

  // Compact: level + streak on one line, four numbers in one strip below.
  // The whole card opens the detailed stats sheet.
  return (
    <>
      <Pressable
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
        onPress={openStats}
        accessibilityRole="button"
        accessibilityLabel="Overall progress. Open detailed stats"
      >
        <View style={styles.head}>
          <View style={styles.badgePuck}>
            <Text style={styles.badgeEmoji}>{badge?.emoji || "🐰"}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              Overall progress
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {badge ? badge.title : "Your journey so far"}
            </Text>
          </View>
          {streak > 0 ? (
            <View style={styles.streak}>
              <Ionicons name="flame" size={ms(12)} color="#FF6B35" />
              <Text style={styles.streakText}>{streak}d</Text>
            </View>
          ) : null}
          <Ionicons name="chevron-forward" size={ms(16)} color={colors.dim} />
        </View>

        <View style={styles.strip}>
          {cols.map((c, i) => (
            <View key={c.label} style={styles.colWrap}>
              {i > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.col}>
                <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
                  {c.value}
                </Text>
                <View style={styles.labelRow}>
                  {c.dot ? <View style={[styles.dot, { backgroundColor: c.dot }]} /> : null}
                  <Text style={styles.label} numberOfLines={1}>
                    {c.label}
                  </Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      </Pressable>

      <StatsModal visible={statsOpen} setVisible={setStatsOpen} />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    // Sits inside the Report list, which already has side padding.
    marginBottom: 12,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  badgePuck: {
    width: ms(34),
    height: ms(34),
    borderRadius: ms(10),
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeEmoji: { fontSize: ms(17) },
  title: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text },
  sub: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: colors.textMuted },
  streak: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#FF6B3514",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  streakText: { fontFamily: "OpenSans_700Bold", fontSize: ms(11.5), color: "#E2551F" },
  strip: {
    flexDirection: "row",
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  colWrap: { flex: 1, flexDirection: "row", alignItems: "center" },
  divider: { width: 1, height: ms(26), backgroundColor: colors.hairline },
  col: { flex: 1, alignItems: "center", paddingHorizontal: 2 },
  value: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(16), color: colors.text },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontFamily: "OpenSans_500Medium", fontSize: ms(10.5), color: colors.textMuted },
});

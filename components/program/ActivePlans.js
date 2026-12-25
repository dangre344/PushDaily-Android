import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { memo, useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../../constants/colors";
import { tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { activePrograms, getDayPlan, hideFromWorkouts } from "../../constants/programs";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);

// What the plan wants from you today, in one short line.
const lineFor = (s) => {
  if (s.status === "finished") return { text: "Plan complete! 🎉", tone: "done" };
  if (s.status === "done_today") {
    const restNext = s.next && s.next.day > s.day.day + 1;
    return { text: `Day ${s.day.day} done ✓ · ${restNext ? "rest tomorrow" : `Day ${s.next?.day} tomorrow`}`, tone: "done" };
  }
  if (s.status === "rest") {
    return { text: `Rest day · next workout ${s.inDays <= 1 ? "tomorrow" : `in ${s.inDays} days`}`, tone: "rest" };
  }
  const plan = getDayPlan(s.prog.key, s.day.day);
  return { text: `Today: ${s.day.title} · ${plan?.minutes || 10} min`, tone: "go" };
};

/**
 * Workouts tab: every beginner plan in progress, with today's day and what to
 * do. Tapping opens the plan (Start is one tap there). The ✕ hides that card
 * from this tab for good (progress kept; the plan is still in Discover).
 * Nothing when no plan has been started.
 */
function ActivePlans() {
  const router = useRouter();
  const [list, setList] = useState(activePrograms);
  useFocusEffect(
    useCallback(() => {
      setList(activePrograms());
    }, []),
  );
  if (!list.length) return null;

  const dismiss = (s) => {
    tapHaptic();
    hideFromWorkouts(s.prog.key);
    trackEvent("Beginner Plan Card Dismissed", { plan: s.prog.key, status: s.status, day: s.dayNumber });
    setList((l) => l.filter((x) => x.prog.key !== s.prog.key));
  };

  return (
    <View style={styles.wrap}>
      {list.map((s) => {
        const line = lineFor(s);
        return (
          <Pressable
            key={s.prog.key}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
            onPress={() => {
              tapHaptic();
              trackEvent("Beginner Plan Card Tapped", { plan: s.prog.key, status: s.status, day: s.dayNumber });
              router.push({ pathname: "/discover/program", params: { key: s.prog.key } });
            }}
            accessibilityRole="button"
            accessibilityLabel={`${s.prog.title}, day ${s.dayNumber} of ${s.prog.days.length}. ${line.text}`}
          >
            <LinearGradient colors={s.prog.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.badge}>
              <Image source={s.prog.mark} style={styles.mark} contentFit="contain" />
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>
                {s.prog.title}
                <Text style={styles.dayText}>
                  {"  "}Day {s.dayNumber}/{s.prog.days.length}
                </Text>
              </Text>
              <Text style={[styles.line, line.tone === "done" && styles.lineDone]} numberOfLines={1}>
                {line.text}
              </Text>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.max(s.progress * 100, 3)}%`, backgroundColor: s.prog.color }]} />
              </View>
            </View>
            {line.tone === "go" ? (
              <View style={[styles.go, { backgroundColor: s.prog.color }]}>
                <Ionicons name="play" size={ms(14)} color="#FFFFFF" style={{ marginLeft: 2 }} />
              </View>
            ) : (
              <Ionicons name="chevron-forward" size={ms(18)} color={colors.textMuted} />
            )}
            <Pressable
              onPress={() => dismiss(s)}
              hitSlop={10}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel={`Hide ${s.prog.title} from Workouts`}
            >
              <Ionicons name="close" size={ms(14)} color={colors.textMuted} />
            </Pressable>
          </Pressable>
        );
      })}
    </View>
  );
}

export default memo(ActivePlans);

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, marginTop: ms(14), gap: 10 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  badge: { width: ms(48), height: ms(48), borderRadius: ms(14), alignItems: "center", justifyContent: "center" },
  mark: { width: ms(38), height: ms(38) },
  title: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text },
  dayText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textMuted },
  line: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textLight, marginTop: 1 },
  lineDone: { color: "#10B981", fontFamily: "OpenSans_600SemiBold" },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.track, marginTop: 7, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 2 },
  close: {
    width: ms(24),
    height: ms(24),
    borderRadius: ms(12),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.track,
    marginLeft: -4,
  },
  go: { width: ms(34), height: ms(34), borderRadius: ms(17), alignItems: "center", justifyContent: "center" },
});

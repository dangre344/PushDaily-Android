import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors, isDark } from "../../constants/colors";
import { refuelFor } from "../../constants/mealTiming";
import { trackEvent } from "../../constants/mixpanel";
import { getProgram, localDayKey, programState } from "../../constants/programs";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const GREEN = "#10B981";

/**
 * Congrats screen extras for a day-by-day plan (constants/programs.js):
 *   • progress: "Day 1 done · one step closer, 27 days to go"
 *   • refuel (plans with daily habits, e.g. 28-Day Fat Loss): what to eat
 *     now, picked by the time of day the workout finished.
 * Renders nothing for normal workouts. Never throws.
 */
export default function ProgramCongrats({ program }) {
  const info = useMemo(() => {
    try {
      const prog = program?.key ? getProgram(program.key) : null;
      if (!prog) return null;
      const day = Number(program.day);
      const state = programState(prog.key);
      const doneOn = state?.done?.[day];
      const kind = !doneOn ? "partial" : doneOn === localDayKey() && state.dayNumber === day ? "counted" : "replay";
      return { prog, day, state, kind, refuel: prog.habits ? refuelFor(new Date()) : null };
    } catch {
      return null;
    }
  }, [program?.key, program?.day]);

  useEffect(() => {
    if (!info) return;
    trackEvent("Program Congrats Shown", {
      plan: info.prog.key,
      day: info.day,
      kind: info.kind,
      refuel: info.refuel?.id || null,
    });
    // Once per finished workout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.prog?.key, info?.day]);

  if (!info) return null;
  const { prog, day, state, kind, refuel } = info;
  const total = prog.days.length;
  const finished = state.status === "finished";
  const left = total - day;

  let title = `Day ${day} done ✅`;
  let sub = left > 0 ? `One step closer: ${left} ${left === 1 ? "day" : "days"} to go` : "That's the whole plan!";
  if (finished && kind === "counted") {
    title = `All ${total} days done 🏆`;
    sub = "You finished the plan. Be proud of this one.";
  } else if (kind === "replay") {
    title = `Extra practice on Day ${day} 💪`;
    sub = "Nice work. Your plan progress stays where it was.";
  } else if (kind === "partial") {
    title = `Day ${day}: almost there`;
    sub = "Finish at least half the moves to complete the day. Try again when you're ready.";
  }
  const next = !finished && state.next && kind !== "partial" ? state.next : null;
  const restNext = next && next.day > day + 1;

  return (
    <View style={styles.wrap}>
      {/* ── Progress ── */}
      <LinearGradient colors={prog.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.progress}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>{prog.title.toUpperCase()}</Text>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.sub}>{sub}</Text>
          </View>
          <Image source={prog.mark} style={styles.mark} contentFit="contain" />
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.max(state.progress * 100, 4)}%` }]} />
        </View>
        <View style={styles.statsRow}>
          <Text style={styles.stat}>
            {state.doneCount}/{state.totalWorkouts} workouts
          </Text>
          {next ? (
            <Text style={styles.stat} numberOfLines={1}>
              {restNext ? `Next: rest, then Day ${next.day}` : `Next: Day ${next.day}`}
            </Text>
          ) : null}
        </View>
      </LinearGradient>

      {/* ── Refuel: what to eat now ── */}
      {refuel && kind !== "partial" ? (
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.cardEmoji}>🍽️</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{refuel.title}</Text>
              <Text style={styles.cardSub}>{refuel.sub}</Text>
            </View>
          </View>
          <Text style={[styles.listLabel, { color: GREEN }]}>GOOD CHOICES</Text>
          <View style={styles.chips}>
            {refuel.eat.map((x) => (
              <View key={x} style={[styles.chip, styles.chipGood]}>
                <Text style={[styles.chipText, { color: isDark ? "#A7F3D0" : "#047857" }]}>{x}</Text>
              </View>
            ))}
          </View>
          <Text style={[styles.listLabel, { color: "#F59E0B" }]}>GO EASY ON</Text>
          <View style={styles.chips}>
            {refuel.avoid.map((x) => (
              <View key={x} style={[styles.chip, styles.chipEasy]}>
                <Text style={[styles.chipText, { color: isDark ? "#FCD34D" : "#B45309" }]}>{x}</Text>
              </View>
            ))}
          </View>
          <View style={styles.waterRow}>
            <Ionicons name="water" size={ms(15)} color="#0EA5E9" />
            <Text style={styles.waterText}>Drink 1–2 glasses of water now</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },
  progress: { borderRadius: 20, padding: 16, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  eyebrow: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10), color: "rgba(255,255,255,0.85)", letterSpacing: 0.8 },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(18), color: "#FFFFFF", marginTop: 2 },
  sub: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: "rgba(255,255,255,0.92)", marginTop: 2, lineHeight: ms(17) },
  mark: { width: ms(52), height: ms(52) },
  track: { height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.3)", marginTop: 14, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: "#FFFFFF" },
  statsRow: { flexDirection: "row", justifyContent: "space-between", gap: 10, marginTop: 8 },
  stat: { fontFamily: "OpenSans_700Bold", fontSize: ms(11.5), color: "rgba(255,255,255,0.92)", flexShrink: 1 },

  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
    marginBottom: 12,
  },
  cardEmoji: { fontSize: ms(26) },
  cardTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15.5), color: colors.text },
  cardSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: colors.textLight, marginTop: 2, lineHeight: ms(17) },
  listLabel: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10), letterSpacing: 0.8, marginTop: 12, marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipGood: { backgroundColor: isDark ? "#163A2C" : "#ECFDF5" },
  chipEasy: { backgroundColor: isDark ? "#3A2E14" : "#FFFBEB" },
  chipText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12) },
  waterRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12 },
  waterText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: colors.textLight },
});

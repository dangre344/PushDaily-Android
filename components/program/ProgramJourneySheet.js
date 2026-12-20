import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useMemo } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "../../constants/colors";
import { tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { openPro } from "../../constants/pro";
import { getDayPlan, getProgram, programState } from "../../constants/programs";
import { scaling } from "../../constants/useScaling";
import { useTrialPlan } from "../pro/useTrialPlan";

const ms = (n) => scaling().moderateScale(n);

/** "5 workouts + 1 light day · 9–15 min", from the plan's real days. */
const weekFacts = (prog, ph) => {
  const days = prog.days.filter((d) => d.day >= ph.from && d.day <= ph.to && d.type !== "rest");
  const light = days.filter((d) => /recovery/i.test(d.title)).length;
  const mins = days
    .map((d) => getDayPlan(prog.key, d.day)?.minutes)
    .filter(Boolean);
  if (!mins.length) return "";
  const lo = Math.min(...mins);
  const hi = Math.max(...mins);
  return `${days.length - light} workouts${light ? ` + ${light} light day` : ""} · ${lo === hi ? lo : `${lo}–${hi}`} min`;
};

/**
 * What a locked Pro program is about, instead of its workouts: the week by
 * week journey, what's included and what it can help with. `programKey` null
 * = closed. Copy lives in constants/programs.js (`journey`).
 */
export default function ProgramJourneySheet({ programKey, onClose, source = "unknown" }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const prog = programKey ? getProgram(programKey) : null;
  const journey = prog?.journey;
  const visible = !!journey;
  const trialPlan = useTrialPlan(visible);
  const weeks = useMemo(
    () => (journey ? prog.phases.map((ph, i) => ({ ...ph, text: journey.weeks[i], facts: weekFacts(prog, ph) })) : []),
    [prog, journey],
  );

  useEffect(() => {
    if (visible) trackEvent("Program Journey Viewed", { plan: programKey, source });
  }, [visible, programKey, source]);

  if (!visible) return null;
  const days = trialPlan?.trialDays || 0;
  const state = programState(prog.key);

  const goPro = () => {
    tapHaptic();
    trackEvent("Program Pro Gate", { plan: prog.key, via: source, trial: days });
    onClose?.("pro");
    // The sheet is a native window: let it go before opening the next screen.
    setTimeout(() => openPro(router, `program_${prog.key}`), 250);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => onClose?.("back")} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => onClose?.("backdrop")} accessibilityLabel="Close" />
        <View style={[styles.sheet, { maxHeight: height * 0.88 }]}>
          <LinearGradient colors={prog.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            <View style={{ flex: 1 }}>
              <View style={styles.eyebrowRow}>
                <Ionicons name="diamond" size={ms(11)} color="#FFFFFF" />
                <Text style={styles.eyebrow}>{prog.eyebrow}</Text>
              </View>
              <Text style={styles.title}>{journey.title}</Text>
              <Text style={styles.sub}>
                {state?.doneCount > 0 ? `Your progress is saved at Day ${state.dayNumber}` : journey.subtitle}
              </Text>
            </View>
            <Pressable onPress={() => onClose?.("x")} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={ms(18)} color="#FFFFFF" />
            </Pressable>
          </LinearGradient>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <Image source={prog.poster} style={styles.photo} contentFit="cover" contentPosition="top" transition={150} />
            {weeks.map((w, i) => (
              <View key={w.title} style={styles.week}>
                <View style={styles.rail}>
                  <View style={[styles.node, { backgroundColor: prog.color }]}>
                    <Text style={styles.nodeText}>{i + 1}</Text>
                  </View>
                  {i < weeks.length - 1 ? <View style={[styles.line, { backgroundColor: prog.color + "40" }]} /> : null}
                </View>
                <View style={styles.weekBody}>
                  <Text style={styles.weekTitle}>{w.title}</Text>
                  <Text style={styles.weekText}>{w.text}</Text>
                  {w.facts ? <Text style={[styles.weekFacts, { color: prog.color }]}>{w.facts}</Text> : null}
                </View>
              </View>
            ))}

            <Text style={styles.heading}>What you get</Text>
            <View style={styles.grid}>
              {journey.gets.map(([icon, label]) => (
                <View key={label} style={styles.tile}>
                  <Ionicons name={icon} size={ms(18)} color={prog.color} />
                  <Text style={styles.tileText}>{label}</Text>
                </View>
              ))}
            </View>

            <Text style={styles.heading}>What it can help with</Text>
            {journey.helps.map(([icon, title, text]) => (
              <View key={title} style={styles.help}>
                <View style={[styles.helpIcon, { backgroundColor: prog.color + "1A" }]}>
                  <Ionicons name={icon} size={ms(18)} color={prog.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.helpTitle}>{title}</Text>
                  <Text style={styles.helpText}>{text}</Text>
                </View>
              </View>
            ))}
            {prog.howNote ? <Text style={styles.note}>{prog.howNote}</Text> : null}
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
            <Pressable onPress={goPro} style={({ pressed }) => [pressed && { opacity: 0.9 }]} accessibilityRole="button">
              <LinearGradient colors={["#FF8A4C", "#FF6B35"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.cta}>
                <Ionicons name={days ? "gift" : "diamond"} size={ms(17)} color="#FFFFFF" />
                <Text style={styles.ctaText}>{days ? `Try it free for ${days} days` : "Unlock with Pro"}</Text>
              </LinearGradient>
            </Pressable>
            <Text style={styles.fine}>
              {days
                ? `Then ${trialPlan.introLabel ? `${trialPlan.introLabel}, then ` : ""}${trialPlan.price}/${trialPlan.months >= 12 ? "year" : "month"}. Cancel anytime in Google Play before the trial ends and you won't be charged.`
                : "Included with Pro. See the plans and prices next."}
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { backgroundColor: colors.screen, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: "hidden" },
  hero: { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 20, paddingRight: 46, paddingVertical: 18 },
  eyebrowRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  eyebrow: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10.5), color: "rgba(255,255,255,0.9)", letterSpacing: 0.8 },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(22), color: "#FFFFFF", marginTop: 4, lineHeight: ms(28) },
  sub: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: "#FFE4E6", marginTop: 3, lineHeight: ms(18) },
  photo: { width: "100%", aspectRatio: 1080 / 800, borderRadius: 18, marginBottom: 18, backgroundColor: colors.card },
  close: {
    position: "absolute",
    top: 12,
    right: 12,
    width: ms(30),
    height: ms(30),
    borderRadius: ms(15),
    backgroundColor: "rgba(0,0,0,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 16 },
  week: { flexDirection: "row", gap: 12 },
  rail: { alignItems: "center", width: ms(28) },
  node: { width: ms(28), height: ms(28), borderRadius: ms(14), alignItems: "center", justifyContent: "center" },
  nodeText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(13), color: "#FFFFFF" },
  line: { flex: 1, width: 2, marginVertical: 3 },
  weekBody: { flex: 1, paddingBottom: 14 },
  weekTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(14.5), color: colors.text },
  weekText: { fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: colors.textLight, lineHeight: ms(18), marginTop: 2 },
  weekFacts: { fontFamily: "OpenSans_700Bold", fontSize: ms(11.5), marginTop: 3 },
  heading: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15.5), color: colors.text, marginTop: 8, marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  tile: {
    flexGrow: 1,
    flexBasis: "45%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 11,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  tileText: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.text },
  help: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  helpIcon: { width: ms(38), height: ms(38), borderRadius: ms(12), alignItems: "center", justifyContent: "center" },
  helpTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(13.5), color: colors.text },
  helpText: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textLight, lineHeight: ms(17), marginTop: 1 },
  note: { fontFamily: "OpenSans_400Regular", fontSize: ms(11), color: colors.textMuted, lineHeight: ms(16), marginTop: 2 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    backgroundColor: colors.screen,
  },
  cta: { height: ms(52), borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  ctaText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(16), color: "#FFFFFF" },
  fine: { fontFamily: "OpenSans_400Regular", fontSize: ms(11), color: colors.textMuted, textAlign: "center", lineHeight: ms(16), marginTop: 8 },
});

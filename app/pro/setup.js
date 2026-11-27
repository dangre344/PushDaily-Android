import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { setBubbleHidden } from "../../constants/bubbleMessage";
import { colors } from "../../constants/colors";
import { selectionHaptic, successHaptic, tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { linkProId } from "../../constants/pro";
import {
  ACTIVITY,
  AVOID,
  COOKING,
  CUISINE_GROUPS,
  CUISINES,
  DIETS,
  suggestedCuisineGroup,
  getProProfile,
  GOALS,
  MEALS,
  saveProProfile,
} from "../../constants/proProfile";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";
import { logWeight, MAX_KG, MIN_KG } from "../../constants/weightLog";

const ms = (n) => scaling().moderateScale(n);
const r1 = (n) => Math.round(n * 10) / 10;

const Section = ({ n, title, sub, prefilled, children }) => (
  <View style={styles.section}>
    <View style={styles.sectionHead}>
      <View style={styles.num}>
        <Text style={styles.numText}>{n}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {sub ? <Text style={styles.sectionSub}>{sub}</Text> : null}
      </View>
      {prefilled ? (
        <View style={styles.prefilled}>
          <Ionicons name="checkmark" size={ms(11)} color={colors.success} />
          <Text style={styles.prefilledText}>From profile</Text>
        </View>
      ) : null}
    </View>
    {children}
  </View>
);

const Chip = ({ label, emoji, on, onPress }) => (
  <Pressable
    onPress={onPress}
    style={[styles.chip, on && styles.chipOn]}
    accessibilityRole="button"
    accessibilityState={{ selected: on }}
  >
    {emoji ? <Text style={styles.chipEmoji}>{emoji}</Text> : null}
    <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
  </Pressable>
);

const Stepper = ({ value, onChange, step = 0.5, min, max, unit }) => {
  const set = (v) => {
    const n = r1(Math.min(max, Math.max(min, v)));
    if (n !== value) {
      selectionHaptic();
      onChange(n);
    }
  };
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => set(value - step)} hitSlop={6} style={styles.stepBtn} accessibilityLabel="Decrease">
        <Ionicons name="remove" size={ms(18)} color={colors.primary} />
      </Pressable>
      <Text style={styles.stepValue}>
        {Number.isInteger(value) ? value : value.toFixed(1)}
        <Text style={styles.stepUnit}> {unit}</Text>
      </Text>
      <Pressable onPress={() => set(value + step)} hitSlop={6} style={styles.stepBtn} accessibilityLabel="Increase">
        <Ionicons name="add" size={ms(18)} color={colors.primary} />
      </Pressable>
    </View>
  );
};

/**
 * Short form before the Pro plans: diet, cuisine, cooking level, and a quick
 * confirm of body details (prefilled from onboarding). On submit it saves the
 * Pro profile, creates the Pro ID, links it to RevenueCat, and opens the plans.
 */
export default function ProSetupScreen() {
  const router = useRouter();
  const { source = "unknown" } = useLocalSearchParams();
  const { user, updateUser } = useUser() || {};
  const saved = useMemo(() => getProProfile(), []);
  const startWeight = Number(user?.weight) || 65;
  const startHeight = Number(user?.height) || 165;

  const [diet, setDiet] = useState(saved?.diet || null);
  const [cuisine, setCuisine] = useState(saved?.cuisine || null);
  // Region tabs: the one with the saved cuisine, else the phone's region first.
  const groups = useMemo(() => {
    const mine = suggestedCuisineGroup();
    return mine ? [mine, ...CUISINE_GROUPS.filter((g) => g.id !== mine.id)] : CUISINE_GROUPS;
  }, []);
  const [region, setRegion] = useState(
    () => CUISINE_GROUPS.find((g) => g.items.some((c) => c.id === saved?.cuisine))?.id || groups[0].id,
  );
  const [cooking, setCooking] = useState(saved?.cooking || null);
  const [weight, setWeight] = useState(startWeight);
  const [height, setHeight] = useState(startHeight);
  const [goal, setGoal] = useState(GOALS.includes(user?.goal) ? user.goal : "General Fitness");
  const [target, setTarget] = useState(saved?.targetKg || startWeight);
  const [activity, setActivity] = useState(saved?.activity || null);
  const [avoid, setAvoid] = useState(saved?.avoid || ["none"]);
  const [meals, setMeals] = useState(saved?.meals || 3);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    trackEvent("Pro Setup Viewed", { source: String(source), returning: !!saved });
    setBubbleHidden(true);
    return () => setBubbleHidden(false);
  }, [saved, source]);

  const missing = [!diet && "diet", !cuisine && "cuisine", !cooking && "cooking", !activity && "activity"].filter(Boolean);
  const done = 4 - missing.length;
  const showTarget = goal === "Lose Weight" || goal === "Build Muscle";

  const toggleAvoid = (id) => {
    selectionHaptic();
    if (id === "none") return setAvoid(["none"]);
    const real = avoid.filter((a) => a !== "none");
    const next = real.includes(id) ? real.filter((a) => a !== id) : [...real, id];
    setAvoid(next.length ? next : ["none"]);
  };

  const submit = async () => {
    if (busy) return;
    if (missing.length) {
      setShowErrors(true);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    tapHaptic();
    setBusy(true);
    const profile = saveProProfile({
      diet,
      cuisine,
      cooking,
      activity,
      avoid,
      meals,
      targetKg: showTarget ? target : null,
    });
    // Body details changed here update the main profile (and weight history).
    const patch = {};
    if (weight !== startWeight) {
      patch.weight = weight;
      patch.weightLbs = String(Math.round(weight * 2.20462));
      logWeight(weight).catch(() => {});
    }
    if (height !== startHeight) patch.height = height;
    if (goal !== user?.goal) patch.goal = goal;
    if (Object.keys(patch).length) {
      try {
        await updateUser?.(patch);
      } catch {}
    }
    // Ties any purchase to this Pro ID (merges an earlier anonymous one).
    await linkProId(profile.proId);
    trackEvent("Pro Setup Submitted", {
      source: String(source),
      diet,
      cuisine,
      cooking,
      activity,
      meals,
      avoidCount: avoid.includes("none") ? 0 : avoid.length,
      goal,
    });
    successHaptic();
    setBusy(false);
    router.replace({ pathname: "/pro/paywall", params: { source: String(source) } });
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={close} hitSlop={10} style={styles.iconBtn} accessibilityLabel="Close">
          <Ionicons name="close" size={ms(20)} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Personalise your Pro plan</Text>
          <Text style={styles.subtitle}>Takes 30 seconds · Jack tailors meals & workouts</Text>
        </View>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.max(8, (done / 4) * 100)}%` }]} />
      </View>

      <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Section n={1} title="What do you eat?">
          <View style={styles.chips}>
            {DIETS.map((d) => (
              <Chip
                key={d.id}
                label={d.label}
                emoji={d.emoji}
                on={diet === d.id}
                onPress={() => {
                  selectionHaptic();
                  setDiet(d.id);
                }}
              />
            ))}
          </View>
          {showErrors && !diet ? <Text style={styles.err}>Pick one</Text> : null}
        </Section>

        <Section n={2} title="Your food culture" sub="So meal ideas use dishes you actually eat">
          {/* Region tabs (yours first), then that region's cuisines. */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.regions}>
            {groups.map((g) => {
              const on = g.id === region;
              return (
                <Pressable
                  key={g.id}
                  onPress={() => {
                    selectionHaptic();
                    setRegion(g.id);
                  }}
                  style={[styles.region, on && styles.regionOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.regionText, on && styles.regionTextOn]}>{g.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.chips}>
            {(groups.find((g) => g.id === region)?.items || []).map((c) => (
              <Chip
                key={c.id}
                label={c.label}
                on={cuisine === c.id}
                onPress={() => {
                  selectionHaptic();
                  setCuisine(c.id);
                }}
              />
            ))}
          </View>
          {cuisine && !groups.find((g) => g.id === region)?.items.some((c) => c.id === cuisine) ? (
            <Text style={styles.picked}>Selected: {CUISINES.find((c) => c.id === cuisine)?.label}</Text>
          ) : null}
          {showErrors && !cuisine ? <Text style={styles.err}>Pick one</Text> : null}
        </Section>

        <Section n={3} title="How much do you cook?">
          <View style={styles.cards}>
            {COOKING.map((c) => {
              const on = cooking === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    selectionHaptic();
                    setCooking(c.id);
                  }}
                  style={[styles.card, on && styles.cardOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                >
                  <View style={[styles.cardIcon, on && styles.cardIconOn]}>
                    <Ionicons name={c.icon} size={ms(18)} color={on ? "#FFFFFF" : colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{c.title}</Text>
                    <Text style={styles.cardSub}>{c.sub}</Text>
                  </View>
                  <Ionicons
                    name={on ? "radio-button-on" : "radio-button-off"}
                    size={ms(20)}
                    color={on ? colors.primary : colors.track}
                  />
                </Pressable>
              );
            })}
          </View>
          {showErrors && !cooking ? <Text style={styles.err}>Pick one</Text> : null}
        </Section>

        <Section n={4} title="Confirm your details" prefilled>
          <View style={styles.box}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Weight</Text>
              <Stepper value={weight} onChange={setWeight} min={MIN_KG} max={MAX_KG} unit="kg" />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Height</Text>
              <Stepper value={height} onChange={setHeight} step={1} min={120} max={220} unit="cm" />
            </View>
            <View style={styles.divider} />
            <Text style={[styles.rowLabel, { marginBottom: 8 }]}>Goal</Text>
            <View style={styles.chips}>
              {GOALS.map((g) => (
                <Chip
                  key={g}
                  label={g}
                  on={goal === g}
                  onPress={() => {
                    selectionHaptic();
                    setGoal(g);
                  }}
                />
              ))}
            </View>
            {showTarget ? (
              <>
                <View style={styles.divider} />
                <View style={styles.row}>
                  <Text style={styles.rowLabel}>Target weight</Text>
                  <Stepper value={target} onChange={setTarget} min={MIN_KG} max={MAX_KG} unit="kg" />
                </View>
              </>
            ) : null}
          </View>
        </Section>

        <Section n={5} title="Outside workouts, you're…">
          <View style={styles.segment}>
            {ACTIVITY.map((a) => {
              const on = activity === a.id;
              return (
                <Pressable
                  key={a.id}
                  onPress={() => {
                    selectionHaptic();
                    setActivity(a.id);
                  }}
                  style={[styles.seg, on && styles.segOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                >
                  <Text style={[styles.segTitle, on && { color: colors.primary }]}>{a.label}</Text>
                  <Text style={styles.segSub}>{a.sub}</Text>
                </Pressable>
              );
            })}
          </View>
          {showErrors && !activity ? <Text style={styles.err}>Pick one</Text> : null}
        </Section>

        <Section n={6} title="Anything you avoid?">
          <View style={styles.chips}>
            {AVOID.map((a) => (
              <Chip key={a.id} label={a.label} on={avoid.includes(a.id)} onPress={() => toggleAvoid(a.id)} />
            ))}
          </View>
        </Section>

        <Section n={7} title="Meals a day">
          <View style={styles.chips}>
            {MEALS.map((m) => (
              <Chip
                key={m}
                label={String(m)}
                on={meals === m}
                onPress={() => {
                  selectionHaptic();
                  setMeals(m);
                }}
              />
            ))}
          </View>
        </Section>

        <View style={styles.privacy}>
          <Ionicons name="lock-closed" size={ms(13)} color={colors.textMuted} />
          <Text style={styles.privacyText}>Stays on your phone. Used only to personalise your plan.</Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={[styles.cta, missing.length > 0 && styles.ctaSoft]}
          onPress={submit}
          disabled={busy}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Text style={styles.ctaText}>
                {missing.length ? `${missing.length} left · Continue` : "See my Pro plan"}
              </Text>
              <Ionicons name="arrow-forward" size={ms(18)} color="#FFFFFF" />
            </>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 8 },
  iconBtn: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(18),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(18), color: colors.text },
  subtitle: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textMuted },
  progressTrack: { height: 4, backgroundColor: colors.track, marginHorizontal: 16, borderRadius: 2, overflow: "hidden" },
  progressFill: { height: 4, backgroundColor: colors.primary, borderRadius: 2 },
  content: { padding: 16, paddingBottom: ms(110) },

  section: { marginBottom: 20 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  num: {
    width: ms(24),
    height: ms(24),
    borderRadius: ms(12),
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  numText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(12), color: colors.primary },
  sectionTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text },
  sectionSub: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted },
  prefilled: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#00B8941A",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  prefilledText: { fontFamily: "OpenSans_700Bold", fontSize: ms(10.5), color: colors.success },

  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  regions: { gap: 6, paddingBottom: 10 },
  region: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.hairline },
  regionOn: { backgroundColor: colors.text, borderColor: colors.text },
  regionText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textMuted },
  regionTextOn: { color: colors.screen },
  picked: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.primary, marginTop: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  chipEmoji: { fontSize: ms(14) },
  chipText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.text },
  chipTextOn: { color: colors.primary, fontFamily: "OpenSans_700Bold" },

  cards: { gap: 8 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  cardOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  cardIcon: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(11),
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  cardIconOn: { backgroundColor: colors.primary },
  cardTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text },
  cardSub: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted, marginTop: 1 },

  box: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowLabel: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(14), color: colors.text },
  divider: { height: 1, backgroundColor: colors.hairline, marginVertical: 12 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: {
    width: ms(32),
    height: ms(32),
    borderRadius: ms(16),
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: { minWidth: ms(70), textAlign: "center", fontFamily: "OpenSans_800ExtraBold", fontSize: ms(16), color: colors.text },
  stepUnit: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textMuted },

  segment: { flexDirection: "row", gap: 8 },
  seg: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  segOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  segTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(12.5), color: colors.text, textAlign: "center" },
  segSub: { fontFamily: "OpenSans_400Regular", fontSize: ms(11), color: colors.textMuted, marginTop: 2, textAlign: "center" },

  err: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.error, marginTop: 6 },
  privacy: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 4 },
  privacyText: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: colors.textMuted },

  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    paddingBottom: 22,
    backgroundColor: colors.screen,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  cta: {
    height: ms(52),
    borderRadius: 16,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaSoft: { opacity: 0.75 },
  ctaText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(16), color: "#FFFFFF" },
});

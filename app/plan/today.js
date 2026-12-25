import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "../../constants/colors";
import {
  clearEatenToday,
  CUISINES,
  eatenToday,
  eatenTotals,
  eatLess,
  eatMore,
  focusNutrients,
  getCuisine,
  getDietPref,
  markPlanSeen,
  mealsFor,
  nutrientSource,
  PLAN_DISCLAIMER,
  rulesFor,
  setCuisine,
  setDietPref,
  setEaten,
  suggestCuisine,
} from "../../constants/dietPlan";
import { selectionHaptic, successHaptic, tapHaptic } from "../../constants/haptics";
import { getHomeSnapshot, peekHomeSnapshot } from "../../constants/homeSnapshot";
import { isProActive, onProChange, openPro } from "../../constants/pro";
import { buildTodayPlan, refreshWidgetPlan, startTodayWorkout, trackAllMealsEaten, trackPlanAction } from "../../constants/todayPlan";
import { scaling } from "../../constants/useScaling";
import { useUser } from "../../constants/UserContext";
import { calculateWaterGoal } from "../../constants/waterReminder";

const ms = (n) => scaling().moderateScale(n);
const GREEN = "#10B981";
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("en-IN");
const OPTION_LABELS = ["Today's pick", "Option 2", "Option 3"];

/**
 * Today's plan (Push Daily Pro): today's workout and a friendly meal plan
 * sized to the user's calories, with Veg and Non-veg options for every meal.
 * Opened from the morning notification, the once-a-day pop-up and Profile.
 * Free users see what it includes and the way to Pro, never the plan.
 */
export default function TodayPlanScreen() {
  const router = useRouter();
  const { source = "unknown", b: widgetMessage } = useLocalSearchParams();
  const { user } = useUser() || {};
  const [pro, setPro] = useState(isProActive);
  const [plan, setPlan] = useState(null);
  const [diet, setDiet] = useState(getDietPref);
  const [picked, setPicked] = useState({}); // { [mealId]: option index }
  const [eaten, setEatenState] = useState(eatenToday);
  // Food style: asked once (pre-selected from the phone's region), then kept.
  const [cuisine, setCuisineState] = useState(() => getCuisine());
  const [suggested] = useState(suggestCuisine);

  useEffect(() => onProChange((s) => setPro(!!s.active)), []);
  useEffect(() => {
    trackPlanAction("Today Plan Viewed", { source: String(source), pro, ...(widgetMessage ? { widget_message: String(widgetMessage) } : {}) });
    // Free users opening it from the widget: Pro has ended; take the plan off.
    if (!pro) refreshWidgetPlan(user);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pro || !user) return;
    let alive = true;
    markPlanSeen();
    (async () => {
      const snap = peekHomeSnapshot() || (await getHomeSnapshot()).snapshot;
      const p = await buildTodayPlan(user, snap);
      if (alive) setPlan(p);
      refreshWidgetPlan(user, p);
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [pro, user]);

  // Keeps the home-screen widget in step with what's on screen (after a tick,
  // or a diet / food style change). Storage is already written by then.
  const syncWidget = (c = cuisine || suggested) => {
    if (plan) refreshWidgetPlan(user, { ...plan, meals: mealsFor(plan.targets, { workoutDay: plan.workoutDay, cuisine: c }) });
  };
  // What the user sees for a meal: their option on the current tab.
  const optionOf = (mealId, option) => {
    const m = mealsFor(plan.targets, { workoutDay: plan.workoutDay, cuisine: cuisine || suggested }).meals.find((x) => x.id === mealId);
    return (diet === "veg" ? m?.veg : m?.nonveg)?.[option] || null;
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  if (!pro) return <Locked onClose={close} onPro={() => openPro(router, "today_plan")} />;

  if (!plan) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.loading}>Making today&apos;s plan…</Text>
      </SafeAreaView>
    );
  }

  return (
    <PlanBody
      plan={plan}
      cuisine={cuisine || suggested}
      askCuisine={!cuisine}
      onCuisine={(c) => {
        selectionHaptic();
        setCuisine(c);
        setCuisineState(c);
        setPicked({});
        setEatenState(clearEatenToday());
        trackPlanAction("Today Plan Cuisine Chosen", { cuisine: c, suggested, changed: !!cuisine, previous: cuisine || null });
        syncWidget(c);
      }}
      user={user}
      diet={diet}
      onDiet={(d) => {
        selectionHaptic();
        setDiet(d);
        setDietPref(d);
        trackPlanAction("Today Plan Diet Switched", { diet: d });
        syncWidget();
      }}
      picked={picked}
      onPick={(mealId, i) => {
        selectionHaptic();
        setPicked((p) => ({ ...p, [mealId]: i }));
        trackPlanAction("Today Plan Option Switched", { meal: mealId, option: i + 1, option_title: optionOf(mealId, i)?.title || null });
      }}
      eaten={eaten}
      onEaten={(mealId, option) => {
        const already = eaten[mealId] && eaten[mealId].diet === diet && eaten[mealId].option === option;
        if (!already) successHaptic();
        else tapHaptic();
        const next = setEaten(mealId, already ? null : { diet, option });
        setEatenState(next);
        const o = optionOf(mealId, option);
        const count = Object.keys(next).filter((k) => next[k]).length;
        // "Meal Eaten" for a tick, "Meal Unmarked" for taking it back.
        trackPlanAction(already ? "Today Plan Meal Unmarked" : "Today Plan Meal Eaten", {
          meal: mealId,
          option: option + 1,
          option_title: o?.title || null,
          kcal: o?.kcal ?? null,
          protein: o?.protein ?? null,
          meals_eaten_today: count,
          workout_done_today: plan.workout?.kind === "done",
        });
        if (!already) trackAllMealsEaten(count);
        syncWidget();
      }}
      onClose={close}
      onStart={() => startTodayWorkout(plan.workout, "today_plan_screen")}
      onAsk={() => {
        tapHaptic();
        trackPlanAction("Today Plan Ask Jack", {});
        const t = plan.targets;
        router.push({
          pathname: "/trainer/chat",
          params: {
            prefill: `My diet plan today is about ${fmt(t.target)} kcal with ${t.protein} g protein (${diet === "veg" ? "vegetarian" : "non-vegetarian"}, ${(getCuisine() || suggested) === "intl" ? "international" : "Indian"} food). Can you suggest a swap for one of my meals?`,
          },
        });
      }}
    />
  );
}

function PlanBody({ plan, user, cuisine, askCuisine, onCuisine, diet, onDiet, picked, onPick, eaten, onEaten, onClose, onStart, onAsk }) {
  const { targets: t, workout } = plan;
  const meals = useMemo(() => mealsFor(t, { workoutDay: plan.workoutDay, cuisine }), [t, plan.workoutDay, cuisine]);
  const [changing, setChanging] = useState(false);
  const done = useMemo(() => eatenTotals(meals, eaten), [meals, eaten]);
  const water = calculateWaterGoal(plan.profile.weight, user?.height).glasses;
  const goalLabel = { "weight-loss": "Lose weight", muscle: "Build muscle", flexibility: "Stay flexible", fitness: "Get fitter" }[t.goal];
  const diffLabel = t.diff < 0 ? `${fmt(-t.diff)} kcal below maintenance` : t.diff > 0 ? `${fmt(t.diff)} kcal above maintenance` : "At maintenance";
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: ms(40) }} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={["#FF8A4C", "#FF6B35", "#E8551F"]} style={styles.hero}>
          <SafeAreaView edges={["top"]}>
            <View style={styles.heroTop}>
              <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
                <Ionicons name="arrow-back" size={ms(22)} color="#FFFFFF" />
              </Pressable>
              <View style={styles.proPill}>
                <Ionicons name="diamond" size={ms(11)} color={colors.primary} />
                <Text style={styles.proPillText}>PRO</Text>
              </View>
            </View>
            <Text style={styles.heroDate}>{today}</Text>
            <Text style={styles.heroTitle}>Your plan for today</Text>
            <Text style={styles.heroSub}>Goal: {goalLabel} · Follow it most days, not perfectly.</Text>
          </SafeAreaView>
        </LinearGradient>

        {/* ── Workout ── */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>TODAY&apos;S WORKOUT</Text>
          <View style={styles.row}>
            <View style={[styles.iconBubble, { backgroundColor: workout.kind === "done" ? GREEN + "22" : colors.primary + "1F" }]}>
              <Ionicons
                name={workout.kind === "done" ? "checkmark-circle" : workout.kind === "rest" ? "bed" : "barbell"}
                size={ms(20)}
                color={workout.kind === "done" ? GREEN : colors.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{workout.title}</Text>
              <Text style={styles.cardSub}>{workout.sub}</Text>
            </View>
          </View>
          {workout.start && workout.kind !== "done" ? (
            <Pressable onPress={onStart} style={({ pressed }) => [styles.cta, pressed && styles.pressed]} accessibilityRole="button">
              <Ionicons name="play" size={ms(15)} color="#FFFFFF" />
              <Text style={styles.ctaText}>{workout.kind === "rest" ? "Open my plan" : "Start workout"}</Text>
            </Pressable>
          ) : null}
        </View>

        {/* ── Calories & macros ── */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>TODAY&apos;S TARGET</Text>
          <View style={styles.kcalRow}>
            <View>
              <Text style={styles.kcalBig}>
                {fmt(t.target)} <Text style={styles.kcalUnit}>kcal</Text>
              </Text>
              <Text style={styles.cardSub}>{diffLabel}</Text>
            </View>
            <View style={styles.maint}>
              <Text style={styles.maintNum}>{fmt(t.maintenance)}</Text>
              <Text style={styles.maintLabel}>maintenance</Text>
            </View>
          </View>
          {t.note ? (
            <View style={styles.note}>
              <Ionicons name="information-circle" size={ms(16)} color="#2563EB" />
              <Text style={styles.noteText}>{t.note}</Text>
            </View>
          ) : null}
          <Macro label="Calories eaten" value={done.kcal} goal={t.target} unit="kcal" color={colors.primary} />
          <Macro label="Protein" value={done.protein} goal={t.protein} unit="g" color="#8B5CF6" />
          <Macro label="Carbs" value={done.carbs} goal={t.carbs} unit="g" color="#F59E0B" />
          <Macro label="Fat" value={done.fat} goal={t.fat} unit="g" color="#EC4899" />
          <Macro label="Fibre" value={done.fibre} goal={t.fibre} unit="g" color={GREEN} />
          <View style={styles.mini}>
            <MiniStat icon="water" color="#0EA5E9" value={`${water} glasses`} label="water" />
            <MiniStat icon="walk" color={GREEN} value="7,000+" label="steps" />
            <MiniStat icon="moon" color="#6366F1" value="7–8 h" label="sleep" />
          </View>
          <Text style={styles.tiny}>Tick meals below as you eat them. Numbers are estimates.</Text>
        </View>

        {/* ── 28 days ── */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>YOUR 28 DAYS</Text>
          <View style={styles.row}>
            <View style={[styles.iconBubble, { backgroundColor: "#6366F11F" }]}>
              <Ionicons name="trending-down" size={ms(20)} color="#6366F1" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t.outlook.title}</Text>
              <Text style={styles.cardSub}>{t.outlook.text}</Text>
            </View>
          </View>
          <Text style={styles.tiny}>Log your weight every week: the plan updates its numbers from your latest weight.</Text>
        </View>

        {/* ── Meals ── */}
        {askCuisine || changing ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>WHAT DO YOU USUALLY EAT?</Text>
            <Text style={styles.cardSub}>We&apos;ll suggest meals you can find and cook easily. You can change this any time.</Text>
            {Object.entries(CUISINES).map(([id, c]) => (
              <Pressable
                key={id}
                onPress={() => {
                  setChanging(false);
                  onCuisine(id);
                }}
                style={({ pressed }) => [styles.cuisine, id === cuisine && styles.cuisineOn, pressed && styles.pressed]}
                accessibilityRole="radio"
                accessibilityState={{ checked: id === cuisine }}
              >
                <Text style={styles.cuisineFlag}>{c.flag}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.ruleTitle}>{c.label}</Text>
                  <Text style={styles.cardSub}>{c.sub}</Text>
                </View>
                <Ionicons name={id === cuisine ? "radio-button-on" : "radio-button-off"} size={ms(20)} color={colors.primary} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Pressable onPress={() => setChanging(true)} style={styles.styleRow} accessibilityRole="button">
            <Text style={styles.styleText}>
              {CUISINES[cuisine]?.flag} {CUISINES[cuisine]?.label}
            </Text>
            <Text style={styles.styleChange}>Change</Text>
          </Pressable>
        )}
        <View style={styles.tabs}>
          {[
            ["veg", "🥗 Veg"],
            ["nonveg", "🍗 Non-veg"],
          ].map(([id, label]) => (
            <Pressable
              key={id}
              onPress={() => onDiet(id)}
              style={[styles.tab, diet === id && styles.tabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: diet === id }}
            >
              <Text style={[styles.tabText, diet === id && styles.tabTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {meals.pre ? (
          <View style={[styles.card, styles.preCard]}>
            <View style={styles.mealHead}>
              <Ionicons name="flash" size={ms(16)} color="#F59E0B" />
              <Text style={styles.mealTitle}>{meals.pre.title}</Text>
              <Text style={styles.mealTime}>{meals.pre.time}</Text>
            </View>
            <Text style={styles.items}>{meals.pre.items.map((i) => i.label).join(" · ")}</Text>
            <Text style={styles.optMeta}>≈ {fmt(meals.pre.kcal)} kcal · quick energy, easy on the stomach</Text>
          </View>
        ) : null}

        {meals.meals.map((m) => {
          const i = picked[m.id] ?? 0;
          const o = m[diet][i];
          const ate = eaten[m.id];
          const isAte = ate && ate.diet === diet && ate.option === i;
          return (
            <View key={m.id} style={styles.card}>
              <View style={styles.mealHead}>
                <Ionicons name={m.icon} size={ms(16)} color={colors.primary} />
                <Text style={styles.mealTitle}>{m.title}</Text>
                <Text style={styles.mealTime}>{m.time}</Text>
              </View>
              <View style={styles.chips}>
                {m[diet].map((_, k) => (
                  <Pressable key={k} onPress={() => onPick(m.id, k)} style={[styles.chip, k === i && styles.chipOn]} accessibilityRole="button">
                    <Text style={[styles.chipText, k === i && styles.chipTextOn]}>{OPTION_LABELS[k]}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.optTitle}>{o.title}</Text>
              {o.items.map((it) => (
                <View key={it.key} style={styles.itemRow}>
                  <View style={styles.dot} />
                  <Text style={styles.itemText}>{it.label}</Text>
                </View>
              ))}
              <Text style={styles.optMeta}>
                ≈ {fmt(o.kcal)} kcal · {o.protein} g protein · {o.carbs} g carbs · {o.fat} g fat
              </Text>
              <Pressable
                onPress={() => onEaten(m.id, i)}
                style={({ pressed }) => [styles.ate, isAte && styles.ateOn, pressed && styles.pressed]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !!isAte }}
              >
                <Ionicons name={isAte ? "checkmark-circle" : "ellipse-outline"} size={ms(18)} color={isAte ? "#FFFFFF" : GREEN} />
                <Text style={[styles.ateText, isAte && { color: "#FFFFFF" }]}>{isAte ? "Eaten" : "I ate this"}</Text>
              </Pressable>
            </View>
          );
        })}

        <Pressable onPress={onAsk} style={({ pressed }) => [styles.ask, pressed && styles.pressed]} accessibilityRole="button">
          <Ionicons name="chatbubbles" size={ms(18)} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.askTitle}>Want something else?</Text>
            <Text style={styles.cardSub}>Ask Jack for a swap that fits today&apos;s numbers.</Text>
          </View>
          <Ionicons name="chevron-forward" size={ms(16)} color={colors.textLight} />
        </Pressable>

        {/* ── Eat more / less ── */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>WHAT TO EAT</Text>
          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.colHead, { color: GREEN }]}>✓ Enjoy more</Text>
              {eatMore(t.goal, cuisine).map((x) => (
                <Text key={x} style={styles.colItem}>
                  • {x}
                </Text>
              ))}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.colHead, { color: "#E11D48" }]}>✕ Go easy on</Text>
              {eatLess(t.goal, cuisine).map((x) => (
                <Text key={x} style={styles.colItem}>
                  • {x}
                </Text>
              ))}
            </View>
          </View>
        </View>

        {/* ── Friendly rules ── */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>KEEP IT EASY</Text>
          {rulesFor(cuisine).map(([icon, title, text]) => (
            <View key={title} style={[styles.row, { marginTop: ms(10) }]}>
              <View style={[styles.iconBubble, styles.smallBubble]}>
                <Ionicons name={icon} size={ms(15)} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.ruleTitle}>{title}</Text>
                <Text style={styles.cardSub}>{text}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* ── Micronutrients ── */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>DON&apos;T FORGET (DAILY NEEDS)</Text>
          {focusNutrients(user?.gender, cuisine).map((n) => (
            <View key={n.name} style={styles.nutr}>
              <Text style={styles.nutrName}>
                {n.name} <Text style={styles.nutrAmt}>· {n.amount}</Text>
              </Text>
              <Text style={styles.cardSub}>{n.from}</Text>
            </View>
          ))}
          <Text style={styles.tiny}>{nutrientSource(cuisine)}</Text>
        </View>

        <Text style={styles.disclaimer}>{PLAN_DISCLAIMER}</Text>
      </ScrollView>
    </View>
  );
}

function Macro({ label, value, goal, unit, color }) {
  const pct = goal > 0 ? Math.min(1, value / goal) : 0;
  return (
    <View style={styles.macro}>
      <View style={styles.macroHead}>
        <Text style={styles.macroLabel}>{label}</Text>
        <Text style={styles.macroVal}>
          {fmt(value)} / {fmt(goal)} {unit}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.max(pct * 100, value > 0 ? 3 : 0)}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

function MiniStat({ icon, color, value, label }) {
  return (
    <View style={styles.miniStat}>
      <Ionicons name={icon} size={ms(16)} color={color} />
      <Text style={styles.miniVal}>{value}</Text>
      <Text style={styles.miniLabel}>{label}</Text>
    </View>
  );
}

const LOCKED_PERKS = [
  ["barbell", "Today's workout, picked for you"],
  ["restaurant", "Breakfast, lunch, snack & dinner sized to your calories"],
  ["leaf", "Veg and non-veg options for every meal"],
  ["pie-chart", "Maintenance calories, protein, carbs & fat"],
  ["trending-down", "Your 28-day outlook"],
  ["notifications", "A morning reminder with your plan"],
];

function Locked({ onClose, onPro }) {
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.lockTop}>
        <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={ms(22)} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.lockBody}>
        <View style={styles.lockBadge}>
          <Ionicons name="restaurant" size={ms(30)} color="#FFFFFF" />
        </View>
        <Text style={styles.lockTitle}>Today&apos;s plan is a Pro feature</Text>
        <Text style={styles.lockSub}>A friendly daily plan: your workout and what to eat, made from your profile.</Text>
        {LOCKED_PERKS.map(([icon, label]) => (
          <View key={label} style={styles.lockPerk}>
            <Ionicons name={icon} size={ms(16)} color={colors.primary} />
            <Text style={styles.lockPerkText}>{label}</Text>
          </View>
        ))}
        <Pressable
          onPress={onPro}
          style={({ pressed }) => [styles.cta, { alignSelf: "stretch" }, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Ionicons name="diamond" size={ms(15)} color="#FFFFFF" />
          <Text style={styles.ctaText}>See Pro plans</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  center: { alignItems: "center", justifyContent: "center" },
  loading: { marginTop: 10, fontFamily: "OpenSans_600SemiBold", color: colors.textLight },
  hero: { paddingHorizontal: ms(18), paddingBottom: ms(22), borderBottomLeftRadius: ms(24), borderBottomRightRadius: ms(24) },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: ms(8) },
  proPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  proPillText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10.5), color: colors.primary, letterSpacing: 1 },
  heroDate: { marginTop: ms(14), fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: "#FFFFFFD9" },
  heroTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(24), color: "#FFFFFF", marginTop: 2 },
  heroSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: "#FFFFFFE6", marginTop: 4 },
  card: {
    backgroundColor: colors.card,
    marginHorizontal: ms(14),
    marginTop: ms(12),
    borderRadius: ms(18),
    padding: ms(14),
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardLabel: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10.5), color: colors.textLight, letterSpacing: 1, marginBottom: ms(8) },
  row: { flexDirection: "row", alignItems: "center", gap: ms(12) },
  iconBubble: { width: ms(40), height: ms(40), borderRadius: ms(20), alignItems: "center", justifyContent: "center" },
  smallBubble: { width: ms(30), height: ms(30), borderRadius: ms(15), backgroundColor: colors.primary + "1A" },
  cardTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15), color: colors.text },
  cardSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: colors.textLight, lineHeight: ms(18), marginTop: 2 },
  cta: {
    marginTop: ms(12),
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: ms(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  ctaText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14), color: "#FFFFFF" },
  pressed: { opacity: 0.85 },
  kcalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  kcalBig: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(30), color: colors.text },
  kcalUnit: { fontSize: ms(14), color: colors.textLight },
  maint: { alignItems: "center", backgroundColor: colors.primary + "14", borderRadius: ms(12), paddingHorizontal: ms(12), paddingVertical: ms(8) },
  maintNum: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15), color: colors.text },
  maintLabel: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(10.5), color: colors.textLight },
  note: { flexDirection: "row", gap: 6, backgroundColor: "#EFF6FF", borderRadius: ms(10), padding: ms(9), marginTop: ms(10) },
  noteText: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: "#1E3A8A", lineHeight: ms(17) },
  macro: { marginTop: ms(10) },
  macroHead: { flexDirection: "row", justifyContent: "space-between" },
  macroLabel: { fontFamily: "OpenSans_700Bold", fontSize: ms(12.5), color: colors.text },
  macroVal: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textLight },
  track: { height: ms(7), borderRadius: ms(4), backgroundColor: colors.track, marginTop: 4, overflow: "hidden" },
  fill: { height: "100%", borderRadius: ms(4) },
  mini: { flexDirection: "row", marginTop: ms(14), gap: ms(8) },
  miniStat: { flex: 1, alignItems: "center", backgroundColor: colors.surface, borderRadius: ms(12), paddingVertical: ms(8) },
  miniVal: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(12.5), color: colors.text, marginTop: 2 },
  miniLabel: { fontFamily: "OpenSans_500Medium", fontSize: ms(10.5), color: colors.textLight },
  tiny: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textLight, marginTop: ms(10) },
  cuisine: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(12),
    borderWidth: 1.5,
    borderColor: colors.track,
    borderRadius: ms(14),
    padding: ms(12),
    marginTop: ms(10),
  },
  cuisineOn: { borderColor: colors.primary, backgroundColor: colors.primary + "0D" },
  cuisineFlag: { fontSize: ms(24) },
  styleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginHorizontal: ms(18), marginTop: ms(18) },
  styleText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.text },
  styleChange: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(13), color: colors.primary },
  tabs: { flexDirection: "row", marginHorizontal: ms(14), marginTop: ms(10), backgroundColor: colors.track, borderRadius: 999, padding: 3 },
  tab: { flex: 1, alignItems: "center", paddingVertical: ms(9), borderRadius: 999 },
  tabOn: { backgroundColor: colors.card },
  tabText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13.5), color: colors.textLight },
  tabTextOn: { color: colors.text, fontFamily: "OpenSans_800ExtraBold" },
  preCard: { borderWidth: 1.5, borderColor: "#F59E0B55" },
  mealHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  mealTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15), color: colors.text, flex: 1 },
  mealTime: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11.5), color: colors.textLight },
  chips: { flexDirection: "row", gap: 6, marginTop: ms(10) },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.track, paddingHorizontal: ms(10), paddingVertical: ms(5) },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: "OpenSans_700Bold", fontSize: ms(11.5), color: colors.textLight },
  chipTextOn: { color: "#FFFFFF" },
  optTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14), color: colors.text, marginTop: ms(10), marginBottom: 4 },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.primary },
  itemText: { fontFamily: "OpenSans_500Medium", fontSize: ms(13), color: colors.text, flex: 1 },
  items: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.text, marginTop: ms(8) },
  optMeta: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11.5), color: colors.textLight, marginTop: ms(8) },
  ate: {
    marginTop: ms(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: GREEN,
    paddingVertical: ms(8),
  },
  ateOn: { backgroundColor: GREEN },
  ateText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(13), color: GREEN },
  ask: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(12),
    marginHorizontal: ms(14),
    marginTop: ms(12),
    borderRadius: ms(18),
    padding: ms(14),
    borderWidth: 1.5,
    borderColor: colors.primary + "55",
    backgroundColor: colors.primary + "0D",
  },
  askTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14), color: colors.text },
  twoCol: { flexDirection: "row", gap: ms(12) },
  colHead: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(13), marginBottom: 4 },
  colItem: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.text, lineHeight: ms(17), marginTop: 3 },
  ruleTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(13.5), color: colors.text },
  nutr: { marginTop: ms(8) },
  nutrName: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(13.5), color: colors.text },
  nutrAmt: { fontFamily: "OpenSans_600SemiBold", color: colors.primary },
  disclaimer: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(11),
    color: colors.textLight,
    lineHeight: ms(16),
    marginHorizontal: ms(18),
    marginTop: ms(16),
  },
  lockTop: { paddingHorizontal: ms(16), paddingTop: ms(8) },
  lockBody: { alignItems: "center", padding: ms(24) },
  lockBadge: { width: ms(68), height: ms(68), borderRadius: ms(34), backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  lockTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(21), color: colors.text, marginTop: ms(16), textAlign: "center" },
  lockSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(13.5), color: colors.textLight, marginTop: 6, textAlign: "center", marginBottom: ms(14) },
  lockPerk: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch", paddingVertical: ms(6) },
  lockPerkText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13.5), color: colors.text, flex: 1 },
});

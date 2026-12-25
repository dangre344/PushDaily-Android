import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused } from "@react-navigation/native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { memo, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Dimensions,
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import CustomWorkoutIcon from "../../components/discover/CustomWorkoutIcon";
import { colors, isDark } from "../../constants/colors";
import {
  CUSTOM_LEVEL,
  deleteCustomWorkout,
  estimateMinutes,
  getCustomWorkouts,
  MAX_CUSTOM_WORKOUTS,
  onCustomWorkoutsChange,
} from "../../constants/customWorkouts";
import { getProgram, planMeta, programLocked } from "../../constants/programs";
import { getSections, listingParams, planForLevel, search } from "../../constants/discover";
import { selectionHaptic, tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { isProActive, onProChange } from "../../constants/pro";
import { hasAccess, isProPlan } from "../../constants/proAccess";
import ProgramJourneySheet from "../../components/program/ProgramJourneySheet";
import PosterShade, { posterShadow } from "../../components/discover/PosterShade";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const TAB_BAR_SPACE = ms(100);
// Posters are 1200 x 593; cards keep that ratio so nothing is cropped.
const POSTER_RATIO = 1200 / 593;
const CARD_W = Math.min(Math.round(Dimensions.get("window").width * 0.74), 380);
// Portrait 4:5 cards in the sections: about 2.3 visible per row.
const TALL_W = Math.min(Math.round((Dimensions.get("window").width - 16 - 24) / 2.3), 200);
const TALL_RATIO = 4 / 5;
const GAP = 12;

// My workouts: each saved workout gets its own colour. Ids are handed out
// one after another, so consecutive workouts never share a colour (10 before
// any repeat) and a card keeps its colour when others are edited or deleted.
const MY_COLORS = [
  { light: "#FFF1E8", accent: "#EA580C" },
  { light: "#EAF2FF", accent: "#2563EB" },
  { light: "#E9FBF3", accent: "#059669" },
  { light: "#F3EEFF", accent: "#7C3AED" },
  { light: "#FDEEF6", accent: "#DB2777" },
  { light: "#FFF8E1", accent: "#D97706" },
  { light: "#E6FAFD", accent: "#0891B2" },
  { light: "#FDEDED", accent: "#DC2626" },
  { light: "#F1FBE4", accent: "#65A30D" },
  { light: "#EDF0F5", accent: "#475569" },
];
const myColor = (id) => {
  const c = MY_COLORS[Math.abs(Number(id) || 0) % MY_COLORS.length];
  return { bg: isDark ? c.accent + "2E" : c.light, accent: c.accent };
};

const LEVEL_COLOR = { Beginner: "#00B894", Intermediate: "#F59E0B", Advanced: "#EF4444" };

const range = (a) => (Math.min(...a) === Math.max(...a) ? `${a[0]}` : `${Math.min(...a)}–${Math.max(...a)}`);
const metaOf = (item) =>
  item.kind === "plan"
    ? planMeta(item)
    : item.kind === "session"
    ? `${item.minutes} min · ${item.workoutList.length} moves`
    : `${item.plans.length > 1 ? `${item.plans.length} levels · ` : ""}${range(item.plans.map((p) => p.minutes))} min`;

// ── Browse: one poster card ─────────────────────────────────────────────────
// Small status under a Pro session: locked, or how long a video unlock lasts.
// Nothing for Pro members or free workouts — the lock stays subtle.
// Tag on a card: "Free" (green), "Pro" (orange, locked) or "Ready" (a video
// pass waiting). Nothing for Pro members on Pro sessions.
const TAG = {
  free: { icon: "gift", color: "#047857", bg: "#ECFDF5" },
  pro: { icon: "lock-closed", color: colors.primary, bg: colors.primarySoft },
  ready: { icon: "play-circle", color: "#0369A1", bg: "#E0F2FE" },
  trending: { icon: "flame", color: "#FFFFFF", bg: "#E11D48" },
};
const LockTag = ({ lock }) => {
  if (!lock) return null;
  const t = TAG[lock.kind];
  return (
    <View style={[styles.lockTag, { backgroundColor: t.bg }]}>
      <Ionicons name={t.icon} size={ms(11)} color={t.color} />
      <Text style={[styles.lockText, { color: t.color }]}>{lock.label}</Text>
    </View>
  );
};

const PosterCard = memo(function PosterCard({ item, onOpen, lock, sectionId, index }) {
  // Portrait art when there is some; otherwise the wide poster fitted inside.
  const tall = item.tallImg || null;
  return (
    <Pressable
      style={({ pressed }) => [styles.tallCard, pressed && styles.pressed]}
      onPress={() => onOpen(item, "section", { section: sectionId, position: index + 1 })}
      accessibilityRole="button"
      accessibilityLabel={`${item.bodyPart}, ${metaOf(item)}`}
    >
      <View style={styles.tallBox}>
        <View style={styles.tallClip}>
          <Image
            source={tall || item.img}
            style={StyleSheet.absoluteFill}
            contentFit={tall ? "cover" : "contain"}
            transition={150}
          />
          {tall ? <PosterShade /> : null}
        </View>
        {lock ? (
          <View style={styles.tagOver}>
            <LockTag lock={lock} />
          </View>
        ) : null}
      </View>
      <Text style={styles.tallTitle} numberOfLines={1}>
        {item.bodyPart}
      </Text>
      <Text style={styles.tallSub} numberOfLines={1}>
        {metaOf(item)}
      </Text>
    </Pressable>
  );
});

function Section({ section, onOpen, lockOf, tick, first, onSeeAll }) {
  return (
    <View style={[styles.section, first && styles.sectionFirst]}>
      {first ? null : <View style={styles.sectionRule} />}
      <View style={styles.sectionHead}>
        <View style={[styles.sectionIcon, { backgroundColor: section.color + "1F" }]}>
          <Ionicons name={section.icon} size={ms(16)} color={section.color} />
        </View>
        <Text style={[styles.sectionTitle, { flex: 1 }]} numberOfLines={1}>
          {section.title}
        </Text>
        <Pressable onPress={() => onSeeAll(section)} hitSlop={8} style={styles.seeAll} accessibilityRole="button">
          <Text style={styles.seeAllText}>See all</Text>
          <Ionicons name="chevron-forward" size={ms(14)} color={colors.primary} />
        </Pressable>
      </View>
      <FlatList
        data={section.items}
        horizontal
        keyExtractor={(it) => it.key || it.bodyPart}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        snapToInterval={TALL_W + GAP}
        decelerationRate="fast"
        extraData={tick}
        renderItem={({ item, index }) => (
          <PosterCard item={item} onOpen={onOpen} lock={lockOf(item)} sectionId={section.id} index={index} />
        )}
      />
    </View>
  );
}

// ── Trending: the Pro programs, one wide card each, swiped sideways ─────────
// For Pro members (or during Pro's free trial). Videos never unlock them;
// without Pro a tap opens the program's journey sheet.
const FEATURED = ["fatloss", "sculpt"];
const FEATURED_GAP = 12;
// Narrower than the screen, so the next card peeks in.
const FEATURED_W = Math.min(Dimensions.get("window").width - 56, 420);
const TRENDING = { kind: "trending", label: "Trending" };

function FeaturedPlans({ onOpen }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={FEATURED_W + FEATURED_GAP}
      decelerationRate="fast"
      contentContainerStyle={styles.featuredRow}
    >
      {FEATURED.map((key) => (
        <FeaturedPlan key={key} planKey={key} onOpen={onOpen} />
      ))}
    </ScrollView>
  );
}

function FeaturedPlan({ planKey, onOpen }) {
  const item = { kind: "plan", key: planKey };
  const prog = getProgram(planKey);
  if (!prog) return null;
  const meta = programLocked(planKey) ? "See the journey" : planMeta(item);
  return (
    <Pressable
      onPress={() => onOpen(item, "featured")}
      style={({ pressed }) => [styles.featured, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Trending: ${prog.title}. ${prog.headline}. ${meta}`}
    >
      <LinearGradient colors={prog.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.featuredIn}>
        <View style={styles.featuredText}>
          <View style={styles.trendPill}>
            <Ionicons name="flame" size={ms(12)} color={prog.color} />
            <Text style={[styles.trendText, { color: prog.color }]}>TRENDING</Text>
          </View>
          <Text style={styles.featuredTitle} numberOfLines={1} adjustsFontSizeToFit>
            {prog.title}
          </Text>
          <Text style={styles.featuredSub} numberOfLines={2}>
            {prog.headline} · {prog.minutesLabel}
          </Text>
          <View style={styles.featuredCta}>
            <Text style={[styles.featuredCtaText, { color: prog.gradient[1] }]} numberOfLines={1}>
              {meta}
            </Text>
            <Ionicons name="arrow-forward" size={ms(14)} color={prog.gradient[1]} />
          </View>
        </View>
        <Image source={prog.poster} style={styles.featuredPhoto} contentFit="cover" contentPosition="top" transition={150} />
      </LinearGradient>
    </Pressable>
  );
}

// ── My workouts: "Create" tile + saved custom workouts ──────────────────────
function MyWorkouts({ list, onCreate, onOpen, onMenu }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionRule} />
      <View style={styles.sectionHead}>
        <View style={[styles.sectionIcon, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="create" size={ms(16)} color={colors.primary} />
        </View>
        <Text style={[styles.sectionTitle, { flex: 1 }]} numberOfLines={1}>
          My workouts
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        <Pressable style={({ pressed }) => [styles.createTile, pressed && styles.pressed]} onPress={onCreate}>
          <View style={styles.createIcon}>
            <Ionicons name="add" size={ms(24)} color={colors.primary} />
          </View>
          <Text style={styles.createTitle}>Create</Text>
          <Text style={styles.createSub}>Your own mix</Text>
        </Pressable>
        {list.map((w) => (
          <Pressable
            key={w.workoutId}
            style={({ pressed }) => [styles.myTile, { backgroundColor: myColor(w.workoutId).bg }, pressed && styles.pressed]}
            onPress={() => onOpen(w)}
            onLongPress={() => onMenu(w)}
            delayLongPress={350}
          >
            <View style={styles.myTop}>
              <CustomWorkoutIcon icon={w.icon} size={ms(38)} />
              <Pressable hitSlop={10} onPress={() => onMenu(w)} accessibilityLabel={`Options for ${w.name}`}>
                <Ionicons name="ellipsis-horizontal" size={ms(18)} color={myColor(w.workoutId).accent} />
              </Pressable>
            </View>
            <Text style={[styles.myName, !isDark && { color: myColor(w.workoutId).accent }]} numberOfLines={2}>
              {w.name}
            </Text>
            <Text style={styles.myMeta}>
              {w.items.length} {w.items.length === 1 ? "move" : "moves"} · ~{estimateMinutes(w.items)} min
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// ── Search result rows ──────────────────────────────────────────────────────
const WorkoutRow = memo(function WorkoutRow({ item, onOpen, onOpenLevel }) {
  const program = item.kind === "program";
  return (
    <Pressable
      style={({ pressed }) => [styles.resultRow, pressed && styles.pressed]}
      onPress={() => onOpen(item, "search")}
      accessibilityRole="button"
      accessibilityLabel={item.bodyPart}
    >
      <View style={styles.resultThumb}>
        <Image
          source={item.tallImg || item.img}
          style={StyleSheet.absoluteFill}
          contentFit={item.tallImg || (program && !item.poster) ? "cover" : "contain"}
          contentPosition={item.tallTop ? "top" : "center"}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.resultTitle} numberOfLines={1}>
          {item.bodyPart}
        </Text>
        <Text style={styles.resultSub} numberOfLines={1}>
          {item.kind === "session" ? `${metaOf(item)} · ${item.difficulty}` : metaOf(item)}
        </Text>
        {program && item.plans.length > 1 ? (
          <View style={styles.pills}>
            {item.plans.map((p) => (
              <Pressable
                key={p.level}
                onPress={() => onOpenLevel(p)}
                hitSlop={4}
                style={[styles.pill, { borderColor: (LEVEL_COLOR[p.level] || colors.primary) + "66" }]}
              >
                <View style={[styles.dot, { backgroundColor: LEVEL_COLOR[p.level] || colors.primary }]} />
                <Text style={styles.pillText}>{p.level}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      {program && item.plans.length > 1 ? null : (
        <Ionicons name="chevron-forward" size={ms(18)} color={colors.textMuted} />
      )}
    </Pressable>
  );
});

const ExerciseRow = memo(function ExerciseRow({ ex, plans, onOpen }) {
  const where = [...new Set(plans.map((p) => p.bodyPart))];
  return (
    <Pressable
      style={({ pressed }) => [styles.resultRow, pressed && styles.pressed]}
      onPress={() => onOpen(ex, plans)}
      accessibilityRole="button"
      accessibilityLabel={`${ex.name} exercise`}
    >
      <View style={styles.exThumb}>
        {ex.photo ? <Image source={ex.photo} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.resultTitle} numberOfLines={1}>
          {ex.name}
        </Text>
        <Text style={styles.resultSub} numberOfLines={1}>
          In {where.slice(0, 2).join(", ")}
          {where.length > 2 ? ` +${where.length - 2}` : ""}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={ms(18)} color={colors.textMuted} />
    </Pressable>
  );
});

export default function DiscoverScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { user } = useUser() || {};
  const level = user?.experience || "Beginner";
  const [query, setQuery] = useState("");
  const [journey, setJourney] = useState(null); // { key, via }: a locked Pro plan
  const [custom, setCustom] = useState(getCustomWorkouts);
  const sections = useMemo(() => getSections(), []);
  // Re-render lock tags when Pro changes, after a video unlock, and on focus.
  const [accessTick, setAccessTick] = useState(0);
  useEffect(() => onProChange(() => setAccessTick((t) => t + 1)), []);
  useEffect(() => {
    if (isFocused) setAccessTick((t) => t + 1);
  }, [isFocused]);
  // No Free / Pro / lock tags on cards: a Pro session simply asks for a short
  // video at Start (see workoutlisting).
  const lockOf = (item) => (item.kind === "plan" && FEATURED.includes(item.key) ? TRENDING : null);

  useEffect(() => onCustomWorkoutsChange(() => setCustom(getCustomWorkouts())), []);
  useEffect(() => {
    if (isFocused) setCustom(getCustomWorkouts());
  }, [isFocused]);

  // One "Discover Viewed" per visit to the tab.
  useEffect(() => {
    if (!isFocused) return;
    trackEvent("Discover Viewed", { custom_workouts: getCustomWorkouts().length, pro: isProActive() });
  }, [isFocused]);

  const q = query.trim();
  const results = useMemo(() => search(q), [q]);
  const customHits = useMemo(() => {
    if (!q) return [];
    const k = q.toLowerCase();
    return custom.filter((w) => w.name.toLowerCase().includes(k));
  }, [custom, q]);
  const total = results.workouts.length + results.exercises.length + customHits.length;
  // "abs" names a workout → workouts first. "plank" only names exercises →
  // exercises first, so the thing the user typed is at the top.
  const workoutsFirst = useMemo(() => {
    const k = q.toLowerCase();
    return results.workouts.some((w) => String(w.bodyPart).toLowerCase().includes(k)) || !results.exercises.length;
  }, [q, results]);

  // One search event per pause in typing, not per keystroke.
  useEffect(() => {
    if (q.length < 2) return;
    const t = setTimeout(() => trackEvent("Discover Searched", { query: q.slice(0, 40), results: total }), 900);
    return () => clearTimeout(t);
  }, [q, total]);

  const go = (plan, focus) => {
    Keyboard.dismiss();
    tapHaptic();
    router.push({ pathname: "/workouts/workoutlisting", params: listingParams(plan, focus) });
  };

  // Every card opens its workout; a locked Pro one asks for the videos (or
  // Pro) only when Start is pressed, so people can look inside first.
  const openItem = (item, via, meta = {}) => {
    // Beginner plans have their own day-by-day screen.
    if (item.kind === "plan") {
      Keyboard.dismiss();
      tapHaptic();
      trackEvent("Beginner Plan Opened", { plan: item.key, via, searched: !!q, ...meta });
      if (programLocked(item.key)) setJourney({ key: item.key, via });
      else router.push({ pathname: "/discover/program", params: { key: item.key } });
      return;
    }
    const plan = item.kind === "program" ? planForLevel(item, level) : item;
    trackEvent(item.kind === "session" ? "Pro Session Opened" : "Discover Workout Opened", {
      bodyPart: plan.bodyPart,
      level: plan.level,
      key: item.key || null,
      kind: item.kind,
      pro: isProPlan(item),
      locked: !hasAccess(item),
      via,
      searched: !!q,
      ...meta,
    });
    go(plan);
  };

  const openLevel = (plan) => {
    trackEvent("Discover Workout Opened", { bodyPart: plan.bodyPart, level: plan.level, via: "level_pill", searched: !!q });
    go(plan);
  };

  const openExercise = (ex, plans) => {
    const plan = plans.find((p) => p.level === level) || plans[0];
    trackEvent("Discover Exercise Opened", { exercise: ex.name, bodyPart: plan.bodyPart, level: plan.level });
    go(plan, ex.name);
  };

  const openCustom = (w) => {
    tapHaptic();
    if (!w.items.length) {
      Alert.alert("No exercises", "This workout has no exercises left. Edit it to add some.", [
        { text: "Cancel", style: "cancel" },
        { text: "Edit", onPress: () => editCustom(w) },
      ]);
      return;
    }
    trackEvent("Custom Workout Opened", { exercises: w.items.length });
    router.push({
      pathname: "/workouts/workoutlisting",
      params: { selectedBodyPart: JSON.stringify({ id: w.workoutId, name: w.name, level: CUSTOM_LEVEL }) },
    });
  };

  const createCustom = () => {
    tapHaptic();
    if (custom.length >= MAX_CUSTOM_WORKOUTS) {
      Alert.alert("Limit reached", `You can save up to ${MAX_CUSTOM_WORKOUTS} workouts. Delete one to create another.`);
      return;
    }
    trackEvent("Custom Workout Create Tapped", { existing: custom.length });
    router.push("/discover/create");
  };

  const editCustom = (w) => router.push({ pathname: "/discover/create", params: { id: String(w.workoutId) } });

  const menu = (w) => {
    selectionHaptic();
    Alert.alert(w.name, undefined, [
      { text: "Edit", onPress: () => editCustom(w) },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          Alert.alert("Delete workout?", `"${w.name}" will be removed. This can't be undone.`, [
            { text: "Cancel", style: "cancel" },
            {
              text: "Delete",
              style: "destructive",
              onPress: () => {
                deleteCustomWorkout(w.workoutId);
                trackEvent("Custom Workout Deleted", { from: "discover" });
              },
            },
          ]),
      },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const workoutBlock = results.workouts.length ? (
    <>
      <Text style={styles.resultsHead}>Workouts · {results.workouts.length}</Text>
      {results.workouts.map((it) => (
        <WorkoutRow key={it.key || it.bodyPart} item={it} onOpen={openItem} onOpenLevel={openLevel} />
      ))}
    </>
  ) : null;
  const exerciseBlock = results.exercises.length ? (
    <>
      <Text style={styles.resultsHead}>Exercises · {results.exercises.length}</Text>
      {results.exercises.map(({ ex, plans }) => (
        <ExerciseRow key={ex.name} ex={ex} plans={plans} onOpen={openExercise} />
      ))}
    </>
  ) : null;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[0]}
      >
        {/* Sticks to the top while scrolling, so search is always one tap away. */}
        <View style={styles.searchWrap}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={ms(18)} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={(t) => setQuery(t.slice(0, 60))}
              placeholder="Search workouts or exercises"
              placeholderTextColor={colors.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
              accessibilityLabel="Search workouts or exercises"
            />
            {query ? (
              <Pressable onPress={() => setQuery("")} hitSlop={10} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={ms(18)} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {!q ? (
          <View>
            <FeaturedPlans onOpen={openItem} />
            {sections.map((sec, i) => (
              <Section
                key={sec.id}
                section={sec}
                onOpen={openItem}
                lockOf={lockOf}
                tick={accessTick}
                first={i === 0}
                onSeeAll={(sct) => {
                  trackEvent("Discover See All", { section: sct.id });
                  router.push({ pathname: "/discover/section", params: { id: sct.id } });
                }}
              />
            ))}
            {/* Build-your-own comes last, after the ready-made sections. */}
            <MyWorkouts list={custom} onCreate={createCustom} onOpen={openCustom} onMenu={menu} />
          </View>
        ) : total === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>🔍</Text>
            <Text style={styles.emptyTitle}>No results for “{q}”</Text>
            <Text style={styles.emptySub}>Try a body part (abs, legs), a goal (fat, stretch) or an exercise (squat).</Text>
            <Pressable style={styles.emptyBtn} onPress={() => setQuery("")}>
              <Text style={styles.emptyBtnText}>Clear search</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.results}>
            {customHits.length ? (
              <>
                <Text style={styles.resultsHead}>My workouts · {customHits.length}</Text>
                {customHits.map((w) => (
                  <Pressable
                    key={w.workoutId}
                    style={({ pressed }) => [styles.resultRow, pressed && styles.pressed]}
                    onPress={() => openCustom(w)}
                  >
                    <CustomWorkoutIcon icon={w.icon} size={ms(46)} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.resultTitle} numberOfLines={1}>
                        {w.name}
                      </Text>
                      <Text style={styles.resultSub}>
                        {w.items.length} moves · ~{estimateMinutes(w.items)} min
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={ms(18)} color={colors.textMuted} />
                  </Pressable>
                ))}
              </>
            ) : null}

            {workoutsFirst ? workoutBlock : null}
            {exerciseBlock}
            {workoutsFirst ? null : workoutBlock}
          </View>
        )}
      </ScrollView>

      <ProgramJourneySheet
        programKey={journey?.key || null}
        source={`discover_${journey?.via || ""}`}
        onClose={() => setJourney(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },

  searchWrap: { backgroundColor: colors.screen, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    height: ms(46),
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  searchInput: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(14), color: colors.text, paddingVertical: 0 },

  featuredRow: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: FEATURED_GAP },
  featured: { width: FEATURED_W, borderRadius: 20, ...posterShadow },
  featuredIn: { flexGrow: 1, flexDirection: "row", alignItems: "center", borderRadius: 20, overflow: "hidden", padding: 16, gap: 8 },
  featuredText: { flex: 1, alignItems: "flex-start" },
  trendPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  trendText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10.5), color: "#E11D48", letterSpacing: 0.8 },
  featuredTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(18), color: "#FFFFFF", marginTop: 8 },
  featuredSub: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: "#FFE4E6", marginTop: 2 },
  featuredCta: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  featuredCtaText: { flexShrink: 1, fontFamily: "OpenSans_700Bold", fontSize: ms(12.5), color: "#BE123C" },
  featuredPhoto: {
    width: ms(100),
    aspectRatio: 1,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.85)",
    backgroundColor: "#FFFFFF",
  },

  section: { marginTop: 12 },
  sectionFirst: { marginTop: 6 },
  // A clear break between one row of posters and the next section's title.
  sectionRule: { height: 1, backgroundColor: colors.hairline, marginHorizontal: 16, marginBottom: 12 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, marginBottom: 10 },
  sectionIcon: { width: ms(32), height: ms(32), borderRadius: ms(10), alignItems: "center", justifyContent: "center" },
  sectionTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(15.5), color: colors.text },
  row: { paddingHorizontal: 16, gap: GAP },

  posterCard: {
    width: CARD_W,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  posterBox: { width: "100%", aspectRatio: POSTER_RATIO, backgroundColor: "#FFFFFF" },
  posterMeta: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  posterTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  tallCard: { width: TALL_W },
  // Shadow on the outer box, clipping on the inner one (iOS drops the shadow
  // of a view that clips itself).
  tallBox: {
    width: "100%",
    aspectRatio: TALL_RATIO,
    borderRadius: 16,
    backgroundColor: colors.card,
    ...posterShadow,
  },
  tallClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 16,
    overflow: "hidden",
  },
  tagOver: { position: "absolute", top: 8, right: 8 },
  tallTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.text, marginTop: 7 },
  tallSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: colors.textMuted, marginTop: 1 },
  seeAll: { flexDirection: "row", alignItems: "center", gap: 2, paddingLeft: 8 },
  seeAllText: { fontFamily: "OpenSans_700Bold", fontSize: ms(12.5), color: colors.primary },
  lockTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
  },
  lockText: { fontFamily: "OpenSans_700Bold", fontSize: ms(10.5), color: colors.primary },
  posterTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text },
  posterSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textMuted, marginTop: 1 },

  createTile: {
    width: ms(108),
    height: ms(124),
    borderRadius: 18,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.primary + "88",
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
  },
  createIcon: {
    width: ms(42),
    height: ms(42),
    borderRadius: ms(21),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  createTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.primary },
  createSub: { fontFamily: "OpenSans_400Regular", fontSize: ms(11), color: colors.textMuted },
  myTile: {
    width: ms(150),
    height: ms(124),
    borderRadius: 18,
    backgroundColor: colors.card,
    padding: 12,
    justifyContent: "space-between",
  },
  myTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  myName: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text, lineHeight: ms(18) },
  myMeta: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textMuted },

  results: { paddingHorizontal: 16, paddingTop: 4 },
  resultsHead: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(13),
    color: colors.textMuted,
    marginTop: 14,
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    marginBottom: 8,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  resultThumb: {
    width: ms(60),
    height: ms(60),
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
  },
  exThumb: { width: ms(52), height: ms(52), borderRadius: 10, overflow: "hidden", backgroundColor: "#F5F5F5" },
  resultTitle: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(14), color: colors.text },
  resultSub: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted, marginTop: 1 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11), color: colors.text },

  empty: { alignItems: "center", paddingHorizontal: 32, paddingTop: 48 },
  emptyEmoji: { fontSize: ms(40) },
  emptyTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(16), color: colors.text, marginTop: 8, textAlign: "center" },
  emptySub: { fontFamily: "OpenSans_400Regular", fontSize: ms(13), color: colors.textMuted, textAlign: "center", marginTop: 4 },
  emptyBtn: { marginTop: 16, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, backgroundColor: colors.primarySoft },
  emptyBtnText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.primary },
});

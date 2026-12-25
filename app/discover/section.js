import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Dimensions, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import ProgramJourneySheet from "../../components/program/ProgramJourneySheet";
import PosterShade, { posterShadow } from "../../components/discover/PosterShade";
import { colors } from "../../constants/colors";
import { planMeta, programLocked } from "../../constants/programs";
import { getSections, listingParams, planForLevel } from "../../constants/discover";
import { tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { onProChange } from "../../constants/pro";
import { hasAccess, isProPlan } from "../../constants/proAccess";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const PAD = 16;
const GAP = 12;
const TILE = Math.floor((Dimensions.get("window").width - PAD * 2 - GAP) / 2);

const range = (a) => (Math.min(...a) === Math.max(...a) ? `${a[0]}` : `${Math.min(...a)}–${Math.max(...a)}`);
const metaOf = (item) =>
  item.kind === "plan"
    ? planMeta(item)
    : item.kind === "session"
    ? `${item.minutes} min · ${item.workoutList.length} moves`
    : `${item.plans.length > 1 ? `${item.plans.length} levels · ` : ""}${range(item.plans.map((p) => p.minutes))} min`;


/** "See all" for a Discover section: every workout in it as square tiles. */
export default function DiscoverSectionScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { user } = useUser() || {};
  const level = user?.experience || "Beginner";
  const section = useMemo(() => getSections().find((s) => s.id === id) || null, [id]);
  const [tick, setTick] = useState(0);
  const [journey, setJourney] = useState(null); // key of a locked Pro plan
  useEffect(() => onProChange(() => setTick((t) => t + 1)), []);

  // No Free / Pro / lock tags (Pro sessions ask for a short video at Start).
  const tagOf = () => null;

  // Opens the workout; a locked Pro one is unlocked at Start (listing).
  const open = (item, index) => {
    tapHaptic();
    if (item.kind === "plan") {
      trackEvent("Beginner Plan Opened", { plan: item.key, via: "see_all", section: id, position: index + 1 });
      if (programLocked(item.key)) setJourney(item.key);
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
      via: "see_all",
      section: id,
      position: index + 1,
    });
    router.push({ pathname: "/workouts/workoutlisting", params: listingParams(plan) });
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={close} hitSlop={10} style={styles.iconBtn} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={ms(22)} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {section?.title || "Workouts"}
          </Text>
          {section ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {section.items.length} workouts
            </Text>
          ) : null}
        </View>
      </View>

      {!section ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>This section isn&apos;t available.</Text>
        </View>
      ) : (
        <FlatList
          data={section.items}
          numColumns={2}
          extraData={tick}
          keyExtractor={(it) => it.key || it.bodyPart}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: 30, gap: 16 }}
          showsVerticalScrollIndicator={false}
          renderItem={({ item, index }) => {
            const tag = tagOf(item);
            const square = item.tallImg || null;
            return (
              <Pressable
                onPress={() => open(item, index)}
                style={({ pressed }) => [{ width: TILE }, pressed && { opacity: 0.88 }]}
                accessibilityRole="button"
                accessibilityLabel={`${item.bodyPart}, ${metaOf(item)}`}
              >
                <View style={styles.tile}>
                  <View style={styles.tileClip}>
                    <Image
                      source={square || item.img}
                      style={StyleSheet.absoluteFill}
                      contentFit={square ? "cover" : "contain"}
                      contentPosition={item.tallTop ? "top" : "center"}
                      transition={150}
                    />
                    {square ? <PosterShade /> : null}
                  </View>
                  {tag ? (
                    <View style={[styles.tag, { backgroundColor: tag.bg }]}>
                      <Ionicons name={tag.icon} size={ms(11)} color={tag.color} />
                      <Text style={[styles.tagText, { color: tag.color }]}>{tag.label}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.tileTitle} numberOfLines={1}>
                  {item.bodyPart}
                </Text>
                <Text style={styles.tileSub} numberOfLines={1}>
                  {metaOf(item)}
                  {item.kind === "session" && item.difficulty ? ` · ${item.difficulty}` : ""}
                </Text>
              </Pressable>
            );
          }}
        />
      )}

      <ProgramJourneySheet programKey={journey} source="discover_see_all" onClose={() => setJourney(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
  iconBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(19), color: colors.text },
  subtitle: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textMuted },
  tile: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: colors.card,
    ...posterShadow,
  },
  tileClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 16,
    overflow: "hidden",
  },
  tag: {
    position: "absolute",
    top: 8,
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  tagText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10.5) },
  tileTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(13.5), color: colors.text, marginTop: 7 },
  tileSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: colors.textMuted, marginTop: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(14), color: colors.textMuted },
});

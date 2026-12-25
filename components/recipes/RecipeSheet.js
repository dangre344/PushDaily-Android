import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "../../constants/colors";
import { tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { dietOf, eventInfo, hasVoted, loadRecipe, saveVote, SOURCE_URL } from "../../constants/recipes";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const openLink = (url) => Linking.openURL(url).catch(() => {});

/** One recipe: calories and macros, ingredients and steps. */
export default function RecipeSheet({ recipe, onClose }) {
  const insets = useSafeAreaInsets();
  const [detail, setDetail] = useState(null);
  const [failed, setFailed] = useState(false);
  const [vote, setVote] = useState(null); // null = don't ask, "ask", "done"
  const openedAt = useRef(0);
  const current = useRef(null);
  const id = recipe?.id;

  const load = useCallback(async () => {
    if (!recipe) return;
    setFailed(false);
    const d = await loadRecipe(id);
    if (current.current !== id) return; // closed, or another recipe since
    if (d) {
      setDetail(d);
      trackEvent("Recipe Details Viewed", eventInfo(recipe));
    } else {
      setFailed(true);
      trackEvent("Recipe Load Failed", eventInfo(recipe));
    }
  }, [recipe, id]);

  useEffect(() => {
    current.current = id || null;
    setDetail(null);
    setVote(hasVoted() ? null : "ask");
    openedAt.current = Date.now();
    load();
    return () => {
      current.current = null;
    };
  }, [id, load]);

  if (!recipe) return null;
  const diet = dietOf(recipe);

  const close = () => {
    trackEvent("Recipe Closed", { ...eventInfo(recipe), seconds: Math.round((Date.now() - openedAt.current) / 1000), completed: !!detail });
    onClose();
  };
  const answer = (yes) => {
    tapHaptic();
    saveVote(yes);
    setVote("done");
    trackEvent("Recipe Vote", { ...eventInfo(recipe), accepted: yes });
  };
  const follow = (target, url) => {
    trackEvent("Recipe Link Tapped", { ...eventInfo(recipe), target });
    openLink(url);
  };

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close recipe" />
        <View style={styles.sheet}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: ms(24) + insets.bottom }}>
            <Image source={recipe.photo} placeholder={recipe.thumb} style={styles.photo} contentFit="cover" transition={150} />
            <View style={styles.body}>
              <Text style={styles.title}>{recipe.name}</Text>
              <View style={styles.tags}>
                <View style={styles.tag}>
                  <View style={[styles.dot, { backgroundColor: diet.color }]} />
                  <Text style={styles.tagText}>{diet.key === "e" ? "Contains egg" : diet.label}</Text>
                </View>
                <Text style={[styles.tag, styles.tagText]}>{recipe.type}</Text>
                {recipe.area ? <Text style={[styles.tag, styles.tagText]}>{recipe.area}</Text> : null}
              </View>

              {recipe.kcal !== null ? (
                <>
                  <View style={styles.macros}>
                    <Macro value={recipe.kcal} label="kcal" strong />
                    <Macro value={`${recipe.protein} g`} label="Protein" />
                    <Macro value={`${recipe.carbs} g`} label="Carbs" />
                    <Macro value={`${recipe.fat} g`} label="Fat" />
                  </View>
                  <Text style={styles.note}>
                    Estimate for a {recipe.grams} g portion, worked out from the ingredients. Sides not included.
                  </Text>
                </>
              ) : null}

              {detail ? (
                <>
                  <Text style={styles.heading}>Ingredients</Text>
                  {detail.ingredients.map((x, i) => (
                    <View key={`${i}-${x.name}`} style={styles.ingredient}>
                      <Text style={styles.ingName}>{x.name}</Text>
                      <Text style={styles.ingAmount}>{x.amount}</Text>
                    </View>
                  ))}
                  <Text style={styles.heading}>Steps</Text>
                  {detail.steps.map((s, i) => (
                    <View key={i} style={styles.step}>
                      <Text style={styles.stepNo}>{i + 1}</Text>
                      <Text style={styles.stepText}>{s}</Text>
                    </View>
                  ))}
                  {detail.video ? (
                    <Pressable
                      onPress={() => follow("video", detail.video)}
                      style={({ pressed }) => [styles.video, pressed && styles.pressed]}
                      accessibilityRole="button"
                    >
                      <Ionicons name="logo-youtube" size={ms(18)} color="#E5484D" />
                      <Text style={styles.videoText}>Watch the video</Text>
                    </Pressable>
                  ) : null}
                </>
              ) : failed ? (
                <View style={styles.state}>
                  <Text style={styles.stateText}>Couldn&apos;t load the steps. Check your internet and try again.</Text>
                  <Pressable onPress={load} style={({ pressed }) => [styles.retry, pressed && styles.pressed]} accessibilityRole="button">
                    <Text style={styles.retryText}>Try again</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.state}>
                  <ActivityIndicator color={colors.primary} />
                </View>
              )}

              {detail && vote ? (
                <View style={styles.vote}>
                  <Text style={styles.voteText}>{vote === "done" ? "Thanks, that helps us decide 🙌" : "Want more recipes in Push Daily?"}</Text>
                  {vote === "ask" ? (
                    <View style={styles.voteRow}>
                      {[
                        ["👍 Yes", true],
                        ["👎 Not really", false],
                      ].map(([label, yes]) => (
                        <Pressable
                          key={label}
                          onPress={() => answer(yes)}
                          style={({ pressed }) => [styles.voteBtn, pressed && styles.pressed]}
                          accessibilityRole="button"
                        >
                          <Text style={styles.voteBtnText}>{label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}

              <Text style={styles.credit}>
                Recipe and photo:{" "}
                <Text style={styles.link} onPress={() => follow("mealdb", `${SOURCE_URL}/meal/${recipe.id}`)}>
                  TheMealDB
                </Text>
                {detail?.source ? (
                  <>
                    {"  ·  "}
                    <Text style={styles.link} onPress={() => follow("original", detail.source)}>
                      Original recipe
                    </Text>
                  </>
                ) : null}
                {"\n"}Check the ingredients if you have an allergy.
              </Text>
            </View>
          </ScrollView>
          <Pressable onPress={close} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={ms(20)} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Macro({ value, label, strong }) {
  return (
    <View style={styles.macro}>
      <Text style={[styles.macroVal, strong && { color: colors.primary }]}>{value}</Text>
      <Text style={styles.macroLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15,23,42,0.55)" },
  sheet: {
    maxHeight: "90%",
    backgroundColor: colors.card,
    borderTopLeftRadius: ms(26),
    borderTopRightRadius: ms(26),
    overflow: "hidden",
  },
  photo: { width: "100%", height: ms(210), backgroundColor: colors.track },
  close: {
    position: "absolute",
    top: ms(12),
    right: ms(12),
    width: ms(34),
    height: ms(34),
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(15,23,42,0.6)",
  },
  body: { paddingHorizontal: ms(18), paddingTop: ms(16) },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(20), color: colors.text },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: ms(6), marginTop: ms(9) },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(5),
    backgroundColor: colors.surface,
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: ms(10),
    paddingVertical: ms(4),
  },
  tagText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11.5), color: colors.textLight },
  dot: { width: ms(8), height: ms(8), borderRadius: 999 },
  macros: { flexDirection: "row", backgroundColor: colors.surface, borderRadius: ms(16), paddingVertical: ms(12), marginTop: ms(14) },
  macro: { flex: 1, alignItems: "center" },
  macroVal: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(16), color: colors.text },
  macroLabel: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textLight },
  note: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), lineHeight: ms(16), color: colors.textLight, marginTop: ms(7) },
  heading: { fontFamily: "OpenSans_700Bold", fontSize: ms(15.5), color: colors.text, marginTop: ms(20), marginBottom: ms(6) },
  ingredient: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: ms(14),
    paddingVertical: ms(8),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  ingName: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(13), color: colors.text, textTransform: "capitalize" },
  ingAmount: { flexShrink: 1, maxWidth: "50%", textAlign: "right", fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.textLight },
  step: { flexDirection: "row", gap: ms(11), marginTop: ms(9) },
  stepNo: { minWidth: ms(20), fontFamily: "OpenSans_800ExtraBold", fontSize: ms(13.5), lineHeight: ms(21), color: colors.primary },
  stepText: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(13.5), lineHeight: ms(21), color: colors.text },
  video: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: ms(8),
    backgroundColor: colors.surface,
    borderRadius: ms(14),
    paddingVertical: ms(12),
    marginTop: ms(20),
  },
  videoText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13.5), color: colors.text },
  pressed: { opacity: 0.7 },
  state: { alignItems: "center", paddingVertical: ms(34), gap: ms(12) },
  stateText: { textAlign: "center", fontFamily: "OpenSans_500Medium", fontSize: ms(13), color: colors.textLight },
  retry: { backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: ms(20), paddingVertical: ms(9) },
  retryText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: "#FFFFFF" },
  vote: { alignItems: "center", backgroundColor: colors.primarySoft, borderRadius: ms(16), padding: ms(14), marginTop: ms(20) },
  voteText: { textAlign: "center", fontFamily: "OpenSans_700Bold", fontSize: ms(13.5), color: colors.text },
  voteRow: { flexDirection: "row", gap: ms(10), marginTop: ms(10) },
  voteBtn: { backgroundColor: colors.card, borderRadius: 999, paddingHorizontal: ms(16), paddingVertical: ms(9) },
  voteBtnText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: colors.text },
  credit: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), lineHeight: ms(18), color: colors.textLight, marginTop: ms(20) },
  link: { color: colors.primary, fontFamily: "OpenSans_600SemiBold" },
});

import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import RecipeSheet from "../components/recipes/RecipeSheet";
import { colors } from "../constants/colors";
import { getCuisine, suggestCuisine } from "../constants/dietPlan";
import { selectionHaptic, tapHaptic } from "../constants/haptics";
import { trackEvent } from "../constants/mixpanel";
import { browse, dietOf, eventInfo, FILTERS, search } from "../constants/recipes";
import { scaling } from "../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const keyOf = (r) => r.id;

/**
 * Recipes: search, a veg / non-veg filter and a list with calories. A small
 * trial: the events here tell us whether a full recipe library is worth it.
 */
export default function RecipesScreen() {
  const router = useRouter();
  const { source = "unknown" } = useLocalSearchParams();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(null);
  const [cuisine] = useState(() => getCuisine() || suggestCuisine());
  const listRef = useRef(null);

  useEffect(() => {
    trackEvent("Recipes Opened", { source: String(source) });
  }, [source]);

  const found = useMemo(() => search(text, filter), [text, filter]); // null = not searching
  const ideas = useMemo(() => browse(filter, cuisine), [filter, cuisine]);
  const list = found || ideas;

  // One event per finished search, not one per letter.
  const results = found ? found.length : -1;
  useEffect(() => {
    if (results < 0) return undefined;
    const t = setTimeout(() => {
      trackEvent("Recipe Searched", { query: text.trim().toLowerCase().slice(0, 40), results, filter });
    }, 1200);
    return () => clearTimeout(t);
  }, [text, results, filter]);

  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [text, filter]);

  const searching = !!found;
  const openRecipe = useCallback(
    (recipe, index) => {
      tapHaptic();
      Keyboard.dismiss();
      setOpen(recipe);
      trackEvent("Recipe Opened", {
        ...eventInfo(recipe),
        from: searching ? "search" : "list",
        ...(searching ? { query: text.trim().toLowerCase().slice(0, 40) } : null),
        filter,
        position: index + 1,
      });
    },
    [searching, text, filter],
  );
  const renderItem = useCallback(({ item, index }) => <Card recipe={item} index={index} onOpen={openRecipe} />, [openRecipe]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <View style={styles.top}>
        <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={ms(22)} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>Recipes</Text>
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={ms(17)} color={colors.textLight} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Search a dish or ingredient"
          placeholderTextColor={colors.textLight}
          style={styles.input}
          returnKeyType="search"
          autoCorrect={false}
          maxLength={40}
          accessibilityLabel="Search recipes"
        />
        {text ? (
          <Pressable onPress={() => setText("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={ms(18)} color={colors.textLight} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.filters}>
        {FILTERS.map((f) => {
          const on = f.key === filter;
          return (
            <Pressable
              key={f.key}
              onPress={() => {
                if (on) return;
                selectionHaptic();
                setFilter(f.key);
                trackEvent("Recipe Filter Changed", { filter: f.label });
              }}
              style={[styles.chip, on && styles.chipOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              {f.color ? <View style={[styles.dot, { backgroundColor: on ? "#FFFFFF" : f.color }]} /> : null}
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{f.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        ref={listRef}
        data={list}
        keyExtractor={keyOf}
        renderItem={renderItem}
        numColumns={2}
        columnWrapperStyle={styles.columns}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        ListHeaderComponent={
          <Text style={styles.section}>
            {!searching ? "Ideas for today" : results === 1 ? "1 recipe" : results ? `${results} recipes` : ""}
          </Text>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="restaurant-outline" size={ms(34)} color={colors.textLight} />
            <Text style={styles.emptyTitle}>No recipe for “{text.trim()}” yet</Text>
            <Text style={styles.emptyText}>
              {filter === "all" ? "Try another dish or an ingredient, like egg or potato." : "Try the All filter or another word."}
            </Text>
          </View>
        }
      />

      <RecipeSheet recipe={open} onClose={() => setOpen(null)} />
    </SafeAreaView>
  );
}

function Card({ recipe, index, onOpen }) {
  const diet = dietOf(recipe);
  return (
    <Pressable
      onPress={() => onOpen(recipe, index)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={`${recipe.name}, ${diet.label}${recipe.kcal === null ? "" : `, about ${recipe.kcal} calories`}`}
    >
      <Image source={recipe.thumb} style={styles.photo} contentFit="cover" transition={120} recyclingKey={recipe.id} />
      <View style={styles.cardBody}>
        <Text style={styles.name} numberOfLines={2}>
          {recipe.name}
        </Text>
        <View style={styles.meta}>
          <View style={[styles.dot, { backgroundColor: diet.color }]} />
          <Text style={styles.kcal} numberOfLines={1}>
            {recipe.kcal === null ? recipe.type : `~${recipe.kcal} kcal`}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  top: { flexDirection: "row", alignItems: "center", gap: ms(12), paddingHorizontal: ms(16), paddingTop: ms(10), paddingBottom: ms(12) },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(21), color: colors.text },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(9),
    marginHorizontal: ms(16),
    paddingHorizontal: ms(14),
    borderRadius: ms(14),
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  input: { flex: 1, paddingVertical: ms(11), fontFamily: "OpenSans_500Medium", fontSize: ms(14), color: colors.text },
  filters: { flexDirection: "row", gap: ms(8), paddingHorizontal: ms(16), paddingVertical: ms(12) },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(6),
    paddingHorizontal: ms(13),
    paddingVertical: ms(7),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: colors.text },
  chipTextOn: { color: "#FFFFFF" },
  dot: { width: ms(8), height: ms(8), borderRadius: 999 },
  list: { paddingHorizontal: ms(16), paddingBottom: ms(40) },
  columns: { gap: ms(12) },
  section: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text, marginBottom: ms(10) },
  card: {
    flex: 1,
    maxWidth: "48.5%",
    marginBottom: ms(12),
    borderRadius: ms(16),
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  photo: { width: "100%", aspectRatio: 1.25, backgroundColor: colors.track },
  cardBody: { flex: 1, justifyContent: "space-between", padding: ms(10), gap: ms(6) },
  name: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), lineHeight: ms(18), color: colors.text },
  meta: { flexDirection: "row", alignItems: "center", gap: ms(6) },
  kcal: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textLight },
  empty: { alignItems: "center", paddingTop: ms(50), paddingHorizontal: ms(20), gap: ms(6) },
  emptyTitle: { textAlign: "center", fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text },
  emptyText: { textAlign: "center", fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: colors.textLight },
});

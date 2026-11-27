import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { memo, useEffect, useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Toast } from "toastify-react-native";

import { colors } from "../../constants/colors";
import { catalogueBodyParts, getExerciseCatalogue } from "../../constants/customWorkouts";
import { selectionHaptic } from "../../constants/haptics";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);

const Row = memo(function Row({ item, picked, order, inWorkout, onToggle }) {
  return (
    <Pressable
      onPress={() => onToggle(item)}
      style={({ pressed }) => [styles.row, picked && styles.rowPicked, pressed && { opacity: 0.85 }]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: picked }}
      accessibilityLabel={item.name}
    >
      <View style={styles.thumb}>
        {item.photo ? <Image source={item.photo} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {item.bodyParts.slice(0, 2).join(", ")} · {item.timed ? `${item.seconds} s` : `${item.reps} reps`}
          {inWorkout ? "  ·  In workout" : ""}
        </Text>
      </View>
      <View style={[styles.check, picked && styles.checkOn]}>
        {picked ? <Text style={styles.checkNum}>{order}</Text> : null}
      </View>
    </Pressable>
  );
});

/**
 * Full-screen multi-select of every exercise in the app. Numbers show the
 * order they'll be added in. `remaining` caps how many can be picked.
 */
export default function ExercisePicker({ visible, onClose, onAdd, existingNames, remaining }) {
  const all = useMemo(() => getExerciseCatalogue(), []);
  const parts = useMemo(() => ["All", ...catalogueBodyParts()], []);
  const [query, setQuery] = useState("");
  const [part, setPart] = useState("All");
  const [picked, setPicked] = useState([]); // catalogue entries, in tap order

  useEffect(() => {
    if (visible) {
      setPicked([]);
      setQuery("");
      setPart("All");
    }
  }, [visible]);

  const list = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter(
      (e) =>
        (part === "All" || e.bodyParts.includes(part)) &&
        words.every((w) => `${e.name} ${e.focus.join(" ")}`.toLowerCase().includes(w)),
    );
  }, [all, part, query]);

  const toggle = (item) => {
    selectionHaptic();
    setPicked((prev) => {
      if (prev.some((p) => p.key === item.key)) return prev.filter((p) => p.key !== item.key);
      if (prev.length >= remaining) {
        Toast.info(remaining <= 0 ? "This workout is full" : `You can add ${remaining} more`, "top");
        return prev;
      }
      return [...prev, item];
    });
  };

  const orderOf = (key) => picked.findIndex((p) => p.key === key) + 1;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.iconBtn} accessibilityLabel="Close">
            <Ionicons name="close" size={ms(22)} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Add exercises</Text>
          <Text style={styles.count}>{picked.length ? `${picked.length} selected` : ""}</Text>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={ms(18)} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={(t) => setQuery(t.slice(0, 40))}
            placeholder={`Search ${all.length} exercises`}
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
          />
          {query ? (
            <Pressable onPress={() => setQuery("")} hitSlop={10}>
              <Ionicons name="close-circle" size={ms(18)} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <FlatList
          data={parts}
          horizontal
          keyExtractor={(p) => p}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          style={styles.chipsList}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const active = item === part;
            return (
              <Pressable onPress={() => setPart(item)} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item}</Text>
              </Pressable>
            );
          }}
        />

        <FlatList
          data={list}
          keyExtractor={(e) => e.key}
          renderItem={({ item }) => (
            <Row
              item={item}
              picked={orderOf(item.key) > 0}
              order={orderOf(item.key)}
              inWorkout={existingNames?.has(item.name)}
              onToggle={toggle}
            />
          )}
          extraData={picked}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 110 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={12}
          windowSize={7}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No exercises found</Text>
              <Text style={styles.emptySub}>Try a different word or body part.</Text>
            </View>
          }
        />

        <View style={styles.footer}>
          <Pressable
            disabled={!picked.length}
            onPress={() => onAdd(picked)}
            style={[styles.addBtn, !picked.length && styles.addBtnOff]}
          >
            <Text style={styles.addText}>
              {picked.length ? `Add ${picked.length} ${picked.length === 1 ? "exercise" : "exercises"}` : "Select exercises"}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  iconBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, fontFamily: "OpenSans_700Bold", fontSize: ms(17), color: colors.text },
  count: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.primary, marginRight: 4 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 4,
    paddingHorizontal: 14,
    height: ms(44),
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  searchInput: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(14), color: colors.text, paddingVertical: 0 },
  chipsList: { flexGrow: 0 },
  chips: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  chip: {
    paddingHorizontal: 12,
    height: ms(32),
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  chipActive: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.text },
  chipTextActive: { color: colors.screen },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    marginBottom: 8,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.hairline,
  },
  rowPicked: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  thumb: { width: ms(52), height: ms(52), borderRadius: 10, overflow: "hidden", backgroundColor: "#F5F5F5" },
  name: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(14), color: colors.text },
  meta: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted, marginTop: 1 },
  check: {
    width: ms(26),
    height: ms(26),
    borderRadius: ms(13),
    borderWidth: 2,
    borderColor: colors.track,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkNum: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: "#FFFFFF" },
  empty: { alignItems: "center", paddingTop: 40 },
  emptyTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text },
  emptySub: { fontFamily: "OpenSans_400Regular", fontSize: ms(13), color: colors.textMuted, marginTop: 4 },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    paddingBottom: 24,
    backgroundColor: colors.screen,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  addBtn: {
    height: ms(48),
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  addBtnOff: { backgroundColor: colors.track },
  addText: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: "#FFFFFF" },
});

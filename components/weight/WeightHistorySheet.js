import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo } from "react";
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "../../constants/colors";
import { selectionHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";
import { deleteWeightEntry } from "../../constants/weightLog";

const ms = (n) => scaling().moderateScale(n);
// "Sun, 22 Nov 2026 · 9:41 pm" — the time tells apart several weigh-ins a day.
const fmtDate = (ts) => {
  const d = new Date(ts);
  return `${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · ${d
    .toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    .toLowerCase()}`;
};

/** Full-screen list of every weigh-in, newest first, with change and delete. */
export default function WeightHistorySheet({ visible, onClose, log, onAdd }) {
  const { updateUser } = useUser() || {};
  const rows = useMemo(() => {
    const asc = Array.isArray(log) ? log : [];
    return asc
      .map((e, i) => ({ ...e, diff: i > 0 ? Math.round((e.kg - asc[i - 1].kg) * 10) / 10 : null }))
      .reverse();
  }, [log]);

  const first = log?.[0];
  const latest = log?.[log.length - 1];
  const total = first && latest && log.length > 1 ? Math.round((latest.kg - first.kg) * 10) / 10 : null;

  const remove = (row) => {
    selectionHaptic();
    Alert.alert("Delete this entry?", `${row.kg.toFixed(1)} kg on ${fmtDate(row.ts)}`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const next = await deleteWeightEntry(row.id);
          trackEvent("Weight Entry Deleted");
          // Keep the profile weight equal to the latest remaining entry.
          const newest = next[next.length - 1];
          if (newest && newest.kg !== latest?.kg) {
            try {
              await updateUser?.({ weight: newest.kg, weightLbs: String(Math.round(newest.kg * 2.20462)) });
            } catch {}
          }
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.iconBtn} accessibilityLabel="Close">
            <Ionicons name="arrow-back" size={ms(22)} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Weight history</Text>
          <Pressable onPress={onAdd} hitSlop={8} style={styles.addBtn}>
            <Ionicons name="add" size={ms(16)} color="#FFFFFF" />
            <Text style={styles.addText}>Add</Text>
          </Pressable>
        </View>

        {total !== null ? (
          <View style={styles.summary}>
            <View style={styles.sumCell}>
              <Text style={styles.sumLabel}>Start</Text>
              <Text style={styles.sumValue}>{first.kg.toFixed(1)} kg</Text>
            </View>
            <View style={styles.sumCell}>
              <Text style={styles.sumLabel}>Now</Text>
              <Text style={styles.sumValue}>{latest.kg.toFixed(1)} kg</Text>
            </View>
            <View style={styles.sumCell}>
              <Text style={styles.sumLabel}>Change</Text>
              <Text style={[styles.sumValue, { color: total < 0 ? colors.success : total > 0 ? "#F59E0B" : colors.text }]}>
                {total > 0 ? "+" : ""}
                {total.toFixed(1)} kg
              </Text>
            </View>
          </View>
        ) : null}

        <FlatList
          data={rows}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>⚖️</Text>
              <Text style={styles.emptyTitle}>No weigh-ins yet</Text>
              <Text style={styles.emptySub}>Add your weight once a week to see your progress.</Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <View style={[styles.row, index === 0 && styles.rowLatest]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.kg}>
                  {item.kg.toFixed(1)}
                  <Text style={styles.unit}> kg</Text>
                  {index === 0 ? <Text style={styles.latestTag}>  Latest</Text> : null}
                </Text>
                <Text style={styles.date}>{fmtDate(item.ts)}</Text>
              </View>
              {item.diff !== null ? (
                <View
                  style={[
                    styles.diff,
                    { backgroundColor: item.diff < 0 ? "#00B89422" : item.diff > 0 ? "#F59E0B22" : colors.screen },
                  ]}
                >
                  <Text style={[styles.diffText, { color: item.diff < 0 ? colors.success : item.diff > 0 ? "#B45309" : colors.textMuted }]}>
                    {item.diff === 0 ? "±0.0" : `${item.diff > 0 ? "▲ +" : "▼ "}${item.diff.toFixed(1)}`}
                  </Text>
                </View>
              ) : (
                <Text style={styles.startTag}>Start</Text>
              )}
              {/* The only entry can't be deleted: the profile weight would just
                  re-create it, which looks like the delete failed. */}
              {rows.length > 1 ? (
                <Pressable onPress={() => remove(item)} hitSlop={8} style={styles.del} accessibilityLabel="Delete entry">
                  <Ionicons name="trash-outline" size={ms(16)} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  iconBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, fontFamily: "OpenSans_700Bold", fontSize: ms(18), color: colors.text },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: ms(34),
  },
  addText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: "#FFFFFF" },
  summary: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginVertical: 8,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingVertical: 12,
  },
  sumCell: { flex: 1, alignItems: "center" },
  sumLabel: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textMuted },
  sumValue: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text, marginTop: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginTop: 8,
  },
  rowLatest: { borderColor: colors.primary + "66" },
  kg: { fontFamily: "OpenSans_700Bold", fontSize: ms(16), color: colors.text },
  unit: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textMuted },
  latestTag: { fontFamily: "OpenSans_700Bold", fontSize: ms(11), color: colors.primary },
  date: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted, marginTop: 1 },
  diff: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  diffText: { fontFamily: "OpenSans_700Bold", fontSize: ms(12) },
  startTag: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textMuted },
  del: {
    width: ms(30),
    height: ms(30),
    borderRadius: ms(15),
    backgroundColor: colors.screen,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { alignItems: "center", paddingTop: 60, paddingHorizontal: 32 },
  emptyEmoji: { fontSize: ms(40) },
  emptyTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(16), color: colors.text, marginTop: 8 },
  emptySub: { fontFamily: "OpenSans_400Regular", fontSize: ms(13), color: colors.textMuted, textAlign: "center", marginTop: 4 },
});

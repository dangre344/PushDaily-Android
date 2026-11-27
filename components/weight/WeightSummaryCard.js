import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "../../constants/colors";
import { tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";
import { getWeightLog, onWeightLogChange } from "../../constants/weightLog";
import WeightChartCard from "./WeightChartCard";
import WeightUpdateSheet from "./WeightUpdateSheet";

const ms = (n) => scaling().moderateScale(n);
const r1 = (n) => Math.round(n * 10) / 10;

/**
 * Report tab: current weight with up/down change at a glance, a quick Log
 * button, and "View graph" for the full chart + history in a sheet.
 */
export default function WeightSummaryCard() {
  const { user } = useUser() || {};
  const [log, setLog] = useState([]);
  const [graph, setGraph] = useState(false);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    let alive = true;
    getWeightLog(user?.weight).then((l) => alive && setLog(l));
    const off = onWeightLogChange((l) => alive && setLog(l));
    return () => {
      alive = false;
      off();
    };
  }, [user?.weight]);

  const latest = log[log.length - 1];
  const prev = log[log.length - 2];
  const first = log[0];
  // Two tabs: change since the last weigh-in, and since the very first.
  const [tab, setTab] = useState("last");
  const change = useMemo(() => {
    if (!latest) return null;
    const base = tab === "last" ? prev : first;
    return base && base !== latest ? r1(latest.kg - base.kg) : null;
  }, [latest, prev, first, tab]);
  const down = change !== null && change < 0;
  const flat = change === 0;
  const tone = change === null || flat ? colors.textMuted : down ? colors.success : "#D97706";

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.puck}>
          <Ionicons name="scale-outline" size={ms(18)} color={colors.primary} />
        </View>
        <Text style={styles.title}>Weight</Text>
        <Pressable
          onPress={() => {
            tapHaptic();
            trackEvent("Weight Update Opened", { from: "report" });
            setSheet(true);
          }}
          style={({ pressed }) => [styles.logBtn, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel="Log weight"
        >
          <Ionicons name="add" size={ms(15)} color="#FFFFFF" />
          <Text style={styles.logText}>Log</Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        <Text style={styles.big}>
          {latest ? latest.kg.toFixed(1) : "--"}
          <Text style={styles.unit}> kg</Text>
        </Text>
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          {/* Increase / decrease tabs */}
          <View style={styles.tabs}>
            {[
              ["last", "Last"],
              ["start", "Start"],
            ].map(([id, label]) => {
              const on = tab === id;
              return (
                <Pressable key={id} onPress={() => setTab(id)} style={[styles.tab, on && styles.tabOn]} hitSlop={4}>
                  <Text style={[styles.tabText, on && styles.tabTextOn]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={[styles.chip, { backgroundColor: tone + "1A" }]}>
            <Ionicons
              name={change === null || flat ? "remove" : down ? "trending-down" : "trending-up"}
              size={ms(14)}
              color={tone}
            />
            <Text style={[styles.chipText, { color: tone }]}>
              {change === null ? "No change yet" : flat ? "No change" : `${change > 0 ? "+" : ""}${change.toFixed(1)} kg`}
            </Text>
          </View>
        </View>
      </View>

      <Pressable
        onPress={() => {
          tapHaptic();
          trackEvent("Weight Graph Opened", { entries: log.length });
          setGraph(true);
        }}
        style={({ pressed }) => [styles.graphBtn, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
      >
        <Ionicons name="stats-chart" size={ms(15)} color={colors.primary} />
        <Text style={styles.graphText}>View graph & history</Text>
        <Ionicons name="chevron-forward" size={ms(15)} color={colors.primary} />
      </Pressable>

      <WeightUpdateSheet visible={sheet} onClose={() => setSheet(false)} from="report" />

      <Modal visible={graph} animationType="slide" onRequestClose={() => setGraph(false)} statusBarTranslucent>
        <SafeAreaView style={styles.modal} edges={["top", "bottom"]}>
          <View style={styles.modalHead}>
            <Pressable onPress={() => setGraph(false)} hitSlop={10} style={styles.iconBtn} accessibilityLabel="Close">
              <Ionicons name="arrow-back" size={ms(22)} color={colors.text} />
            </Pressable>
            <Text style={styles.modalTitle}>Weight progress</Text>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
            <WeightChartCard />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 16,
    marginBottom: 14,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  puck: {
    width: ms(34),
    height: ms(34),
    borderRadius: ms(11),
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text },
  logBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 12,
    height: ms(30),
  },
  logText: { fontFamily: "OpenSans_700Bold", fontSize: ms(12.5), color: "#FFFFFF" },
  body: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 },
  big: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(30), color: colors.text, letterSpacing: -0.5 },
  unit: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(15), color: colors.textMuted },
  tabs: { flexDirection: "row", backgroundColor: colors.screen, borderRadius: 999, padding: 2 },
  tab: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  tabOn: { backgroundColor: colors.card },
  tabText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11), color: colors.textMuted },
  tabTextOn: { color: colors.primary },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontFamily: "OpenSans_700Bold", fontSize: ms(12.5) },
  graphBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  graphText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.primary },
  modal: { flex: 1, backgroundColor: colors.screen },
  modalHead: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 8 },
  iconBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  modalTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(18), color: colors.text },
});

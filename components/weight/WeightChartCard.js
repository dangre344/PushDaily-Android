import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";

import { colors } from "../../constants/colors";
import { selectionHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";
import { getWeightLog, onWeightLogChange } from "../../constants/weightLog";
import WeightHistorySheet from "./WeightHistorySheet";
import WeightUpdateSheet from "./WeightUpdateSheet";

const ms = (n) => scaling().moderateScale(n);
const RANGES = [
  { id: "1m", label: "1M", days: 31 },
  { id: "3m", label: "3M", days: 92 },
  { id: "all", label: "All", days: Infinity },
];
const H = 130;
const DAY = 86400000;

const fmtShort = (ts) => new Date(ts).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const ago = (ts) => {
  const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / DAY);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 7 ? `${d} days ago` : fmtShort(ts);
};
const r1 = (n) => Math.round(n * 10) / 10;

/** Profile card: current weight, change, trend chart, quick stats, history. */
export default function WeightChartCard() {
  const { user } = useUser() || {};
  const [log, setLog] = useState([]);
  const [range, setRange] = useState("1m");
  const [width, setWidth] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [history, setHistory] = useState(false);

  useEffect(() => {
    let alive = true;
    getWeightLog(user?.weight).then((l) => alive && setLog(l));
    const off = onWeightLogChange((l) => alive && setLog(l));
    return () => {
      alive = false;
      off();
    };
  }, [user?.weight]);

  const points = useMemo(() => {
    const days = RANGES.find((r) => r.id === range).days;
    const from = Date.now() - days * DAY;
    return log.filter((e) => e.ts >= from);
  }, [log, range]);

  const latest = log[log.length - 1];
  const change = points.length > 1 ? r1(points[points.length - 1].kg - points[0].kg) : null;
  const lowest = log.length ? Math.min(...log.map((e) => e.kg)) : null;

  const chart = useMemo(() => {
    if (!width || points.length < 2) return null;
    const padX = 8;
    const padY = 14;
    const kgs = points.map((p) => p.kg);
    let lo = Math.min(...kgs);
    let hi = Math.max(...kgs);
    if (hi - lo < 1) {
      lo -= 0.5;
      hi += 0.5;
    }
    const t0 = points[0].ts;
    const t1 = points[points.length - 1].ts;
    const x = (p) => (t1 === t0 ? width / 2 : padX + ((p.ts - t0) / (t1 - t0)) * (width - padX * 2));
    const y = (kg) => padY + (1 - (kg - lo) / (hi - lo)) * (H - padY * 2);
    const xy = points.map((p) => [x(p), y(p.kg)]);
    const line = xy.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join(" ");
    const area = `${line} L${xy[xy.length - 1][0].toFixed(1)},${H} L${xy[0][0].toFixed(1)},${H} Z`;
    // Guides and labels mark the real highest / lowest weigh-in (lo/hi are
    // padded so a flat line doesn't sit on the edge).
    const maxKg = Math.max(...kgs);
    const minKg = Math.min(...kgs);
    return { line, area, xy, lo: minKg, hi: maxKg, yHi: y(maxKg), yLo: y(minKg) };
  }, [points, width]);

  const good = change !== null && change < 0;
  const changeColor = change === null || change === 0 ? colors.textMuted : good ? colors.success : "#D97706";

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.head}>
        <View style={styles.puck}>
          <Ionicons name="scale-outline" size={ms(18)} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Weight</Text>
          <Text style={styles.updated}>{latest ? `Updated ${ago(latest.ts)}` : "Not logged yet"}</Text>
        </View>
        <Pressable
          style={({ pressed }) => [styles.updateBtn, pressed && { opacity: 0.85 }]}
          onPress={() => {
            trackEvent("Weight Update Opened", { from: "profile" });
            setSheet(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Log weight"
        >
          <Ionicons name="add" size={ms(16)} color="#FFFFFF" />
          <Text style={styles.updateText}>Log</Text>
        </Pressable>
      </View>

      {/* Current value + change */}
      <View style={styles.valueRow}>
        <Text style={styles.big}>
          {latest ? latest.kg.toFixed(1) : "--"}
          <Text style={styles.unit}> kg</Text>
        </Text>
        {change !== null ? (
          <View style={[styles.chip, { backgroundColor: changeColor + "1F" }]}>
            <Ionicons
              name={change === 0 ? "remove" : good ? "trending-down" : "trending-up"}
              size={ms(13)}
              color={changeColor}
            />
            <Text style={[styles.chipText, { color: changeColor }]}>
              {change === 0 ? "No change" : `${change > 0 ? "+" : ""}${change.toFixed(1)} kg`}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Range */}
      <View style={styles.segment}>
        {RANGES.map((r) => {
          const on = range === r.id;
          return (
            <Pressable
              key={r.id}
              onPress={() => {
                if (on) return;
                selectionHaptic();
                setRange(r.id);
                trackEvent("Weight Graph Range", { range: r.id });
              }}
              style={[styles.segBtn, on && styles.segOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.segText, on && styles.segTextOn]}>{r.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Chart or placeholder */}
      {points.length < 2 ? (
        <View style={styles.placeholder}>
          <Ionicons name="analytics-outline" size={ms(22)} color={colors.primary} />
          <Text style={styles.placeholderText}>
            {log.length < 2
              ? "Log your weight again to see your trend line."
              : "No weigh-ins in this period. Try 3M or All."}
          </Text>
        </View>
      ) : (
        <View>
          <View style={{ height: H }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            {chart ? (
              <Svg width={width} height={H}>
                <Defs>
                  <LinearGradient id="wfill" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={colors.primary} stopOpacity="0.22" />
                    <Stop offset="1" stopColor={colors.primary} stopOpacity="0" />
                  </LinearGradient>
                </Defs>
                <Line x1={0} x2={width} y1={chart.yHi} y2={chart.yHi} stroke={colors.hairline} strokeDasharray="4 4" />
                <Line x1={0} x2={width} y1={chart.yLo} y2={chart.yLo} stroke={colors.hairline} strokeDasharray="4 4" />
                <Path d={chart.area} fill="url(#wfill)" />
                <Path d={chart.line} stroke={colors.primary} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                {chart.xy.length <= 30
                  ? chart.xy.map(([cx, cy], i) => (
                      <Circle
                        key={i}
                        cx={cx}
                        cy={cy}
                        r={i === chart.xy.length - 1 ? 5 : 3}
                        fill={i === chart.xy.length - 1 ? colors.primary : colors.card}
                        stroke={colors.primary}
                        strokeWidth={2}
                      />
                    ))
                  : null}
              </Svg>
            ) : null}
            {chart ? (
              <>
                <Text style={[styles.guide, { top: chart.yHi - 16 }]}>{chart.hi.toFixed(1)}</Text>
                <Text style={[styles.guide, { top: chart.yLo + 2 }]}>{chart.lo.toFixed(1)}</Text>
              </>
            ) : null}
          </View>
          <View style={styles.axis}>
            <Text style={styles.axisText}>{fmtShort(points[0].ts)}</Text>
            <Text style={styles.axisText}>{fmtShort(points[points.length - 1].ts)}</Text>
          </View>
        </View>
      )}

      {/* Quick stats */}
      {log.length ? (
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Start</Text>
            <Text style={styles.statValue}>{log[0].kg.toFixed(1)}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Lowest</Text>
            <Text style={styles.statValue}>{lowest.toFixed(1)}</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Weigh-ins</Text>
            <Text style={styles.statValue}>{log.length}</Text>
          </View>
        </View>
      ) : null}

      <Pressable
        style={({ pressed }) => [styles.historyLink, pressed && { opacity: 0.7 }]}
        onPress={() => {
          trackEvent("Weight History Opened", { entries: log.length });
          setHistory(true);
        }}
        accessibilityRole="button"
      >
        <Text style={styles.historyText}>View full history</Text>
        <Ionicons name="chevron-forward" size={ms(15)} color={colors.primary} />
      </Pressable>

      <WeightUpdateSheet visible={sheet} onClose={() => setSheet(false)} from="profile" />
      <WeightHistorySheet
        visible={history}
        log={log}
        onClose={() => setHistory(false)}
        onAdd={() => {
          // One modal at a time: close the list, then open the stepper.
          setHistory(false);
          setTimeout(() => setSheet(true), 350);
        }}
      />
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
    marginTop: 14,
    marginHorizontal: 16,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  puck: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(11),
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text },
  updated: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted },
  updateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: ms(34),
  },
  updateText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: "#FFFFFF" },

  valueRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  big: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(30), color: colors.text, letterSpacing: -0.5 },
  unit: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(15), color: colors.textMuted },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontFamily: "OpenSans_700Bold", fontSize: ms(12) },

  segment: {
    flexDirection: "row",
    alignSelf: "flex-start",
    backgroundColor: colors.screen,
    borderRadius: 999,
    padding: 3,
    marginTop: 12,
    marginBottom: 10,
  },
  segBtn: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: 999 },
  segOn: {
    backgroundColor: colors.card,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  segText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textMuted },
  segTextOn: { color: colors.primary },

  guide: {
    position: "absolute",
    right: 0,
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(10),
    color: colors.textMuted,
    backgroundColor: colors.card,
    paddingHorizontal: 3,
  },
  axis: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  axisText: { fontFamily: "OpenSans_400Regular", fontSize: ms(11), color: colors.textMuted },

  placeholder: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    padding: 12,
  },
  placeholderText: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: colors.text },

  stats: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.screen,
    borderRadius: 14,
    paddingVertical: 10,
    marginTop: 14,
  },
  stat: { flex: 1, alignItems: "center" },
  statLabel: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textMuted },
  statValue: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text, marginTop: 1 },
  statDivider: { width: 1, height: ms(26), backgroundColor: colors.hairline },

  historyLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginTop: 12,
    paddingVertical: 4,
  },
  historyText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.primary },
});

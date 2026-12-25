import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Share from "react-native-share";
import { RewardedAdManager } from "../../ads/Admobmanager";
import { bubbleScrollFade } from "../../constants/bubbleMessage";

import { colors, isDark } from "../../constants/colors";
import {
  getLeaderboard,
  getTodaySessionCount,
  msUntilUtcReset,
} from "../../constants/leaderboard";
import { trackEvent, trackScreen } from "../../constants/mixpanel";
import { isProActive } from "../../constants/pro";
import {
  DAILY_QUIZ_LIMIT,
  getQuizSummary,
  getRank,
  QUESTIONS_PER_QUIZ,
} from "../../constants/quizStore";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";

const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.pushdaily.homeworkout.fit";

const ms = (n) => scaling().moderateScale(n);
const CHART_H = ms(150); // height of the bar plotting area

const MEDALS = { 1: "🥇", 2: "🥈", 3: "🥉" };

const barColorFor = (row) =>
  row.isUser
    ? colors.primary
    : row.rank === 1
      ? "#F59E0B"
      : row.rank === 2
        ? "#9CA3AF"
        : row.rank === 3
          ? "#D97706"
          : "#C7D2DA";

// The real username (from the record, or the local profile name for the
// current user) instead of a generic "You".
const displayName = (row, userName) =>
  row.name && row.name !== "Anonymous" ? row.name : row.isUser ? userName || "" : "";

// A single animated vertical bar (grows from the bottom on first load).
function ChartBar({ row, max, index, userName, onShowName }) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 700,
      delay: 150 + index * 80,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // animates height
    }).start();
  }, []);

  const pct = max > 0 ? Math.max(0.06, row.pushups / max) : 0.06;
  const color = barColorFor(row);
  const rawName = displayName(row, userName);
  const firstName = rawName.split(" ")[0] || (row.isUser ? "You" : "Anon");

  return (
    <View style={styles.barItem}>
      <Animated.Text style={[styles.barValue, { opacity: anim }]}>
        {row.pushups}
      </Animated.Text>

      <View style={styles.barWrap}>
        <Animated.View
          style={[
            styles.bar,
            {
              backgroundColor: color,
              height: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, pct * CHART_H],
              }),
            },
          ]}
        />
      </View>

      <Text style={styles.barRank}>{MEDALS[row.rank] || `#${row.rank}`}</Text>

      {/* Bars are narrow, so long names get clipped — tap to see the full one. */}
      <TouchableOpacity
        activeOpacity={0.6}
        onPress={() => rawName && onShowName?.(rawName)}
        hitSlop={{ top: 4, bottom: 8, left: 6, right: 6 }}
      >
        <Text
          style={[styles.barName, row.isUser && styles.barNameUser]}
          numberOfLines={1}
        >
          {firstName}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export default function EventScreen() {
  const router = useRouter();
  const { user } = useUser();
  const [board, setBoard] = useState({
    top: [],
    me: { rank: 0, best: 0, lifetime: 0 },
  });
  const [refreshing, setRefreshing] = useState(false);
  // Only true for the very first fetch — pull-to-refresh has its own spinner.
  const [loadingBoard, setLoadingBoard] = useState(true);
  // Full name shown when a clipped leaderboard name is tapped.
  const [nameTip, setNameTip] = useState(null);
  const [resetIn, setResetIn] = useState(msUntilUtcReset());
  // Daily quiz status for the card under the leaderboard.
  const [quiz, setQuiz] = useState(null);

  // The board is global, so it rolls over at UTC midnight for everyone.
  useEffect(() => {
    const id = setInterval(() => setResetIn(msUntilUtcReset()), 30000);
    return () => clearInterval(id);
  }, []);

  const resetLabel = (() => {
    const h = Math.floor(resetIn / 3600000);
    const m = Math.floor((resetIn % 3600000) / 60000);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  })();

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      // Pull-to-refresh always asks the server, skipping the cache.
      const b = await getLeaderboard(user?._id, user?.name, { force: true });
      setBoard(b);
    } catch {}
    setRefreshing(false);
  };

  // The tooltip fades itself out — no dismiss tap needed for a name.
  const tipAnim = useRef(new Animated.Value(0)).current;
  const tipTimer = useRef(null);

  const showNameTip = (name) => {
    clearTimeout(tipTimer.current);
    setNameTip(name);
    tipAnim.setValue(0);
    Animated.timing(tipAnim, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
    tipTimer.current = setTimeout(() => {
      Animated.timing(tipAnim, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start(() => setNameTip(null));
    }, 2200);
  };

  useEffect(() => () => clearTimeout(tipTimer.current), []);

  const enter = useRef(new Animated.Value(0)).current;
  const didEnter = useRef(false);

  useFocusEffect(
    useCallback(() => {
      StatusBar.setBarStyle("dark-content");
      if (Platform.OS === "android") {
        StatusBar.setBackgroundColor(colors.background);
      }

      trackScreen("Event");
      let active = true;
      getQuizSummary()
        .then((s) => active && setQuiz(s))
        .catch(() => {});
      getLeaderboard(user?._id, user?.name)
        .then((b) => {
          if (!active) return;
          setBoard(b);
        })
        .finally(() => active && setLoadingBoard(false));
      // Warm up the rewarded ad for extra-session unlocks.
      try {
        RewardedAdManager.getInstance().load();
      } catch {}

      if (!didEnter.current) {
        didEnter.current = true;
        Animated.timing(enter, {
          toValue: 1,
          duration: 600,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      }
      return () => {
        active = false;
      };
    }, [user?.name]),
  );

  const maxPushups = board.top.length ? board.top[0].pushups || 1 : 1;

  // Top 5 arranged so #1 is centered, flanked by 2 & 3, then 4 & 5 (podium look).
  const top5 = board.top.slice(0, 5);
  const podium = [3, 1, 0, 2, 4].map((i) => top5[i]).filter(Boolean);

  // ── One steady line above Start (it used to rotate every 2.6 s) ──
  const leader = board.top[0];
  const leaderName = leader ? (leader.name || "").trim().split(" ")[0] : "";
  const motivation = !leader
    ? null
    : leader.isUser
      ? "You're #1 — defend your crown 👑"
      : `Beat ${leaderName || "the leader"}'s ${leader.pushups} push-ups 💪`;

  const waitForAd = async (mgr, timeoutMs = 12000) => {
    if (mgr.isLoaded()) return true;
    mgr.load();
    const t0 = Date.now();
    while (!mgr.isLoaded() && Date.now() - t0 < timeoutMs) {
      await new Promise((r) => setTimeout(r, 600));
    }
    return mgr.isLoaded();
  };

  // First push-up session of the day is free; extra sessions need a rewarded ad.
  const onStart = async () => {
    const n = await getTodaySessionCount();
    if (n < 1 || isProActive()) {
      // Pro is ad-free: every session starts straight away.
      router.push("/event/pushup");
      return;
    }
    const watch = await new Promise((resolve) => {
      Alert.alert(
        "Log another session?",
        "You've already logged a push-up session today. Watch a short ad to log another and keep climbing the board.",
        [
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
          { text: "Watch ad", onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });
    if (!watch) return;

    const mgr = RewardedAdManager.getInstance();
    const ready = await waitForAd(mgr);
    if (!ready) {
      Alert.alert("Ad not ready", "Please try again in a moment.");
      return;
    }
    const { earned } = await mgr.show();
    if (earned) router.push("/event/pushup");
  };

  const openQuiz = () => {
    trackEvent("Quiz Opened", { via: "event_card" });
    router.push("/quiz/play");
  };

  const handleShare = async () => {
    const best = board.me.best;
    const msg = best
      ? `I just hit ${best} push-ups on Push Daily 💪🔥 Think you can beat me?\n\n${PLAY_STORE_URL}`
      : `I'm training push-ups on Push Daily 💪 Join the challenge!\n\n${PLAY_STORE_URL}`;
    try {
      await Share.open({
        title: "My push-up score",
        message: msg,
        failOnCancel: false,
      });
    } catch {
      // user dismissed — ignore
    }
  };

  return (
    <View style={styles.screen}>
      {/* Hero header */}
      <Animated.View
        style={{
          opacity: enter,
          transform: [
            {
              translateY: enter.interpolate({
                inputRange: [0, 1],
                outputRange: [-10, 0],
              }),
            },
          ],
        }}
      >
        {/* Slim header: title, your numbers in one small line, share. Keeps
            the leaderboard and the quiz on screen without scrolling. */}
        <View style={styles.hero}>
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>Push-Up Challenge</Text>
              <View style={styles.statLine} accessibilityRole="text">
                <Ionicons name="trophy" size={ms(12)} color="#F59E0B" />
                <Text style={styles.statText} numberOfLines={1}>
                  <Text style={styles.statValue}>{board.me.best}</Text> best today
                  <Text style={styles.statDot}>  ·  </Text>
                  <Text style={styles.statValue}>{board.me.rank ? `#${board.me.rank}` : "—"}</Text> rank
                  <Text style={styles.statDot}>  ·  </Text>
                  <Text style={styles.statValue}>{board.me.lifetime ?? 0}</Text> all-time
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.shareBtn}
              onPress={handleShare}
              activeOpacity={0.85}
              accessibilityLabel="Share your score"
            >
              <Ionicons name="share-social-outline" size={ms(18)} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </View>
      </Animated.View>

      <ScrollView
        {...bubbleScrollFade}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <View style={styles.sectionHead}>
          <Text style={styles.sectionLabel}>Today&apos;s top 5</Text>
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>Live · resets in {resetLabel}</Text>
          </View>
        </View>

        {/* ── Podium chart: top 5, #1 centered. Tap a name to see it in full. ── */}
        <View style={styles.chartCard}>
          {loadingBoard ? (
            // Contained in the chart card only — the hero and Start button stay
            // usable while the board loads.
            <View style={styles.chartLoading}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : podium.length === 0 ? (
            <View style={styles.emptyChart}>
              <Text style={styles.emptyTitle}>Be #1 today</Text>
              <Text style={styles.emptyText}>No one has logged yet. The top spot is yours.</Text>
            </View>
          ) : (
            <View style={styles.chartRow}>
                {podium.map((row, i) => (
                  <ChartBar
                    key={`${row.rank}-${row.name}`}
                    row={row}
                    max={maxPushups}
                    index={i}
                    userName={user?.name}
                    onShowName={showNameTip}
                  />
                ))}
            </View>
          )}

          {/* Start lives in the leaderboard card: see who to beat, then go. */}
          <View style={styles.cardFooter}>
            {motivation ? (
              <Text style={styles.tauntText} numberOfLines={1}>
                {motivation}
              </Text>
            ) : null}
            <TouchableOpacity style={styles.startBtn} activeOpacity={0.9} onPress={onStart}>
              <Ionicons name="play" size={ms(18)} color="#FFFFFF" />
              <Text style={styles.startText}>Start Push-Up</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Daily quiz: a second, lighter way to compete (XP + ranks). ── */}
        <QuizCard quiz={quiz} resetLabel={resetLabel} onOpen={openQuiz} />
      </ScrollView>

      {/* Full name for a clipped leaderboard entry — fades out on its own. */}
      {nameTip ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.nameTip,
            {
              opacity: tipAnim,
              transform: [
                {
                  translateY: tipAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [8, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <Text style={styles.nameTipText} numberOfLines={2}>
            {nameTip}
          </Text>
        </Animated.View>
      ) : null}

    </View>
  );
}

const TINT_BORDER = isDark ? "#4A2E20" : "#FFE0D3";

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },

  // ── Hero ──
  hero: {
    paddingTop: ms(12),
    paddingHorizontal: ms(16),
    paddingBottom: ms(6),
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(10),
  },
  heroTitle: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(18),
    color: colors.text,
    letterSpacing: -0.2,
  },
  statLine: { flexDirection: "row", alignItems: "center", gap: ms(5), marginTop: ms(2) },
  statText: { flexShrink: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textLight },
  statValue: { fontFamily: "OpenSans_700Bold", color: colors.text },
  statDot: { color: colors.dim },
  shareBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: TINT_BORDER,
    alignItems: "center",
    justifyContent: "center",
  },

  // ── Body ──
  listContent: {
    paddingHorizontal: ms(16),
    paddingTop: ms(8),
    paddingBottom: ms(110), // clears the floating tab bar
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: ms(10),
    paddingHorizontal: ms(2),
  },
  sectionLabel: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(15),
    color: colors.text,
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "transparent",
    borderRadius: 999,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#EF4444" },
  liveText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(11),
    letterSpacing: 0,
    color: "#DC2626",
  },

  // ── Podium chart ──
  chartCard: {
    backgroundColor: colors.card,
    borderRadius: ms(20),
    paddingTop: ms(18),
    paddingBottom: ms(16),
    paddingHorizontal: ms(6),
    borderWidth: 1,
    borderColor: colors.hairline,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  chartRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
  },
  emptyChart: {
    alignItems: "center",
    paddingTop: ms(4),
    paddingBottom: ms(18),
    paddingHorizontal: ms(16),
  },
  emptyMascot: { width: ms(90), height: ms(90), marginBottom: ms(4) },
  nameTip: {
    position: "absolute",
    left: ms(28),
    right: ms(28),
    bottom: ms(100), // just above the floating tab bar
    backgroundColor: "rgba(17,24,39,0.94)",
    borderRadius: ms(12),
    paddingVertical: ms(10),
    paddingHorizontal: ms(14),
  },
  nameTipText: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(12.5),
    color: "#FFFFFF",
    textAlign: "center",
  },

  // Same footprint as the chart so the card doesn't jump when data lands.
  chartLoading: {
    alignItems: "center",
    justifyContent: "center",
    gap: ms(10),
    paddingVertical: ms(44),
  },
  emptyTitle: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(16),
    color: colors.text,
    textAlign: "center",
  },
  emptyText: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(12.5),
    color: colors.textLight,
    textAlign: "center",
    lineHeight: ms(19),
    marginTop: ms(6),
  },
  barItem: {
    flex: 1,
    alignItems: "center",
  },
  barValue: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(12),
    color: colors.text,
    marginBottom: ms(6),
  },
  barWrap: {
    height: CHART_H,
    justifyContent: "flex-end",
    alignItems: "center",
  },
  bar: {
    width: ms(28),
    borderTopLeftRadius: ms(9),
    borderTopRightRadius: ms(9),
    borderBottomLeftRadius: ms(4),
    borderBottomRightRadius: ms(4),
  },
  barRank: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(13),
    color: colors.textLight,
    marginTop: ms(8),
  },
  barName: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(10.5),
    color: colors.text,
    marginTop: ms(2),
    maxWidth: ms(50),
  },
  barNameUser: {
    fontFamily: "OpenSans_700Bold",
    color: colors.primary,
  },

  // ── Pinned CTA ──
  ctaWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: ms(86),
    paddingHorizontal: ms(18),
    alignItems: "stretch",
  },
  tauntPill: {
    alignSelf: "center",
    backgroundColor: colors.card,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.primary + "33",
    paddingHorizontal: ms(14),
    paddingVertical: ms(6),
    marginBottom: ms(8),
    maxWidth: "100%",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  tauntText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(12.5),
    color: colors.primary,
    textAlign: "center",
    marginBottom: ms(8),
  },
  cardFooter: {
    marginTop: ms(14),
    paddingTop: ms(14),
    paddingHorizontal: ms(10),
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  startBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: ms(8),
    height: ms(50),
    borderRadius: ms(16),
    backgroundColor: colors.primary,
  },
  startText: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(16),
    color: "#FFFFFF",
  },
});

// ── Daily quiz card (under the leaderboard) ─────────────────────────────────
const Q_BLUE = isDark ? "#60A5FA" : "#2563EB";
const Q_SOFT = isDark ? "#14233A" : "#EFF6FF";
const Q_LINE = isDark ? "#1E3A5F" : "#DBEAFE";

function QuizCard({ quiz, resetLabel, onOpen }) {
  const left = quiz ? quiz.remaining : DAILY_QUIZ_LIMIT;
  const played = DAILY_QUIZ_LIMIT - left;
  const done = !!quiz && left <= 0;
  const rank = getRank(quiz?.totalXp || 0);

  return (
    <>
      <View style={[styles.sectionHead, { marginTop: ms(20) }]}>
        <Text style={styles.sectionLabel}>Daily fitness quiz</Text>
        {quiz?.dayStreak > 0 ? <Text style={qStyles.streak}>🔥 {quiz.dayStreak}-day streak</Text> : null}
      </View>
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onOpen}
        style={qStyles.card}
        accessibilityRole="button"
        accessibilityLabel={`Daily fitness quiz. ${done ? "Done for today." : `${left} rounds left today.`}`}
      >
        <View style={qStyles.row}>
          <View style={qStyles.icon}>
            <Ionicons name="bulb" size={ms(21)} color={Q_BLUE} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={qStyles.title}>Test your fitness IQ</Text>
            <Text style={qStyles.sub} numberOfLines={1}>
              {QUESTIONS_PER_QUIZ} quick questions · earn XP
            </Text>
          </View>
          <View style={qStyles.rankPill}>
            <Text style={qStyles.rankText}>
              {rank.emoji} {rank.title}
            </Text>
          </View>
        </View>

        <View style={qStyles.footer}>
          <View style={qStyles.dots}>
            {Array.from({ length: DAILY_QUIZ_LIMIT }).map((_, i) => (
              <View key={i} style={[qStyles.dot, i < played && qStyles.dotOn]}>
                {i < played ? <Ionicons name="checkmark" size={ms(10)} color="#FFFFFF" /> : null}
              </View>
            ))}
          </View>
          <Text style={qStyles.status} numberOfLines={1}>
            {done ? `Done · new in ${resetLabel}` : `${left} of ${DAILY_QUIZ_LIMIT} rounds left`}
          </Text>
          <View style={[qStyles.btn, done && qStyles.btnGhost]}>
            <Text style={[qStyles.btnText, done && { color: Q_BLUE }]}>
              {done ? "Score" : played > 0 ? "Next round" : "Play"}
            </Text>
            <Ionicons name="chevron-forward" size={ms(14)} color={done ? Q_BLUE : "#FFFFFF"} />
          </View>
        </View>
      </TouchableOpacity>
    </>
  );
}

const qStyles = StyleSheet.create({
  card: {
    backgroundColor: Q_SOFT,
    borderRadius: ms(18),
    borderWidth: 1,
    borderColor: Q_LINE,
    padding: ms(13),
  },
  row: { flexDirection: "row", alignItems: "center", gap: ms(10) },
  icon: {
    width: ms(42),
    height: ms(42),
    borderRadius: ms(13),
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: Q_LINE,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text },
  sub: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textLight, marginTop: 1 },
  rankPill: {
    alignSelf: "flex-start",
    backgroundColor: colors.card,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Q_LINE,
    paddingHorizontal: ms(8),
    paddingVertical: ms(2),
  },
  rankText: { fontFamily: "OpenSans_700Bold", fontSize: ms(10.5), color: colors.text },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(8),
    marginTop: ms(12),
    backgroundColor: colors.card,
    borderRadius: ms(12),
    paddingVertical: ms(8),
    paddingLeft: ms(10),
    paddingRight: ms(8),
    borderWidth: 1,
    borderColor: Q_LINE,
  },
  dots: { flexDirection: "row", gap: 4 },
  dot: {
    width: ms(18),
    height: ms(18),
    borderRadius: ms(9),
    borderWidth: 1.5,
    borderColor: Q_LINE,
    alignItems: "center",
    justifyContent: "center",
  },
  dotOn: { backgroundColor: Q_BLUE, borderColor: Q_BLUE },
  status: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.text },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: Q_BLUE,
    borderRadius: 999,
    paddingLeft: ms(13),
    paddingRight: ms(9),
    height: ms(32),
  },
  btnGhost: { backgroundColor: "transparent", borderWidth: 1, borderColor: Q_LINE },
  btnText: { fontFamily: "OpenSans_700Bold", fontSize: ms(12.5), color: "#FFFFFF" },
  streak: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11.5), color: colors.textLight },
});

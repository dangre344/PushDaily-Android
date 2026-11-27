import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "../../constants/colors";
import { successHaptic, tapHaptic, warningHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { openPro } from "../../constants/pro";
import { PRO_SALES_OPEN } from "../../constants/proWaitlist";
import { recordVideo, resetVideos, VIDEOS_PER_PLAY, videosWatched } from "../../constants/proAccess";
import { getProSessions } from "../../constants/proSessions";
import { preloadRewarded, showRewardedForUnlock } from "../../constants/rewardedUnlock";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const BLUE = "#0284C7";

/**
 * Locked Pro session: unlock this one with one rewarded ad (an ad pod: 2 short
 * videos back to back, see constants/proAccess.js), or go Pro for everything. Shows the session's poster, stats and perks so the choice feels
 * worth it. `onUnlocked(session)` runs after the video.
 */
export default function ProUnlockSheet({ session, onClose, onUnlocked, source = "unknown" }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState("idle"); // idle | loading | done | no_fill | closed
  const visible = !!session;
  // The video loop stops if the sheet is closed (Android back) between videos.
  const open = useRef(false);
  useEffect(() => {
    open.current = visible;
  }, [visible]);
  const total = getProSessions().filter((s) => !s.hidden).length;

  useEffect(() => {
    if (!visible) return;
    setState("idle");
    resetVideos(session.key); // every visit starts fresh: no saved progress
    preloadRewarded();
    trackEvent("Pro Unlock Sheet Viewed", { session: session.key, source });
  }, [visible, session?.key, source]);

  const goPro = () => {
    tapHaptic();
    trackEvent("Pro Unlock Go Pro Tapped", { session: session?.key, source });
    onClose?.();
    setTimeout(() => openPro(router, `unlock_${source}`), 250);
  };

  const watch = async () => {
    if (state === "loading") return;
    tapHaptic();
    trackEvent("Pro Unlock Video Tapped", { session: session.key, source });
    const key = session.key;
    // Plays every remaining video in a row: no second tap between them.
    for (;;) {
      setState("loading");
      const res = await showRewardedForUnlock();
      if (!open.current) return;
      if (!res.earned) {
        warningHaptic();
        trackEvent("Pro Unlock Video Failed", { session: key, reason: res.reason, watched: videosWatched(key) });
        setState(res.reason === "no_fill" ? "no_fill" : "closed");
        return;
      }
      const r = recordVideo(key);
      if (r.unlocked) break;
      trackEvent("Pro Unlock Video Watched", { session: key, n: r.watched });
    }
    successHaptic();
    trackEvent("Pro Session Unlocked By Video", { session: key, source });
    setState("done");
    setTimeout(() => {
      onClose?.();
      onUnlocked?.(session);
    }, 900);
  };

  if (!session) return null;
  // Portrait art sits beside the title; a plan with only a wide text poster
  // (Kegel) shows it whole across the top instead.
  const poster = session.tallImg || session.headerImg || session.img;
  const wide = !session.tallImg && !session.headerImg;
  const tags = [
    ["time-outline", `${session.minutes} min`],
    ["barbell-outline", `${session.workoutList.length} moves`],
    ["flame-outline", `${session.calories} kcal`],
  ];
  const busy = state === "loading";

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={busy ? undefined : onClose} />
        <View style={[styles.sheet, { marginBottom: 12 + insets.bottom }]}>
          <Pressable
            onPress={onClose}
            disabled={busy}
            hitSlop={10}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={ms(18)} color={colors.textMuted} />
          </Pressable>

          {wide ? (
            <View style={styles.widePoster}>
              <Image source={poster} style={StyleSheet.absoluteFill} contentFit="contain" />
              <View style={styles.lock}>
                <Ionicons name={state === "done" ? "lock-open" : "lock-closed"} size={ms(12)} color="#FFFFFF" />
              </View>
            </View>
          ) : null}

          {/* The same poster as the Discover card, with the basics beside it */}
          <View style={[styles.head, wide && styles.headWide]}>
            {wide ? null : (
            <View style={styles.posterWrap}>
              <Image
                source={poster}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition={session.tallTop ? "top" : "center"}
              />
              <View style={styles.lock}>
                <Ionicons name={state === "done" ? "lock-open" : "lock-closed"} size={ms(12)} color="#FFFFFF" />
              </View>
            </View>
            )}
            <View style={styles.headText}>
              <Text style={styles.title} numberOfLines={2}>
                {session.bodyPart}
              </Text>
              {session.difficulty ? <Text style={styles.level}>{session.difficulty}</Text> : null}
              <View style={styles.tags}>
                {tags.map(([icon, label]) => (
                  <View key={label} style={styles.tag}>
                    <Ionicons name={icon} size={ms(12)} color={colors.primary} />
                    <Text style={styles.tagText}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* What you get from it, as tags */}
          {session.perks?.length ? (
            <View style={[styles.tags, styles.perks]}>
              {session.perks.map((p) => (
                <View key={p.label} style={[styles.tag, styles.perkTag]}>
                  <Ionicons name={p.icon} size={ms(12)} color={colors.success} />
                  <Text style={styles.tagText}>{p.label}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {state === "done" ? (
            <View style={styles.doneRow}>
              <Ionicons name="checkmark-circle" size={ms(22)} color={colors.success} />
              <Text style={styles.doneText}>Unlocked · let&apos;s go!</Text>
            </View>
          ) : (
            <>
              {/* 1 — Free: one rewarded ad (2 short videos) unlocks one play */}
              <Pressable
                onPress={watch}
                disabled={busy}
                style={({ pressed }) => [styles.videoBtn, pressed && { opacity: 0.9 }]}
                accessibilityRole="button"
                accessibilityLabel={`Free. Watch ${VIDEOS_PER_PLAY} short videos to unlock this session once`}
              >
                {busy ? <ActivityIndicator color={BLUE} /> : <Ionicons name="play-circle" size={ms(26)} color={BLUE} />}
                <View style={{ flex: 1 }}>
                  <View style={styles.videoTitleRow}>
                    <Text style={styles.videoText}>{busy ? "Loading video…" : `Watch ${VIDEOS_PER_PLAY} short videos`}</Text>
                  </View>
                  <Text style={styles.videoSub}>Back to back · unlocks this session once</Text>
                </View>
                {/* FREE, impossible to miss */}
                <View style={styles.freeBadge}>
                  <Text style={styles.freeText}>FREE</Text>
                </View>
              </Pressable>

              {state === "no_fill" || state === "closed" ? (
                <Text style={styles.hint}>
                  {state === "no_fill"
                    ? "No video right now — try again in a minute."
                    : "Watch to the end to unlock."}
                </Text>
              ) : null}

              {/* Two separate choices: a clear "or" between them */}
              <View style={styles.or}>
                <View style={styles.orLine} />
                <Text style={styles.orText}>or</Text>
                <View style={styles.orLine} />
              </View>

              {/* 2 — Pro: everything, no videos */}
              <Pressable onPress={goPro} style={({ pressed }) => [pressed && { opacity: 0.92 }]} accessibilityRole="button">
                <LinearGradient
                  colors={["#FF8A4C", "#FF6B35"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.proRow}
                >
                  <View style={styles.proIcon}>
                    <Ionicons name="diamond" size={ms(17)} color="#FF6B35" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.proTitle}>{PRO_SALES_OPEN ? "Go Pro · no videos" : "Pro · coming soon"}</Text>
                    <Text style={styles.proSub}>
                      {PRO_SALES_OPEN ? `All ${total} sessions · unlimited Jack · no ads` : "Pre-register free for early access"}
                    </Text>
                  </View>
                  <Ionicons name="arrow-forward" size={ms(18)} color="#FFFFFF" />
                </LinearGradient>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  // A floating card: rounded on every corner, inset from the screen edges.
  sheet: {
    backgroundColor: colors.card,
    borderRadius: 24,
    marginHorizontal: 12,
    padding: 16,
  },
  close: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 2,
    width: ms(30),
    height: ms(30),
    borderRadius: ms(15),
    backgroundColor: colors.screen,
    alignItems: "center",
    justifyContent: "center",
  },
  head: { flexDirection: "row", gap: 14, paddingRight: ms(30) },
  headWide: { paddingRight: 0, marginTop: 12 },
  widePoster: {
    width: "100%",
    aspectRatio: 1200 / 593,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    marginTop: ms(28),
  },
  posterWrap: {
    width: ms(104),
    aspectRatio: 4 / 5,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: colors.screen,
  },
  lock: {
    position: "absolute",
    top: 6,
    left: 6,
    width: ms(24),
    height: ms(24),
    borderRadius: ms(12),
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  headText: { flex: 1, justifyContent: "center" },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(17), color: colors.text, lineHeight: ms(22) },
  level: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textMuted, marginTop: 2 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
  },
  perks: { marginTop: 14 },
  perkTag: { backgroundColor: colors.screen, borderWidth: 1, borderColor: colors.hairline },
  tagText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11.5), color: colors.text },
  videoBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: ms(58),
    borderRadius: 16,
    paddingHorizontal: 14,
    marginTop: 18,
    backgroundColor: "#E0F2FE",
    borderWidth: 1.5,
    borderColor: "#7DD3FC",
  },
  videoText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14.5), color: "#075985" },
  videoSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: "#0369A1", marginTop: 1 },
  videoTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  freeBadge: {
    backgroundColor: "#16A34A",
    borderRadius: 999,
    paddingHorizontal: ms(11),
    paddingVertical: ms(5),
    shadowColor: "#16A34A",
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  freeText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(12.5), color: "#FFFFFF", letterSpacing: 0.6 },
  hint: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: "#B45309", textAlign: "center", marginTop: 8 },
  or: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 14 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.hairline },
  orText: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: colors.textMuted },
  proRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 16,
    paddingHorizontal: 14,
    minHeight: ms(58),
  },
  proIcon: {
    width: ms(34),
    height: ms(34),
    borderRadius: ms(11),
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  proTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14.5), color: "#FFFFFF" },
  proSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: "#FFF1E8", marginTop: 1 },
  doneRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 18 },
  doneText: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text },
});

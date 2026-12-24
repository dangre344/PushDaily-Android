import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import LottieView from "lottie-react-native";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "../../constants/colors";
import { successHaptic, tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import {
  currentOffer,
  getPlans,
  isProActive,
  onProChange,
  planProps,
  purchasePlan,
  offerUrgency,
  purchasesAvailable,
} from "../../constants/pro";
import {
  claimStartupSlot,
  markOfferBought,
  markOfferDismissed,
  markOfferShown,
  offerDue,
  startupSlotTaken,
} from "../../constants/proOffer";
import { getProSessions } from "../../constants/proSessions";
import { PRO_SALES_OPEN } from "../../constants/proWaitlist";
import { FREE_CHATS_PER_DAY, PRO_CHATS_PER_DAY } from "../../constants/trainerAI";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const DELAY_MS = 3500; // after the home screen has settled

const fmtMoney = (n, currency) => {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return null;
  }
};

// Counts down only to a REAL deadline from RevenueCat (welcome offer window
// or an offering's ends_at). No deadline → no timer.
const parts = (msLeft) => {
  const s = Math.max(0, Math.floor(msLeft / 1000));
  return [
    [Math.floor(s / 86400), "DAYS"],
    [Math.floor((s % 86400) / 3600), "HRS"],
    [Math.floor((s % 3600) / 60), "MIN"],
    [s % 60, "SEC"],
  ];
};
const fmtDate = (t) => {
  try {
    return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  } catch {
    return "";
  }
};

// Looks per offer theme (RevenueCat offering metadata "theme").
export const THEMES = {
  default: {
    hero: ["#FF8A4C", "#FF6B35", "#E8452C"],
    cta: ["#FF8A4C", "#FF6B35", "#E8452C"],
    ctaText: "#FFFFFF",
    accent: "#FF6B35",
  },
  newyear: {
    hero: ["#1E1B4B", "#5B21B6", "#BE185D"],
    cta: ["#FDE68A", "#FBBF24", "#F59E0B"],
    ctaText: "#3B1D00",
    accent: "#7C3AED",
    fireworks: true,
  },
};

/** Gentle "breathing" + a light sweep across the main button. */
function useCtaMotion(on) {
  const pulse = useRef(new Animated.Value(0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return;
    let loops = [];
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (reduce || cancelled) return;
        loops = [
          Animated.loop(
            Animated.sequence([
              Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
              Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            ]),
          ),
          Animated.loop(
            Animated.sequence([
              Animated.timing(sweep, { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
              Animated.delay(1400),
              Animated.timing(sweep, { toValue: 0, duration: 0, useNativeDriver: true }),
            ]),
          ),
        ];
        loops.forEach((l) => l.start());
      });
    return () => {
      cancelled = true;
      loops.forEach((l) => l.stop());
    };
  }, [on, pulse, sweep]);
  return {
    scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] }),
    sweepX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-160, 420] }),
  };
}

/**
 * Start-up dialog that puts Pro's best real offer in front of free users:
 * the free trial (if Google Play says they're eligible), the yearly saving
 * against monthly, and what Pro unlocks. One tap opens Google Play's payment
 * sheet. Every price, trial and deadline comes live from Google Play via
 * RevenueCat; nothing here is invented. Gating: constants/proOffer.js.
 * `blocked` holds it back while another start-up overlay (tab tour) is up.
 */
export default function ProOfferDialog({ blocked = false }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState(null); // { yearly, monthly, offer }
  const [state, setState] = useState("idle"); // idle | buying | done
  const [now, setNow] = useState(Date.now());
  const tried = useRef(false);
  const shownAt = useRef(0);
  // Only over the home screen: never on top of a workout someone opened.
  const focused = useIsFocused();
  const hold = blocked || !focused;
  const holdRef = useRef(hold);
  holdRef.current = hold;

  useEffect(() => {
    if (hold || tried.current) return;
    let alive = true;
    const t = setTimeout(async () => {
      if (!alive || tried.current || holdRef.current) return;
      tried.current = true;
      try {
        if (!PRO_SALES_OPEN || !purchasesAvailable() || isProActive()) return;
        if (startupSlotTaken()) return;
        const plans = await getPlans();
        if (!alive || holdRef.current || isProActive() || !plans.length || startupSlotTaken()) return;
        // A new coupon / sale (e.g. NEWYEAR2027) gets its own announcement.
        const key = currentOffer.coupon || null;
        if (!offerDue(Date.now(), key)) return;
        const yearly = plans.find((p) => p.months >= 12) || plans[0];
        const monthly = plans.find((p) => p.months === 1 && p !== yearly) || null;
        if (!claimStartupSlot()) return;
        markOfferShown(Date.now(), key);
        shownAt.current = Date.now();
        setData({ yearly, monthly, offer: { ...currentOffer } });
        trackEvent("Pro Offer Shown", {
          trial: yearly.trialDays || 0,
          save_pct: yearly.savePct || 0,
          offer: currentOffer.reason,
          coupon: currentOffer.coupon,
          theme: currentOffer.theme,
          timer: !!currentOffer.endsAt,
        });
      } catch {}
    }, DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [hold]);

  // Bought somewhere else meanwhile (or restored): close quietly.
  useEffect(
    () =>
      onProChange((s) => {
        if (s.active) setData((d) => (d && state !== "done" ? null : d));
      }),
    [state],
  );

  const endsAt = data?.offer?.endsAt || null;
  const motion = useCtaMotion(!!data && state === "idle");
  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [endsAt]);

  if (!data) return null;
  const { yearly, monthly, offer } = data;
  const visible = true;
  const busy = state === "buying";
  const theme = THEMES[offer.theme] || THEMES.default;
  const ny = offer.theme === "newyear";
  const trial = yearly.trialDays || 0;
  const per = yearly.months > 1 ? yearly.perMonthNumber : null;
  const perText = per ? fmtMoney(per, yearly.currency) : null;
  // A Play offer price (coupon / sale) is shown with the normal price struck
  // through; otherwise the anchor is the real monthly price × 12, if higher.
  const intro = yearly.introPrice || null;
  // Biggest REAL comparison: 12 × monthly (labelled), else the normal price
  // an offer replaces. Never an invented list price.
  const anchor = yearly.anchorNumber ? fmtMoney(yearly.anchorNumber, yearly.currency) : intro ? yearly.price : null;
  const anchorNote = yearly.anchorNumber && yearly.monthlyPrice ? `12 × ${yearly.monthlyPrice} monthly` : null;
  const left = endsAt ? endsAt - now : 0;
  // Real end date; the countdown only shows in the last 3 days.
  const urg = offerUrgency(endsAt, now);
  const timerOn = urg.timer;
  const sessions = getProSessions().filter((s) => !s.hidden).length;
  const unit = yearly.months >= 12 ? "year" : yearly.months === 1 ? "month" : `${yearly.months} months`;

  const pill = ny
    ? "🎆 New Year offer"
    : offer.coupon
    ? `Coupon ${offer.coupon} applied`
    : offer.banner || (trial ? "LAUNCH OFFER" : yearly.savePct ? "BEST VALUE" : "PUSHDAILY PRO");
  const title = ny && yearly.introLabel
    ? "Start 2027 strong"
    : ny && trial
      ? `Start 2027 strong: ${trial} days free`
      : yearly.introLabel
    ? `Pro at ${yearly.introLabel}`
    : trial
      ? `Try Pro free for ${trial} days`
      : yearly.savePct
        ? `Save ${yearly.savePct}% with Pro`
        : "Unlock everything with Pro";
  const cta = busy ? "" : trial ? `Start my ${trial}-day free trial` : `Get Pro ${yearly.title.toLowerCase()}`;
  const terms = trial
    ? `No charge today. Then ${yearly.introLabel ? `${yearly.introLabel}, then ` : ""}${yearly.price}/${unit}, renews automatically until you cancel. Cancel anytime in Google Play.`
    : `${yearly.introLabel ? `${yearly.introLabel}, then ` : ""}${yearly.price}/${unit}, renews automatically until you cancel. Cancel anytime in Google Play.`;

  const perks = [
    ["flame", "28-Day Fat Loss program", "Daily plan, meal ideas & reminders"],
    ["chatbubbles", `${PRO_CHATS_PER_DAY} chats a day with Jack`, `${Math.round(PRO_CHATS_PER_DAY / FREE_CHATS_PER_DAY)}× more than the free plan`],
    ["lock-open", sessions ? `All ${sessions} Pro sessions` : "Every Pro session", "No videos to unlock"],
    ["sparkles", "No ads", "AI progress report & Train today, ad-free"],
  ];

  const close = (how) => {
    if (busy) return;
    markOfferDismissed();
    trackEvent("Pro Offer Closed", { how, seconds: Math.round((Date.now() - shownAt.current) / 1000) });
    setData(null);
  };

  const buy = async () => {
    if (busy) return;
    tapHaptic();
    trackEvent("Pro Offer CTA Tapped", { plan: yearly.id, trial });
    // Same names as the paywall, so one funnel covers every way to buy.
    const props = { ...planProps(yearly), source: "offer_dialog" };
    trackEvent("Purchase Started", props);
    setState("buying");
    const res = await purchasePlan(yearly);
    if (res.ok) {
      successHaptic();
      markOfferBought();
      trackEvent("Purchase Completed", { ...props, restored: !!res.restored });
      setState("idle");
      setData(null); // the Pro welcome screen opens on top
      return;
    }
    setState("idle");
    if (res.pending) {
      trackEvent("Purchase Pending", props);
      Alert.alert("Payment processing", "Pro will switch on automatically as soon as your payment is confirmed.");
      setData(null);
    } else if (res.error) {
      trackEvent("Purchase Failed", { ...props, code: res.code });
      Alert.alert("Purchase not completed", res.error);
    } else {
      trackEvent("Purchase Cancelled", props);
    }
  };

  const seePlans = () => {
    if (busy) return;
    tapHaptic();
    trackEvent("Pro Offer See Plans", {});
    setData(null);
    setTimeout(() => router.push({ pathname: "/pro/paywall", params: { source: "launch_offer" } }), 200);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => close("back")} statusBarTranslucent>
      {/* Clear of the status and navigation bars; a tall card scrolls inside. */}
      <View style={[styles.backdrop, { paddingTop: insets.top + ms(8), paddingBottom: insets.bottom + ms(8) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close("backdrop")} />
        <View style={styles.card}>
          {state === "done" ? (
            <View style={styles.done}>
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <LottieView
                  source={require("../../assets/animations/congrats.json")}
                  autoPlay
                  loop={false}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                />
              </View>
              <View style={styles.doneIcon}>
                <Ionicons name="checkmark" size={ms(34)} color="#FFFFFF" />
              </View>
              <Text style={styles.doneTitle}>You&apos;re Pro! 🎉</Text>
              <Text style={styles.doneSub}>Everything is unlocked. Start with Day 1 of the 28-Day Fat Loss program.</Text>
              <Pressable style={[styles.ctaWrap, styles.stretch]} onPress={() => setData(null)} accessibilityRole="button">
                <LinearGradient colors={theme.cta} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cta}>
                  <Text style={[styles.ctaText, { color: theme.ctaText }]}>Let&apos;s go</Text>
                </LinearGradient>
              </Pressable>
            </View>
          ) : (
            <>
              <ScrollView style={styles.scroll} bounces={false} showsVerticalScrollIndicator={false}>
              <LinearGradient colors={theme.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
                <View style={styles.glowA} />
                <View style={styles.glowB} />
                {theme.fireworks ? (
                  <View style={StyleSheet.absoluteFill} pointerEvents="none">
                    <LottieView
                      source={require("../../assets/animations/fireworks.json")}
                      autoPlay
                      loop
                      style={StyleSheet.absoluteFill}
                      resizeMode="cover"
                    />
                  </View>
                ) : null}
                <View style={styles.heroTop}>
                  <View style={styles.pill}>
                    {ny ? null : <Ionicons name="diamond" size={ms(11)} color={theme.accent} />}
                    <Text style={[styles.pillText, { color: theme.accent }]}>{String(pill).toUpperCase()}</Text>
                  </View>
                  <Pressable
                    onPress={() => close("x")}
                    hitSlop={12}
                    style={styles.close}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                  >
                    <Ionicons name="close" size={ms(18)} color="#FFFFFF" />
                  </Pressable>
                </View>
                <Text style={styles.title}>{title}</Text>
                <View style={styles.priceRow}>
                  {anchor ? <Text style={styles.anchor}>{anchor}</Text> : null}
                  <Text style={styles.price}>
                    {intro || yearly.price}
                    <Text style={styles.priceUnit}>{intro ? ` first ${unit}` : ` / ${unit}`}</Text>
                  </Text>
                  {yearly.anchorPct >= 10 || offer.badge ? (
                    <View style={styles.save}>
                      <Text style={styles.saveText}>
                        {yearly.anchorPct >= 10 ? `SAVE ${yearly.anchorPct}%` : String(offer.badge).toUpperCase()}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {anchorNote ? <Text style={styles.anchorNote}>Crossed-out price: {anchorNote}</Text> : null}
                {intro ? null : perText ? <Text style={styles.perMonth}>Just {perText} a month</Text> : null}
                {offer.coupon ? (
                  <View style={styles.couponChip}>
                    <Ionicons name="pricetag" size={ms(12)} color="#FDE68A" />
                    <Text style={styles.couponChipText}>
                      Code <Text style={styles.couponCode}>{offer.coupon}</Text> applied
                    </Text>
                  </View>
                ) : null}
                {urg.level === "soft" ? (
                  <View style={styles.softChip}>
                    <Ionicons name="flash" size={ms(12)} color="#FDE68A" />
                    <Text style={styles.softChipText}>{urg.label}</Text>
                  </View>
                ) : null}
                {timerOn ? (
                  <View style={styles.countWrap} accessibilityLabel={`${urg.label}. Offer ends ${fmtDate(endsAt)}`}>
                    <Text style={styles.countLabel}>
                      {urg.level === "last" ? "⏰ Last day · offer ends in" : `⏰ ${urg.label} · ends ${fmtDate(endsAt)}`}
                    </Text>
                    <View style={styles.countRow}>
                      {parts(left).map(([n, label]) => (
                        <View key={label} style={styles.countTile}>
                          <Text style={styles.countNum}>{String(n).padStart(2, "0")}</Text>
                          <Text style={styles.countUnit}>{label}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </LinearGradient>

              <View style={styles.body}>
                {perks.map(([icon, head, sub]) => (
                  <View key={head} style={styles.perk}>
                    <View style={styles.perkIcon}>
                      <Ionicons name={icon} size={ms(16)} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.perkHead}>{head}</Text>
                      <Text style={styles.perkSub}>{sub}</Text>
                    </View>
                    <Ionicons name="checkmark-circle" size={ms(18)} color={colors.success} />
                  </View>
                ))}
              </View>
              </ScrollView>

              {/* Always on screen: buy, terms and the way out. */}
              <View style={styles.actions}>
                <Animated.View style={{ transform: [{ scale: motion.scale }] }}>
                  <Pressable
                    style={[styles.ctaWrap, busy && { opacity: 0.85 }]}
                    onPress={buy}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={cta || "Opening Google Play"}
                  >
                    <LinearGradient colors={theme.cta} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cta}>
                      {busy ? (
                        <ActivityIndicator color={theme.ctaText} />
                      ) : (
                        <Text style={[styles.ctaText, { color: theme.ctaText }]}>{cta}</Text>
                      )}
                      <Animated.View
                        pointerEvents="none"
                        style={[styles.sweep, { transform: [{ translateX: motion.sweepX }, { rotate: "18deg" }] }]}
                      />
                    </LinearGradient>
                  </Pressable>
                </Animated.View>
                <Text style={styles.terms}>{terms}</Text>

                <View style={styles.links}>
                  <Pressable onPress={seePlans} hitSlop={8} disabled={busy}>
                    <Text style={styles.link}>See all plans</Text>
                  </Pressable>
                  <Text style={styles.dot}>·</Text>
                  <Pressable onPress={() => close("not_now")} hitSlop={8} disabled={busy}>
                    <Text style={styles.linkMuted}>Not now</Text>
                  </Pressable>
                </View>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10,12,20,0.62)",
    justifyContent: "center",
    paddingHorizontal: ms(20),
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  actions: { paddingHorizontal: ms(18), paddingBottom: ms(16) },
  card: {
    flexShrink: 1,
    backgroundColor: colors.card,
    borderRadius: ms(24),
    overflow: "hidden",
    maxWidth: 460,
    width: "100%",
    alignSelf: "center",
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  hero: { paddingHorizontal: ms(20), paddingTop: ms(16), paddingBottom: ms(18), overflow: "hidden" },
  glowA: {
    position: "absolute",
    width: ms(180),
    height: ms(180),
    borderRadius: ms(90),
    backgroundColor: "rgba(255,255,255,0.12)",
    top: -ms(70),
    right: -ms(50),
  },
  glowB: {
    position: "absolute",
    width: ms(120),
    height: ms(120),
    borderRadius: ms(60),
    backgroundColor: "rgba(255,210,63,0.18)",
    bottom: -ms(50),
    left: -ms(30),
  },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(5),
    backgroundColor: "#FFFFFF",
    borderRadius: ms(999),
    paddingHorizontal: ms(10),
    paddingVertical: ms(4),
  },
  pillText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10.5), color: "#FF6B35", letterSpacing: 0.8 },
  close: {
    width: ms(30),
    height: ms(30),
    borderRadius: ms(15),
    backgroundColor: "rgba(0,0,0,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(25),
    lineHeight: ms(31),
    color: "#FFFFFF",
    marginTop: ms(14),
  },
  priceRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: ms(8), marginTop: ms(8) },
  anchorNote: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(10.5), color: "rgba(255,255,255,0.75)", textAlign: "center", marginTop: ms(2) },
  anchor: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(14),
    color: "rgba(255,255,255,0.75)",
    textDecorationLine: "line-through",
  },
  price: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(18), color: "#FFFFFF" },
  priceUnit: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: "rgba(255,255,255,0.9)" },
  save: { backgroundColor: "#FFD23F", borderRadius: ms(6), paddingHorizontal: ms(7), paddingVertical: ms(2) },
  saveText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10.5), color: "#7A2E00", letterSpacing: 0.5 },
  perMonth: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: "rgba(255,255,255,0.92)", marginTop: ms(2) },
  timer: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(5),
    alignSelf: "flex-start",
    backgroundColor: "rgba(0,0,0,0.2)",
    borderRadius: ms(8),
    paddingHorizontal: ms(8),
    paddingVertical: ms(4),
    marginTop: ms(10),
  },
  timerText: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: "#FFFFFF" },
  body: { paddingHorizontal: ms(18), paddingTop: ms(14) },
  perk: { flexDirection: "row", alignItems: "center", gap: ms(12), paddingVertical: ms(7) },
  perkIcon: {
    width: ms(34),
    height: ms(34),
    borderRadius: ms(10),
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  perkHead: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.textStrong },
  perkSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textMuted, marginTop: ms(1) },
  stretch: { alignSelf: "stretch" },
  sweep: {
    position: "absolute",
    top: -20,
    bottom: -20,
    left: 0,
    width: ms(46),
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  couponChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(5),
    alignSelf: "flex-start",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(253,230,138,0.85)",
    backgroundColor: "rgba(0,0,0,0.18)",
    borderRadius: ms(8),
    paddingHorizontal: ms(8),
    paddingVertical: ms(4),
    marginTop: ms(10),
  },
  couponChipText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: "#FFFFFF" },
  couponCode: { fontFamily: "OpenSans_800ExtraBold", color: "#FDE68A", letterSpacing: 0.8 },
  countWrap: { marginTop: ms(12) },
  softChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 5,
    marginTop: ms(10),
    paddingHorizontal: ms(10),
    paddingVertical: ms(4),
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  softChipText: { fontFamily: "OpenSans_700Bold", fontSize: ms(11.5), color: "#FDE68A" },
  countLabel: { fontFamily: "OpenSans_700Bold", fontSize: ms(11.5), color: "rgba(255,255,255,0.9)", marginBottom: ms(6) },
  countRow: { flexDirection: "row", gap: ms(6) },
  countTile: {
    minWidth: ms(48),
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: ms(10),
    paddingVertical: ms(5),
  },
  countNum: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(18), color: "#FFFFFF" },
  countUnit: { fontFamily: "OpenSans_700Bold", fontSize: ms(9), color: "rgba(255,255,255,0.8)", letterSpacing: 0.6 },
  ctaWrap: { marginTop: ms(14), borderRadius: ms(14), overflow: "hidden" },
  cta: { height: ms(52), alignItems: "center", justifyContent: "center", paddingHorizontal: ms(16) },
  ctaText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(16), color: "#FFFFFF" },
  terms: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(11),
    lineHeight: ms(15),
    color: colors.textMuted,
    textAlign: "center",
    marginTop: ms(8),
  },
  links: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: ms(8), marginTop: ms(12) },
  link: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.primary },
  linkMuted: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.textMuted },
  dot: { color: colors.textMuted, fontSize: ms(13) },
  done: { alignItems: "center", paddingHorizontal: ms(22), paddingVertical: ms(26), overflow: "hidden" },
  doneIcon: {
    width: ms(64),
    height: ms(64),
    borderRadius: ms(32),
    backgroundColor: colors.success,
    alignItems: "center",
    justifyContent: "center",
  },
  doneTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(22), color: colors.textStrong, marginTop: ms(14) },
  doneSub: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(14),
    lineHeight: ms(20),
    color: colors.textMuted,
    textAlign: "center",
    marginTop: ms(6),
  },
});

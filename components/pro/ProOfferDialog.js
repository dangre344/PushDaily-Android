import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../../constants/colors";
import { successHaptic, tapHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import {
  currentOffer,
  getPlans,
  isProActive,
  onProChange,
  purchasePlan,
  purchasesAvailable,
} from "../../constants/pro";
import { claimStartupSlot, markOfferBought, markOfferShown, offerDue, startupSlotTaken } from "../../constants/proOffer";
import { getProSessions } from "../../constants/proSessions";
import { PRO_SALES_OPEN } from "../../constants/proWaitlist";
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
const fmtLeft = (msLeft) => {
  const s = Math.max(0, Math.floor(msLeft / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const p = (n) => String(n).padStart(2, "0");
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h > 0 ? `${h}:${p(m)}:${p(s % 60)}` : `${p(m)}:${p(s % 60)}`;
};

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
        if (startupSlotTaken() || !offerDue()) return;
        const plans = await getPlans();
        if (!alive || holdRef.current || isProActive() || !plans.length || startupSlotTaken()) return;
        const yearly = plans.find((p) => p.months >= 12) || plans[0];
        const monthly = plans.find((p) => p.months === 1 && p !== yearly) || null;
        if (!claimStartupSlot()) return;
        markOfferShown();
        shownAt.current = Date.now();
        setData({ yearly, monthly, offer: { ...currentOffer } });
        trackEvent("Pro Offer Shown", {
          trial: yearly.trialDays || 0,
          save_pct: yearly.savePct || 0,
          offer: currentOffer.reason,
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
  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [endsAt]);

  if (!data) return null;
  const { yearly, monthly, offer } = data;
  const visible = true;
  const busy = state === "buying";
  const trial = yearly.trialDays || 0;
  const per = yearly.months > 1 ? yearly.perMonthNumber : null;
  const perText = per ? fmtMoney(per, yearly.currency) : null;
  // The anchor is the real monthly price × 12, shown only when it's higher.
  const anchor =
    monthly && yearly.months === 12 && monthly.priceNumber * 12 > yearly.priceNumber
      ? fmtMoney(monthly.priceNumber * 12, yearly.currency)
      : null;
  const left = endsAt ? endsAt - now : 0;
  const timerOn = endsAt && left > 0;
  const sessions = getProSessions().filter((s) => !s.hidden).length;
  const unit = yearly.months >= 12 ? "year" : yearly.months === 1 ? "month" : `${yearly.months} months`;

  const pill = offer.banner || (trial ? "LAUNCH OFFER" : yearly.savePct ? "BEST VALUE" : "PUSHDAILY PRO");
  const title = yearly.introLabel
    ? `Pro at ${yearly.introLabel}`
    : trial
      ? `Try Pro free for ${trial} days`
      : yearly.savePct
        ? `Save ${yearly.savePct}% with Pro`
        : "Unlock everything with Pro";
  const cta = busy ? "" : trial ? `Start my ${trial}-day free trial` : `Get Pro ${yearly.title.toLowerCase()}`;
  const terms = trial
    ? `No charge today. Then ${yearly.price}/${unit}, renews automatically until you cancel. Cancel anytime in Google Play.`
    : `${yearly.introLabel ? `${yearly.introLabel}, then ` : ""}${yearly.price}/${unit}, renews automatically until you cancel. Cancel anytime in Google Play.`;

  const perks = [
    ["flame", "28-Day Fat Loss program", "Daily plan, meal ideas & reminders"],
    ["chatbubbles", "Unlimited chats with Jack", "Your AI coach, any time"],
    ["lock-open", sessions ? `All ${sessions} Pro sessions` : "Every Pro session", "No videos to unlock"],
    ["sparkles", "No ads", "Train without interruptions"],
  ];

  const close = (how) => {
    if (busy) return;
    trackEvent("Pro Offer Closed", { how, seconds: Math.round((Date.now() - shownAt.current) / 1000) });
    setData(null);
  };

  const buy = async () => {
    if (busy) return;
    tapHaptic();
    trackEvent("Pro Offer CTA Tapped", { plan: yearly.id, trial });
    setState("buying");
    const res = await purchasePlan(yearly);
    if (res.ok) {
      successHaptic();
      markOfferBought();
      trackEvent("Pro Offer Purchased", { plan: yearly.id, trial, restored: !!res.restored });
      setState("done");
      return;
    }
    setState("idle");
    if (res.pending) {
      Alert.alert("Payment processing", "Pro will switch on automatically as soon as your payment is confirmed.");
      setData(null);
    } else if (res.error) {
      trackEvent("Pro Offer Purchase Failed", { plan: yearly.id });
      Alert.alert("Purchase not completed", res.error);
    } else {
      trackEvent("Pro Offer Purchase Cancelled", { plan: yearly.id });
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
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close("backdrop")} />
        <View style={styles.card}>
          {state === "done" ? (
            <View style={styles.done}>
              <View style={styles.doneIcon}>
                <Ionicons name="checkmark" size={ms(34)} color="#FFFFFF" />
              </View>
              <Text style={styles.doneTitle}>You&apos;re Pro! 🎉</Text>
              <Text style={styles.doneSub}>Everything is unlocked. Start with Day 1 of the 28-Day Fat Loss program.</Text>
              <Pressable style={[styles.ctaWrap, styles.stretch]} onPress={() => setData(null)} accessibilityRole="button">
                <LinearGradient colors={["#FF8A4C", "#FF6B35", "#E8452C"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cta}>
                  <Text style={styles.ctaText}>Let&apos;s go</Text>
                </LinearGradient>
              </Pressable>
            </View>
          ) : (
            <>
              <LinearGradient colors={["#FF8A4C", "#FF6B35", "#E8452C"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
                <View style={styles.glowA} />
                <View style={styles.glowB} />
                <View style={styles.heroTop}>
                  <View style={styles.pill}>
                    <Ionicons name="diamond" size={ms(11)} color="#FF6B35" />
                    <Text style={styles.pillText}>{String(pill).toUpperCase()}</Text>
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
                    {yearly.price}
                    <Text style={styles.priceUnit}> / {unit}</Text>
                  </Text>
                  {yearly.savePct >= 10 ? (
                    <View style={styles.save}>
                      <Text style={styles.saveText}>SAVE {yearly.savePct}%</Text>
                    </View>
                  ) : null}
                </View>
                {perText ? <Text style={styles.perMonth}>Just {perText} a month</Text> : null}
                {timerOn ? (
                  <View style={styles.timer}>
                    <Ionicons name="time-outline" size={ms(13)} color="#FFFFFF" />
                    <Text style={styles.timerText}>Offer ends in {fmtLeft(left)}</Text>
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

                <Pressable
                  style={[styles.ctaWrap, busy && { opacity: 0.85 }]}
                  onPress={buy}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={cta || "Opening Google Play"}
                >
                  <LinearGradient colors={["#FF8A4C", "#FF6B35", "#E8452C"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cta}>
                    {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.ctaText}>{cta}</Text>}
                  </LinearGradient>
                </Pressable>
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
  card: {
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
  body: { paddingHorizontal: ms(18), paddingTop: ms(14), paddingBottom: ms(16) },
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
  done: { alignItems: "center", paddingHorizontal: ms(22), paddingVertical: ms(26) },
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

import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Modal,
  Pressable,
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
  purchasesAvailable,
} from "../../constants/pro";
import {
  markNudgeDismissed,
  markNudgeOpened,
  markNudgeShown,
  markOfferBought,
  noteFirstSeen,
  nudgeDue,
  offerHeadline,
  startupSlotTaken,
} from "../../constants/proOffer";
import { PRO_SALES_OPEN } from "../../constants/proWaitlist";
import { PRO_CHATS_PER_DAY } from "../../constants/trainerAI";
import { scaling } from "../../constants/useScaling";
import { THEMES } from "./ProOfferDialog";

const ms = (n) => scaling().moderateScale(n);

// Tabs where the reminder may appear (Profile already has its own offer card).
const TABS = ["Workouts", "Discover", "Report"];
const DELAY_MS = 6000; // after the start-up dialog's slot (3.5 s) is decided
const VISIBLE_MS = 12000; // then it tucks itself away
const TAB_BAR = ms(66);
let launchChecked = false; // one try per app launch

const offerKey = (o) => o.coupon || o.theme || o.banner || o.reason || "offer";

const endsText = (t, now = Date.now()) => {
  const d = new Date(t);
  const today = new Date(now);
  const tomorrow = new Date(now + 86400000);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, today)) return "ends today";
  if (same(d, tomorrow)) return "ends tomorrow";
  try {
    return `ends ${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  } catch {
    return "";
  }
};

const reduceMotion = () => AccessibilityInfo.isReduceMotionEnabled().catch(() => false);

/**
 * A small, rare reminder above the tab bar that a real yearly offer is live.
 * Tapping it opens the offer with a short reveal animation. How often it may
 * appear: nudgeDueFor in constants/proOffer.js. Every price, deadline and
 * badge comes live from Google Play / RevenueCat; nothing is invented, and the
 * reveal always shows the same offer the paywall shows.
 */
export default function OfferNudge({ tab, blocked = false }) {
  const focused = useIsFocused();
  const [data, setData] = useState(null); // { yearly, monthly, offer, headline, key, final }
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);
  const shownAt = useRef(0);
  const anim = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;

  const allowed = TABS.includes(tab) && focused && !blocked;
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;

  useEffect(() => {
    noteFirstSeen();
  }, []);

  // Decide once per launch, on an allowed tab, after the start-up dialog.
  useEffect(() => {
    if (!allowed || launchChecked) return;
    let alive = true;
    const t = setTimeout(async () => {
      if (!alive || !allowedRef.current || launchChecked) return;
      launchChecked = true;
      try {
        if (!PRO_SALES_OPEN || !purchasesAvailable() || isProActive()) return;
        if (startupSlotTaken()) return; // the offer dialog or another prompt already showed
        const plans = await getPlans();
        if (!alive || !allowedRef.current || isProActive() || !plans.length) return;
        const offer = { ...currentOffer };
        const headline = offerHeadline(plans, offer);
        if (!headline) return; // no real offer to remind about
        const key = offerKey(offer);
        const due = nudgeDue(Date.now(), { key, endsAt: offer.endsAt });
        if (!due) return;
        const yearly = plans.find((p) => p.months >= 12) || plans[0];
        const monthly = plans.find((p) => p.months === 1 && p !== yearly) || null;
        markNudgeShown(Date.now(), { key, final: due.final });
        shownAt.current = Date.now();
        setData({ yearly, monthly, offer, headline, key, final: due.final });
        trackEvent("Offer Nudge Shown", { tab, final: due.final, offer: offer.reason, coupon: offer.coupon, theme: offer.theme });
      } catch {}
    }, DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [allowed, tab]);

  // Slide in, then tuck away after a while. Leaving to another tab hides it.
  const visible = !!data && !gone && !open && allowed;
  useEffect(() => {
    if (!data || gone) return;
    Animated.spring(anim, { toValue: visible ? 1 : 0, useNativeDriver: true, tension: 70, friction: 10 }).start();
  }, [visible, data, gone, anim]);
  useEffect(() => {
    if (!data || gone || open) return;
    const t = setTimeout(() => {
      setGone(true);
      trackEvent("Offer Nudge Closed", { how: "timeout" });
    }, VISIBLE_MS);
    return () => clearTimeout(t);
  }, [data, gone, open]);
  useEffect(() => {
    if (!tab || TABS.includes(tab) || !data || gone) return;
    setGone(true); // went to Profile / Event: don't bring it back
  }, [tab, data, gone]);

  // Slow turn of the little orb while the card is up.
  useEffect(() => {
    if (!visible) return;
    let loop;
    reduceMotion().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: true }));
      loop.start();
    });
    return () => loop && loop.stop();
  }, [visible, spin]);

  // Bought elsewhere (paywall, Profile): disappear.
  useEffect(() => onProChange((s) => s.active && setGone(true)), []);

  if (!data) return null;

  const dismiss = () => {
    tapHaptic();
    markNudgeDismissed(data.key);
    trackEvent("Offer Nudge Closed", { how: "x", seconds: Math.round((Date.now() - shownAt.current) / 1000) });
    setGone(true);
  };
  const openIt = () => {
    tapHaptic();
    markNudgeOpened(data.key);
    trackEvent("Offer Nudge Opened", { tab, final: data.final });
    setOpen(true);
  };

  const theme = THEMES[data.offer.theme] || THEMES.default;
  const ends = data.offer.endsAt ? endsText(data.offer.endsAt) : "";
  const title = data.final && ends ? `Last chance: offer ${ends}` : data.headline.label;

  return (
    <>
      {!gone && !open ? (
        <Animated.View
          pointerEvents={visible ? "box-none" : "none"}
          style={[
            styles.wrap,
            {
              opacity: anim,
              transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [ms(30), 0] }) }],
            },
          ]}
        >
          <Pressable onPress={openIt} style={styles.nudge} accessibilityRole="button" accessibilityLabel={`${title}. Open the yearly Pro offer`}>
            <Animated.View
              style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}
            >
              <LinearGradient colors={theme.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.orbSmall}>
                <Ionicons name="gift" size={ms(17)} color="#FFFFFF" />
              </LinearGradient>
            </Animated.View>
            <View style={styles.nudgeText}>
              <Text style={styles.nudgeTitle} numberOfLines={1}>
                {title}
              </Text>
              <Text style={styles.nudgeSub} numberOfLines={1}>
                Yearly Pro · tap to open
              </Text>
            </View>
          </Pressable>
          <Pressable onPress={dismiss} hitSlop={10} style={styles.x} accessibilityRole="button" accessibilityLabel="Close reminder">
            <Ionicons name="close" size={ms(15)} color={colors.textLight} />
          </Pressable>
        </Animated.View>
      ) : null}
      {open ? (
        <OfferReveal
          data={data}
          theme={theme}
          onClose={(how) => {
            setOpen(false);
            setGone(true);
            if (how) trackEvent("Offer Reveal Closed", { how });
          }}
        />
      ) : null}
    </>
  );
}

const DOTS = 8;

/**
 * The offer, revealed: a gift orb spins with two orbiting sparks, bursts, and
 * the offer card rises in its place. Reduce-motion skips straight to the card;
 * a tap during the spin does too. The terms sit right under the buy button.
 */
function OfferReveal({ data, theme, onClose }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { yearly, monthly, offer, headline } = data;
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const spin = useRef(new Animated.Value(0)).current;
  const orbIn = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const card = useRef(new Animated.Value(0)).current;
  const running = useRef(null);

  const showCard = () => {
    running.current?.stop();
    setRevealed(true);
    Animated.parallel([
      Animated.timing(burst, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(card, { toValue: 1, useNativeDriver: true, tension: 60, friction: 9 }),
    ]).start();
    successHaptic();
  };

  useEffect(() => {
    let alive = true;
    reduceMotion().then((reduce) => {
      if (!alive) return;
      if (reduce) {
        burst.setValue(1);
        card.setValue(1);
        setRevealed(true);
        return;
      }
      running.current = Animated.sequence([
        Animated.spring(orbIn, { toValue: 1, useNativeDriver: true, tension: 80, friction: 7 }),
        Animated.timing(spin, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      ]);
      running.current.start(({ finished }) => finished && alive && showCard());
    });
    return () => {
      alive = false;
      running.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unit = yearly.months >= 12 ? "year" : `${yearly.months} months`;
  const trial = yearly.trialDays || 0;
  const big = yearly.introPrice || (trial ? `${trial} days free` : yearly.price);
  const sub = yearly.introPrice
    ? `for the first ${unit}, then ${yearly.price}/${unit}`
    : trial
      ? `then ${yearly.price}/${unit}`
      : `per ${unit}${monthly && yearly.savePct ? `, ${yearly.savePct}% less than monthly` : ""}`;
  const terms = `${trial ? "No charge today. Then " : ""}${yearly.introLabel ? `${yearly.introLabel}, then ` : ""}${yearly.price}/${unit}, renews automatically until you cancel. Cancel anytime in Google Play.`;
  const ends = offer.endsAt ? endsText(offer.endsAt) : "";

  const buy = async () => {
    if (busy) return;
    tapHaptic();
    const props = { ...planProps(yearly), source: "offer_reveal" };
    trackEvent("Purchase Started", props);
    setBusy(true);
    const res = await purchasePlan(yearly);
    setBusy(false);
    if (res.ok) {
      successHaptic();
      markOfferBought();
      trackEvent("Purchase Completed", { ...props, restored: !!res.restored });
      setDone(true);
      return;
    }
    if (res.pending) {
      trackEvent("Purchase Pending", props);
      Alert.alert("Payment processing", "Pro will switch on automatically as soon as your payment is confirmed.");
      onClose(null);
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
    onClose("see_plans");
    setTimeout(() => router.push({ pathname: "/pro/paywall", params: { source: "offer_reveal" } }), 200);
  };
  const close = (how) => !busy && onClose(how);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "720deg"] });
  const orbit = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-540deg"] });
  const R = ms(62);

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => close("back")}>
      <View style={[styles.backdrop, { paddingTop: insets.top + ms(12), paddingBottom: insets.bottom + ms(12) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => (revealed ? close("backdrop") : showCard())} />

        {/* Spin + burst */}
        <View pointerEvents="none" style={styles.stage}>
          <Animated.View
            style={[
              styles.ring,
              {
                width: R * 2,
                height: R * 2,
                borderRadius: R,
                opacity: burst.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                transform: [{ rotate: orbit }, { scale: orbIn }],
              },
            ]}
          >
            <View style={[styles.spark, { top: -ms(5), left: R - ms(5), backgroundColor: theme.cta[1] }]} />
            <View style={[styles.spark, { bottom: -ms(5), left: R - ms(5), backgroundColor: "#FFFFFF" }]} />
          </Animated.View>
          <Animated.View
            style={{
              position: "absolute",
              opacity: burst.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 0.6, 0] }),
              transform: [
                { scale: Animated.multiply(orbIn, burst.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] })) },
                { rotate },
              ],
            }}
          >
            <LinearGradient colors={theme.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.orb}>
              <Ionicons name="gift" size={ms(40)} color="#FFFFFF" />
            </LinearGradient>
          </Animated.View>
          {Array.from({ length: DOTS }).map((_, i) => {
            const a = (i / DOTS) * Math.PI * 2;
            const d = burst.interpolate({ inputRange: [0, 1], outputRange: [0, ms(130)] });
            return (
              <Animated.View
                key={i}
                style={[
                  styles.dot,
                  {
                    backgroundColor: i % 2 ? theme.cta[1] : theme.hero[1],
                    opacity: burst.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                    transform: [
                      { translateX: Animated.multiply(d, Math.cos(a)) },
                      { translateY: Animated.multiply(d, Math.sin(a)) },
                    ],
                  },
                ]}
              />
            );
          })}
        </View>

        {/* The offer */}
        {revealed ? (
          <Animated.View
            style={[
              styles.card,
              {
                opacity: card,
                transform: [
                  { scale: card.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) },
                  { translateY: card.interpolate({ inputRange: [0, 1], outputRange: [ms(24), 0] }) },
                ],
              },
            ]}
          >
            {done ? (
              <View style={styles.body}>
                <Text style={styles.doneTitle}>You&apos;re Pro! 🎉</Text>
                <Text style={styles.doneSub}>Everything is unlocked. Start with Day 1 of a 28-day plan in Discover.</Text>
                <Pressable onPress={() => onClose("done")} style={styles.ctaWrap} accessibilityRole="button">
                  <LinearGradient colors={theme.cta} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cta}>
                    <Text style={[styles.ctaText, { color: theme.ctaText }]}>Let&apos;s go</Text>
                  </LinearGradient>
                </Pressable>
              </View>
            ) : (
              <>
                <LinearGradient colors={theme.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
                  <View style={styles.heroTop}>
                    <View style={styles.pill}>
                      <Text style={styles.pillText} numberOfLines={1}>
                        {headline.label}
                      </Text>
                    </View>
                    <Pressable onPress={() => close("x")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
                      <Ionicons name="close" size={ms(20)} color="#FFFFFF" />
                    </Pressable>
                  </View>
                  <Text style={styles.heroKicker}>Your yearly Pro offer</Text>
                  <View style={styles.priceRow}>
                    <Text style={styles.price}>{big}</Text>
                    {yearly.introPrice ? <Text style={styles.strike}>{yearly.price}</Text> : null}
                  </View>
                  <Text style={styles.heroSub}>{sub}</Text>
                  {offer.badge || ends ? (
                    <View style={styles.tags}>
                      {offer.badge ? (
                        <View style={styles.tag}>
                          <Text style={styles.tagText}>{offer.badge}</Text>
                        </View>
                      ) : null}
                      {ends ? (
                        <View style={styles.tag}>
                          <Ionicons name="time-outline" size={ms(11)} color="#FFFFFF" />
                          <Text style={styles.tagText}> Offer {ends}</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </LinearGradient>
                <View style={styles.body}>
                  {[
                    ["flame", "28-Day Fat Loss & Body Sculpt plans"],
                    ["chatbubbles", `Up to ${PRO_CHATS_PER_DAY} chats a day with Jack`],
                    ["sparkles", "Every Pro session, no ads"],
                  ].map(([icon, text]) => (
                    <View key={icon} style={styles.perk}>
                      <Ionicons name={icon} size={ms(16)} color={theme.accent} />
                      <Text style={styles.perkText}>{text}</Text>
                    </View>
                  ))}
                  <Pressable onPress={buy} disabled={busy} style={styles.ctaWrap} accessibilityRole="button">
                    <LinearGradient colors={theme.cta} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cta}>
                      {busy ? (
                        <ActivityIndicator color={theme.ctaText} />
                      ) : (
                        <Text style={[styles.ctaText, { color: theme.ctaText }]}>
                          {trial ? `Start my ${trial}-day free trial` : `Get yearly Pro for ${yearly.introPrice || yearly.price}`}
                        </Text>
                      )}
                    </LinearGradient>
                  </Pressable>
                  <Text style={styles.terms}>{terms}</Text>
                  <View style={styles.links}>
                    <Pressable onPress={seePlans} hitSlop={8} accessibilityRole="button">
                      <Text style={styles.link}>See all plans</Text>
                    </Pressable>
                    <Text style={styles.linkDot}>·</Text>
                    <Pressable onPress={() => close("later")} hitSlop={8} accessibilityRole="button">
                      <Text style={styles.link}>Maybe later</Text>
                    </Pressable>
                  </View>
                </View>
              </>
            )}
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: ms(12),
    bottom: TAB_BAR + ms(10),
    maxWidth: "74%",
    flexDirection: "row",
    alignItems: "center",
  },
  nudge: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.card,
    borderRadius: ms(30),
    paddingVertical: ms(7),
    paddingLeft: ms(7),
    paddingRight: ms(30),
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 8,
  },
  orbSmall: { width: ms(36), height: ms(36), borderRadius: ms(18), alignItems: "center", justifyContent: "center" },
  nudgeText: { marginLeft: ms(9), flexShrink: 1 },
  nudgeTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.text },
  nudgeSub: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11), color: colors.textLight, marginTop: ms(1) },
  x: {
    position: "absolute",
    right: ms(8),
    width: ms(22),
    height: ms(22),
    borderRadius: ms(11),
    alignItems: "center",
    justifyContent: "center",
  },

  backdrop: { flex: 1, backgroundColor: "rgba(10,10,20,0.72)", alignItems: "center", justifyContent: "center", paddingHorizontal: ms(20) },
  stage: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", borderWidth: 2, borderColor: "rgba(255,255,255,0.35)", borderStyle: "dashed" },
  spark: { position: "absolute", width: ms(10), height: ms(10), borderRadius: ms(5) },
  orb: {
    width: ms(92),
    height: ms(92),
    borderRadius: ms(46),
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.6)",
  },
  dot: { position: "absolute", width: ms(9), height: ms(9), borderRadius: ms(5) },

  card: { width: "100%", maxWidth: ms(380), backgroundColor: colors.card, borderRadius: ms(22), overflow: "hidden" },
  hero: { paddingHorizontal: ms(18), paddingTop: ms(14), paddingBottom: ms(16) },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pill: { backgroundColor: "rgba(255,255,255,0.18)", borderRadius: ms(20), paddingHorizontal: ms(10), paddingVertical: ms(4), flexShrink: 1, marginRight: ms(10) },
  pillText: { fontFamily: "OpenSans_700Bold", fontSize: ms(11.5), color: "#FFFFFF" },
  heroKicker: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: "rgba(255,255,255,0.85)", marginTop: ms(12) },
  priceRow: { flexDirection: "row", alignItems: "flex-end", marginTop: ms(2) },
  price: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(32), color: "#FFFFFF" },
  strike: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(15), color: "rgba(255,255,255,0.7)", textDecorationLine: "line-through", marginLeft: ms(8), marginBottom: ms(6) },
  heroSub: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: "rgba(255,255,255,0.9)" },
  tags: { flexDirection: "row", flexWrap: "wrap", marginTop: ms(10) },
  tag: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(0,0,0,0.22)", borderRadius: ms(12), paddingHorizontal: ms(9), paddingVertical: ms(3), marginRight: ms(6) },
  tagText: { fontFamily: "OpenSans_700Bold", fontSize: ms(11), color: "#FFFFFF" },
  body: { padding: ms(18), paddingTop: ms(14) },
  perk: { flexDirection: "row", alignItems: "center", marginBottom: ms(9) },
  perkText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13.5), color: colors.text, marginLeft: ms(10), flexShrink: 1 },
  ctaWrap: { borderRadius: ms(14), overflow: "hidden", marginTop: ms(8) },
  cta: { height: ms(50), alignItems: "center", justifyContent: "center", paddingHorizontal: ms(14) },
  ctaText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15.5) },
  terms: { fontFamily: "OpenSans_400Regular", fontSize: ms(11), color: colors.textLight, textAlign: "center", marginTop: ms(8), lineHeight: ms(15) },
  links: { flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: ms(10) },
  link: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.textLight },
  linkDot: { marginHorizontal: ms(10), color: colors.textLight },
  doneTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(22), color: colors.text, textAlign: "center", marginTop: ms(6) },
  doneSub: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(14), color: colors.textLight, textAlign: "center", marginTop: ms(6) },
});

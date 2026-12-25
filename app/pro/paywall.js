import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import LottieView from "lottie-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { setBubbleHidden } from "../../constants/bubbleMessage";
import { colors } from "../../constants/colors";
import { selectionHaptic, successHaptic, tapHaptic } from "../../constants/haptics";
import { setUserProperties, setUserPropertiesOnce, trackEvent } from "../../constants/mixpanel";
import {
  applyCoupon,
  currentOffer,
  getPlans,
  isProActive,
  onProChange,
  planProps,
  plansStatus,
  purchasePlan,
  purchasesAvailable,
  removeCoupon,
  offerUrgency,
  restorePro,
  savedCoupon,
} from "../../constants/pro";
import { getProSessions } from "../../constants/proSessions";
import {
  joinWaitlist,
  NOTE_MAX,
  PRO_SALES_OPEN,
  syncWaitlist,
  WAITLIST_PLANS,
  waitlistEntry,
} from "../../constants/proWaitlist";
import { FREE_CHATS_PER_DAY, PRO_CHATS_PER_DAY } from "../../constants/trainerAI";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
// Set in .env (Google Play requires both on a subscription screen). A link is
// hidden until its URL is set.
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || "";
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || "";

// Free vs Pro. A string is a partial allowance; true/false = ✅ / ❌.
// Kept short on purpose: related features are grouped into one row each, so
// the whole table fits above the plans and reads at a glance.
const COMPARE = [
  { label: "Workouts & custom plans", free: true, pro: true },
  { label: "28-day plans, new every cycle", free: false, pro: true },
  { label: "Daily workout + meal plan", free: false, pro: true },
  { label: "Diet, calories & macros", free: false, pro: true },
  { label: "Pro sessions", free: "Video unlock", pro: true },
  { label: "Chat with Jack", free: `${FREE_CHATS_PER_DAY} / day`, pro: `${PRO_CHATS_PER_DAY} / day` },
  { label: "Reminders & widget", free: "Basic", pro: "+ Meals & plan" },
  { label: "Ad-free", free: false, pro: true },
];

const fmtMoney = (n, currency) => {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n)}`;
  }
};

// "20d 9h" / "4:12:09" / "42:10" — only ever counts down to a REAL deadline.
const fmtLeft = (msLeft) => {
  const s = Math.max(0, Math.floor(msLeft / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n) => String(n).padStart(2, "0");
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
};

// Heights used to fit the comparison on one screen (see `room` below).
const HERO_TEXT_H = () => ms(98);
const BANNER_H = () => ms(48);
const PHOTOS_H = () => ms(76);

const Cell = ({ v, pro }) =>
  v === true ? (
    <Ionicons name="checkmark-circle" size={ms(18)} color={pro ? colors.primary : colors.success} />
  ) : v === false ? (
    <Ionicons name="close-circle" size={ms(18)} color={colors.track} />
  ) : (
    <Text style={[styles.cellText, pro && styles.cellTextPro]} numberOfLines={1}>
      {v}
    </Text>
  );

/** Push Daily Pro plans. Prices and offers come live from RevenueCat. */
export default function PaywallScreen() {
  const router = useRouter();
  const { source = "unknown" } = useLocalSearchParams();
  const [plans, setPlans] = useState(null); // null = loading
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  // Coupon code entry (closed until "Have a coupon code?" is tapped).
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState(null);
  const [pro, setPro] = useState(isProActive);
  const [offer, setOffer] = useState(null);
  const [now, setNow] = useState(Date.now());
  // Before launch: benefits + a free pre-registration instead of plans. Also
  // used when sales are on but the store has nothing to sell yet (products
  // not set up in Play / RevenueCat), so the paywall is never a dead end.
  const available = PRO_SALES_OPEN && purchasesAvailable();
  const [noProducts, setNoProducts] = useState(false);
  const [reload, setReload] = useState(0);
  const presale = !available || noProducts;
  const { user } = useUser() || {};
  const [joined, setJoined] = useState(waitlistEntry);
  const [editing, setEditing] = useState(false);
  const [wlPlan, setWlPlan] = useState(() => waitlistEntry()?.plan || "yearly");
  const [note, setNote] = useState(() => waitlistEntry()?.note || "");
  const [kbOpen, setKbOpen] = useState(false);
  const scrollRef = useRef(null);
  // Height of the bar at the bottom, so the list above can scroll clear of it.
  const [barH, setBarH] = useState(ms(220));
  const insets = useSafeAreaInsets();
  const [screenH, setScreenH] = useState(() => Dimensions.get("window").height);
  const onBarLayout = (e) => setBarH(Math.ceil(e.nativeEvent.layout.height));
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", () => setKbOpen(true));
    const b = Keyboard.addListener("keyboardDidHide", () => setKbOpen(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  const sessionCount = useMemo(() => getProSessions().filter((s) => !s.hidden).length, []);
  // A different mix of Pro photo posters every time the paywall opens.
  const posters = useMemo(() => {
    const all = getProSessions().filter((s) => !s.hidden && s.tallImg);
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    return all.slice(0, 6);
  }, []);

  useEffect(() => onProChange((s) => setPro(!!s.active)), []);
  useEffect(() => {
    setBubbleHidden(true);
    return () => setBubbleHidden(false);
  }, []);

  useEffect(() => {
    let alive = true;
    const showPresale = (reason) => {
      setPlans([]);
      syncWaitlist(); // retry an upload that failed earlier
      if (reload === 0) {
        trackEvent("Paywall Viewed", { source: String(source), presale: true, reason, joined: !!waitlistEntry() });
      }
    };
    if (!available) {
      showPresale(PRO_SALES_OPEN ? "unavailable" : "sales_closed");
      return;
    }
    getPlans().then((p) => {
      if (!alive) return;
      if (!p.length && plansStatus === "none") {
        setNoProducts(true);
        showPresale("no_products");
        return;
      }
      setPlans(p);
      if (!p.length) {
        trackEvent("Paywall Plans Failed", { source: String(source), retry: reload });
        return;
      }
      setOffer({ ...currentOffer });
      setSelected(p[0]?.id || null); // longest plan = best value
      trackEvent("Paywall Viewed", {
        source: String(source),
        available: true,
        offer: currentOffer.reason,
        plans: p.length,
      });
    });
    return () => {
      alive = false;
    };
  }, [available, source, reload]);

  // Where the funnel ends: how long they looked and what came of it.
  const outcome = useRef("left");
  useEffect(() => {
    const opened = Date.now();
    return () => {
      trackEvent("Paywall Closed", {
        source: String(source),
        seconds: Math.round((Date.now() - opened) / 1000),
        outcome: outcome.current,
      });
    };
  }, [source]);

  // Tick once a second only while a real countdown is on screen.
  const endsAt = offer?.endsAt && offer.endsAt > now ? offer.endsAt : null;
  // Real end date; a countdown only in the last 3 days (see offerUrgency).
  const urg = offerUrgency(endsAt, now);
  useEffect(() => {
    if (!offer?.endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [offer?.endsAt]);
  // Deadline passed while open → reload so the real (new) price shows.
  useEffect(() => {
    if (offer?.endsAt && now >= offer.endsAt) {
      setOffer((o) => ({ ...o, endsAt: null }));
      getPlans().then((p) => {
        setPlans(p);
        setOffer({ ...currentOffer });
        setSelected((s) => (p.some((x) => x.id === s) ? s : p[0]?.id || null));
      });
    }
  }, [now, offer?.endsAt]);

  const plan = plans?.find((p) => p.id === selected) || null;

  const buy = async () => {
    if (!plan || busy) return;
    tapHaptic();
    setBusy(true);
    const props = { ...planProps(plan), source: String(source) };
    trackEvent("Purchase Started", props);
    const res = await purchasePlan(plan);
    setBusy(false);
    if (res.ok) {
      successHaptic();
      outcome.current = "purchased";
      trackEvent("Purchase Completed", { ...props, restored: !!res.restored });
      // The welcome screen (components/pro/ProWelcome.js) opens on top.
      close();
    } else if (res.pending) {
      outcome.current = "pending";
      trackEvent("Purchase Pending", props);
      Alert.alert("Payment processing", "Pro will switch on automatically as soon as your payment is confirmed.");
    } else if (res.cancelled) {
      outcome.current = "cancelled";
      trackEvent("Purchase Cancelled", props);
    } else {
      outcome.current = "failed";
      trackEvent("Purchase Failed", { ...props, code: res.code });
      Alert.alert("Purchase not completed", res.error);
    }
  };

  const showPlans = (p) => {
    setPlans(p);
    setOffer({ ...currentOffer });
    setSelected((s) => (p.some((x) => x.id === s) ? s : p[0]?.id || null));
  };

  const submitCoupon = async () => {
    if (couponBusy) return;
    Keyboard.dismiss();
    setCouponBusy(true);
    setCouponError(null);
    const res = await applyCoupon(couponCode);
    setCouponBusy(false);
    if (res.ok) {
      successHaptic();
      showPlans(res.plans);
      setCouponOpen(false);
      setCouponCode("");
      trackEvent("Coupon Applied", { code: currentOffer.coupon, source: String(source) });
    } else {
      setCouponError(res.error);
      trackEvent("Coupon Rejected", { code: String(couponCode).trim().toUpperCase().slice(0, 24) });
    }
  };

  const dropCoupon = async () => {
    tapHaptic();
    trackEvent("Coupon Removed", { code: offer?.coupon });
    showPlans(await removeCoupon());
  };

  const restore = async () => {
    if (restoring) return;
    setRestoring(true);
    const res = await restorePro();
    setRestoring(false);
    trackEvent("Purchases Restored", { found: !!res.active });
    if (res.error) Alert.alert("Restore failed", res.error);
    else if (!res.active) Alert.alert("Nothing to restore", "No active Pro subscription was found. Make sure the Play Store is signed in with the Google account you bought Pro with.");
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  const preRegister = () => {
    Keyboard.dismiss();
    tapHaptic();
    const again = !!joined;
    const entry = joinWaitlist({ plan: wlPlan, name: user?.name, note });
    successHaptic();
    // Mixpanel gets the same data as the server: the event, plus the user's
    // profile so pre-registered users can be filtered and messaged at launch.
    const joinedAt = new Date(entry.joinedAt).toISOString();
    trackEvent(again ? "Pro Waitlist Updated" : "Pro Waitlist Joined", {
      source: String(source),
      pro_id: entry.proId,
      name: entry.name,
      plan: entry.plan,
      note: entry.note,
      has_note: !!entry.note,
      joined_at: joinedAt,
    });
    setUserProperties({
      "Pro Waitlist": true,
      "Pro Waitlist Plan": entry.plan,
      "Pro Waitlist Note": entry.note || "",
      "Pro Waitlist Source": String(source),
      "Pro ID": entry.proId,
    });
    setUserPropertiesOnce({ "Pro Waitlist Joined At": joinedAt });
    setJoined(entry);
    setEditing(false);
  };

  if (pro) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.doneWrap}>
          <LinearGradient colors={["#FF8A4C", "#FF6B35"]} style={styles.doneBadge}>
            <Ionicons name="trophy" size={ms(40)} color="#FFFFFF" />
          </LinearGradient>
          <Text style={styles.doneTitle}>You&apos;re Pro! 🎉</Text>
          <Text style={styles.doneSub}>Every session unlocked. No ads. {PRO_CHATS_PER_DAY} chats a day with Jack.</Text>
          <Pressable style={[styles.cta, { alignSelf: "stretch" }]} onPress={close} accessibilityRole="button">
            <Text style={styles.ctaText}>Let&apos;s go</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const trial = plan?.trialDays > 0 ? plan.trialDays : 0;
  const yearlySave = plans?.find((p) => p.months === 12 && p.anchorSave > 0) || null;
  const period = (p) => (p.months >= 12 ? "/year" : p.months === 1 ? "/month" : ` every ${p.months} months`);
  const ctaLabel = !available
    ? "Coming soon"
    : !plan
      ? "Loading…"
      : trial
        ? `Start ${trial}-day free trial`
        : plan.introPrice
          ? `Get it for ${plan.introPrice}`
          : `Continue · ${plan.price}${period(plan)}`;

  // The whole Free vs Pro table must be visible above the plans without
  // scrolling: rows take the space that is left, and the photos step aside
  // on short phones.
  const hasBanner = !!(offer?.banner || endsAt);
  const rowCount = COMPARE.length + 1;
  const room = screenH - barH - insets.top - HERO_TEXT_H() - (hasBanner ? BANNER_H() : 0) - ms(22);
  const showPhotos = presale || room >= PHOTOS_H() + rowCount * ms(28);
  const rowH = presale
    ? ms(36)
    : Math.floor(Math.min(ms(38), Math.max(ms(24), (room - (showPhotos ? PHOTOS_H() : 0)) / rowCount)));

  return (
    <View style={styles.screen} onLayout={(e) => setScreenH(e.nativeEvent.layout.height)}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: kbOpen ? ms(24) : barH + ms(16) }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Hero: a wall of what you unlock ── */}
        <LinearGradient colors={["#FF8A4C", "#FF6B35", "#E8551F"]} style={styles.hero}>
          <SafeAreaView edges={["top"]}>
            <View style={styles.heroTop}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={styles.proPill}>
                  <Ionicons name="diamond" size={ms(12)} color="#FF6B35" />
                  <Text style={styles.proPillText}>PRO</Text>
                </View>
                {presale ? (
                  <View style={styles.soonPill}>
                    <Text style={styles.soonPillText}>COMING SOON</Text>
                  </View>
                ) : null}
              </View>
              <Pressable onPress={close} hitSlop={12} style={styles.closeBtn} accessibilityLabel="Close">
                <Ionicons name="close" size={ms(20)} color="#FFFFFF" />
              </Pressable>
            </View>
            <Text style={styles.heroTitle}>
              {trial ? `Try Pro free for ${trial} days` : `Unlock all ${sessionCount} sessions`}
            </Text>
            <Text style={styles.heroSub}>{PRO_CHATS_PER_DAY} Jack chats a day · diet guidance · no ads</Text>
            {presale ? (
              <Text style={styles.heroSoon}>We&apos;re launching Pro soon. Pre-register free and be the first to know.</Text>
            ) : null}
          </SafeAreaView>
          {showPhotos ? (
          <View style={styles.wall}>
            {/* One short row of photos, so the features below fit on screen. */}
            {[posters.slice(0, 6)].map((row, r) => (
              <View key={r} style={styles.wallRow}>
                {row.map((p) => (
                  <View key={p.key} style={styles.wallCard}>
                    <Image
                      source={p.tallImg}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      contentPosition={p.tallTop ? "top" : "center"}
                    />
                  </View>
                ))}
              </View>
            ))}
          </View>
          ) : null}
        </LinearGradient>

        {/* ── Live offer (real deadline only) ── */}
        {hasBanner ? (
          <View style={[styles.offer, offer?.coupon && styles.offerCoupon, offer?.theme === "newyear" && styles.offerNewYear]}>
            {offer?.theme === "newyear" ? (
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
            <Ionicons name={offer?.coupon ? "checkmark-circle" : "pricetag"} size={ms(16)} color="#FFFFFF" />
            <Text style={styles.offerText} numberOfLines={1}>
              {offer?.theme === "newyear"
                ? "🎆 New Year"
                : offer?.coupon
                  ? `Coupon ${offer.coupon} applied`
                  : offer?.banner || "Limited offer"}
              {offer?.badge ? ` · ${offer.badge}` : ""}
            </Text>
            {urg.timer ? (
              <View style={styles.timer}>
                <Ionicons name="time-outline" size={ms(12)} color="#B91C1C" />
                <Text style={styles.timerText}>
                  {urg.level === "last" ? "Last day · " : ""}
                  {fmtLeft(endsAt - now)} left
                </Text>
              </View>
            ) : urg.level === "soft" ? (
              <View style={styles.timer}>
                <Ionicons name="flash" size={ms(12)} color="#B91C1C" />
                <Text style={styles.timerText}>Limited time</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* ── Free vs Pro ── */}
        <View style={styles.table}>
          <View style={[styles.tRow, { height: rowH }]}>
            <Text style={[styles.tLabel, styles.tHead]}>What you get</Text>
            <View style={styles.tCol}>
              <Text style={styles.tHead}>Free</Text>
            </View>
            <View style={[styles.tCol, styles.tProHead]}>
              <Text style={styles.tProHeadText}>PRO</Text>
            </View>
          </View>
          {COMPARE.map((r, i) => (
            <View key={r.label} style={[styles.tRow, { height: rowH }, i % 2 === 0 && styles.tRowAlt]}>
              <Text style={styles.tLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {r.label}
              </Text>
              <View style={styles.tCol}>
                <Cell v={r.free} />
              </View>
              <View style={[styles.tCol, styles.tProCol]}>
                <Cell v={r.pro} pro />
              </View>
            </View>
          ))}
        </View>

        {/* ── Pre-launch: plan interest, or "you're on the list" ── */}
        {presale ? (
          joined && !editing ? (
            <View style={styles.joinedCard}>
              <View style={styles.joinedIcon}>
                <Ionicons name="checkmark" size={ms(24)} color="#FFFFFF" />
              </View>
              <Text style={styles.joinedTitle}>You&apos;re on the list 🎉</Text>
              <Text style={styles.joinedSub}>
                We&apos;ll notify you in the app as soon as Pro launches.
              </Text>
              {joined.note ? (
                <Text style={styles.joinedNote} numberOfLines={3}>
                  &ldquo;{joined.note}&rdquo;
                </Text>
              ) : null}
              <View style={styles.joinedTag}>
                <Ionicons name="diamond-outline" size={ms(12)} color={colors.primary} />
                <Text style={styles.joinedTagText}>
                  {WAITLIST_PLANS.find((p) => p.id === joined.plan)?.title || "Yearly"} plan
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  selectionHaptic();
                  setEditing(true);
                }}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={styles.link}>Edit</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.plans}>
              <Text style={styles.wlLabel}>Which plan would you pick?</Text>
              <View style={styles.wlRow}>
                {WAITLIST_PLANS.map((p) => {
                  const on = p.id === wlPlan;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => {
                        selectionHaptic();
                        setWlPlan(p.id);
                      }}
                      style={[styles.wlPlan, on && styles.planOn]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`${p.title}, ${p.sub}`}
                    >
                      <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.planTitle}>{p.title}</Text>
                        <Text style={styles.planSub}>{p.sub}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.wlLabel}>
                Anything you&apos;d love in Pro? <Text style={styles.wlOptional}>(optional)</Text>
              </Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="A workout, a feature, a question for us…"
                placeholderTextColor={colors.textMuted}
                multiline
                maxLength={NOTE_MAX}
                submitBehavior="blurAndSubmit"
                returnKeyType="done"
                onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250)}
                style={styles.note}
                accessibilityLabel="Note for the Push Daily team, optional"
              />
              <Text style={styles.noteCount}>
                {note.length}/{NOTE_MAX}
              </Text>
            </View>
          )
        ) : null}

        {/* ── Coupon (the plans themselves sit in the bar at the bottom) ── */}
        {presale ? null : (
        <View style={styles.plans}>
          {plans?.length ? (
            savedCoupon() && offer?.coupon && plans.some((x) => x.couponApplied) ? (
              <Pressable onPress={dropCoupon} hitSlop={8} style={styles.couponLinkRow} accessibilityRole="button">
                <Text style={styles.couponLink}>Remove coupon {offer.coupon}</Text>
              </Pressable>
            ) : couponOpen ? (
              <View>
                <View style={styles.couponRow}>
                  <TextInput
                    value={couponCode}
                    onChangeText={(t) => {
                      setCouponCode(t.toUpperCase().replace(/\s/g, "").slice(0, 24));
                      setCouponError(null);
                    }}
                    placeholder="Enter coupon code"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={submitCoupon}
                    style={styles.couponInput}
                    accessibilityLabel="Coupon code"
                  />
                  <Pressable
                    onPress={submitCoupon}
                    disabled={couponBusy || !couponCode}
                    style={[styles.couponBtn, (couponBusy || !couponCode) && { opacity: 0.5 }]}
                    accessibilityRole="button"
                  >
                    {couponBusy ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.couponBtnText}>Apply</Text>}
                  </Pressable>
                </View>
                {couponError ? <Text style={styles.couponError}>{couponError}</Text> : null}
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  tapHaptic();
                  setCouponOpen(true);
                  trackEvent("Coupon Entry Opened", { source: String(source) });
                }}
                hitSlop={8}
                style={styles.couponLinkRow}
                accessibilityRole="button"
              >
                <Ionicons name="pricetag-outline" size={ms(14)} color={colors.primary} />
                <Text style={styles.couponLink}>Have a coupon code?</Text>
              </Pressable>
            )
          ) : null}
        </View>

        )}

        <View style={styles.footerLinks}>
          {presale ? null : (
            <Pressable onPress={restore} hitSlop={8} disabled={!available || restoring}>
              <Text style={styles.link}>{restoring ? "Restoring…" : "Restore purchases"}</Text>
            </Pressable>
          )}
          {TERMS_URL && !presale ? (
            <>
              <Text style={styles.dot}>·</Text>
              <Pressable onPress={() => Linking.openURL(TERMS_URL).catch(() => {})} hitSlop={8}>
                <Text style={styles.link}>Terms</Text>
              </Pressable>
            </>
          ) : null}
          {PRIVACY_URL ? (
            <>
              {presale ? null : <Text style={styles.dot}>·</Text>}
              <Pressable onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} hitSlop={8}>
                <Text style={styles.link}>Privacy</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Sticky CTA + honest renewal terms (Play policy) ── */}
      {kbOpen ? null : presale ? (
        <SafeAreaView edges={["bottom"]} style={styles.ctaBar} onLayout={onBarLayout}>
          <Pressable
            style={styles.cta}
            onPress={joined && !editing ? close : preRegister}
            accessibilityRole="button"
          >
            <Text style={styles.ctaText}>
              {joined && !editing ? "Done" : joined ? "Save changes" : "Pre-register for early access"}
            </Text>
          </Pressable>
          <Text style={styles.fine}>
            {joined && !editing
              ? "Pro isn't on sale yet. Until then, unlock Pro sessions with a short video."
              : "Free · no payment now. We'll let you know when Pro launches."}
          </Text>
        </SafeAreaView>
      ) : (
      <SafeAreaView edges={["bottom"]} style={styles.ctaBar} onLayout={onBarLayout}>
        {/* Price, auto-renewal and cancelling must stay stated here (Play policy). */}
        {/* Plans stay on screen: no scrolling to compare or switch. */}
        {plans === null ? (
          <ActivityIndicator color={colors.primary} style={styles.plansLoading} />
        ) : plans.length === 0 ? (
          <Pressable
            onPress={() => {
              tapHaptic();
              setPlans(null);
              setReload((n) => n + 1);
            }}
            style={({ pressed }) => [styles.notice, styles.barNotice, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel="Retry loading plans"
          >
            <Ionicons name="cloud-offline-outline" size={ms(18)} color={colors.primary} />
            <Text style={styles.noticeText}>Couldn&apos;t load plans. Check your connection, then tap to retry.</Text>
            <Ionicons name="refresh" size={ms(18)} color={colors.primary} />
          </Pressable>
        ) : (
          <>
            <View style={styles.planRow}>
              {plans.map((p) => {
                const on = p.id === selected;
                const tag =
                  p.trialDays
                    ? `${p.trialDays} DAYS FREE`
                    : p.introPrice && p.anchorPct >= 10
                      ? `SAVE ${p.anchorPct}%`
                      : p.couponApplied && p.introPrice
                      ? String(offer?.badge || "COUPON APPLIED").toUpperCase()
                      : p.savePct >= 10
                        ? `SAVE ${p.savePct}%`
                        : null;
                const sub = p.introPrice
                  ? `then ${p.price}${period(p)}`
                  : p.months > 1 && p.perMonthNumber
                    ? `${fmtMoney(p.perMonthNumber, p.currency)} a month`
                    : "Billed monthly";
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      selectionHaptic();
                      setSelected(p.id);
                      trackEvent("Plan Selected", { ...planProps(p), source: String(source) });
                    }}
                    style={[styles.planCard, on && styles.planOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${p.title}, ${p.introLabel ? `${p.introLabel}, then ` : ""}${p.price}${period(p)}${tag ? `, ${tag}` : ""}`}
                  >
                    {tag ? (
                      <View style={[styles.badge, p.trialDays > 0 && styles.badgeTrial]}>
                        <Text style={styles.badgeText}>{tag}</Text>
                      </View>
                    ) : null}
                    <View style={styles.planHead}>
                      <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                      <Text style={styles.planTitle}>{p.title}</Text>
                    </View>
                    {p.anchorNumber ? (
                      // 12 × the monthly price: real, and labelled as such.
                      <Text style={styles.planStrikeRow} numberOfLines={1} adjustsFontSizeToFit>
                        <Text style={styles.planStrike}>{fmtMoney(p.anchorNumber, p.currency)}</Text> if monthly
                      </Text>
                    ) : null}
                    <Text style={styles.planPrice} numberOfLines={1} adjustsFontSizeToFit>
                      {p.introPrice || p.price}
                      {p.introPrice ? null : <Text style={styles.planPer}>{period(p)}</Text>}
                    </Text>
                    <Text style={styles.planSub} numberOfLines={1} adjustsFontSizeToFit>
                      {sub}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {yearlySave ? (
              <View style={styles.saveRow}>
                <Ionicons name="trending-down" size={ms(13)} color={colors.success} />
                <Text style={styles.saveText} numberOfLines={1} adjustsFontSizeToFit>
                  {yearlySave.introPrice ? "This offer saves " : "Yearly saves "}
                  <Text style={styles.saveStrong}>{fmtMoney(yearlySave.anchorSave, yearlySave.currency)}</Text>
                  {yearlySave.introPrice ? " in year one vs monthly" : " a year vs monthly"}
                </Text>
              </View>
            ) : null}
            {plans?.some((p) => p.months === 12) ? (
              <View style={styles.saveRow}>
                <Ionicons name="refresh" size={ms(13)} color={colors.primary} />
                <Text style={styles.saveText} numberOfLines={1} adjustsFontSizeToFit>
                  Yearly: a <Text style={styles.cycleStrong}>new 28-day plan</Text> each cycle, about 13 a year
                </Text>
              </View>
            ) : null}
          </>
        )}
        <Pressable
          style={[styles.cta, (!plan || busy) && styles.ctaOff]}
          onPress={buy}
          disabled={!plan || busy}
          accessibilityRole="button"
        >
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.ctaText}>{ctaLabel}</Text>}
        </Pressable>
        <Text style={styles.fine}>
          {plan
            ? trial
              ? `Free for ${trial} days, then ${plan.introLabel ? `${plan.introLabel}, then ` : ""}${plan.price}${period(plan)}. Auto-renews. Cancel before the trial ends and you won't be charged.`
              : plan.introLabel
                ? `${plan.introLabel}, then ${plan.price}${period(plan)}. Auto-renews, cancel anytime.`
                : `${plan.price}${period(plan)}. Auto-renews, cancel anytime.`
            : "Secure payment through Google Play. Cancel anytime."}
        </Text>
      </SafeAreaView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  hero: { borderBottomLeftRadius: 24, borderBottomRightRadius: 24, paddingBottom: ms(10), overflow: "hidden" },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 4 },
  proPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  soonPill: { backgroundColor: "rgba(255,255,255,0.22)", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  soonPillText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10.5), color: "#FFFFFF", letterSpacing: 0.8 },
  heroSoon: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(12.5),
    color: "#FFFFFF",
    opacity: 0.92,
    marginTop: 6,
    paddingHorizontal: 20,
    lineHeight: ms(17),
  },
  proPillText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(12), color: "#FF6B35", letterSpacing: 1 },
  closeBtn: {
    width: ms(30),
    height: ms(30),
    borderRadius: ms(15),
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(20), lineHeight: ms(26), color: "#FFFFFF", marginTop: 2, paddingHorizontal: 16 },
  heroSub: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), lineHeight: ms(17), color: "#FFF1E8", paddingHorizontal: 16 },
  wall: { marginTop: ms(8), transform: [{ rotate: "-2deg" }], marginHorizontal: -12 },
  wallRow: { flexDirection: "row", gap: 10 },
  wallCard: {
    width: ms(64),
    height: ms(62),
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.7)",
  },

  offer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: ms(10),
    backgroundColor: "#DC2626",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  offerText: { flex: 1, fontFamily: "OpenSans_800ExtraBold", fontSize: ms(13.5), color: "#FFFFFF" },
  timer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  timerText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(11.5), color: "#B91C1C", fontVariant: ["tabular-nums"] },

  table: {
    marginHorizontal: 16,
    marginTop: ms(10),
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: "hidden",
  },
  tRow: { flexDirection: "row", alignItems: "center", paddingLeft: 12 },
  tRowAlt: { backgroundColor: colors.screen },
  tLabel: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.text },
  tHead: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: colors.textMuted },
  tCol: { width: ms(84), alignItems: "center", justifyContent: "center", alignSelf: "stretch" },
  tProCol: { backgroundColor: colors.primarySoft },
  tProHead: { backgroundColor: colors.primary },
  tProHeadText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(12), color: "#FFFFFF", letterSpacing: 1 },
  cellText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11.5), color: colors.textMuted },
  cellTextPro: { fontFamily: "OpenSans_800ExtraBold", color: colors.primary },

  plans: { paddingHorizontal: 16, marginTop: 20, gap: 14 },
  planRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  planCard: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 7,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  planHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  planStrikeRow: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(10.5), color: colors.textLight, marginTop: 4 },
  planStrike: { textDecorationLine: "line-through", fontFamily: "OpenSans_700Bold", color: colors.textLight },
  planPrice: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(17), lineHeight: ms(23), color: colors.text, marginTop: 2 },
  planPer: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textMuted },
  plansLoading: { height: ms(96) },
  barNotice: { marginBottom: 12 },
  saveRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, marginTop: 6, paddingHorizontal: 4 },
  saveText: { flexShrink: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(11), color: colors.text, lineHeight: ms(15) },
  cycleStrong: { fontFamily: "OpenSans_800ExtraBold", color: colors.primary },
  saveStrong: { fontFamily: "OpenSans_800ExtraBold", color: colors.success },
  planOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  badge: {
    position: "absolute",
    top: -10,
    right: 10,
    backgroundColor: "#00B894",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  badgeTrial: { backgroundColor: "#6366F1" },
  offerCoupon: { backgroundColor: "#16A34A" },
  offerNewYear: { backgroundColor: "#4C1D95", overflow: "hidden" },
  couponLinkRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 6 },
  couponLink: { fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.primary },
  couponRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  couponInput: {
    flex: 1,
    height: ms(46),
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.track,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(14),
    letterSpacing: 1,
    color: colors.text,
  },
  couponBtn: {
    height: ms(46),
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  couponBtnText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14), color: "#FFFFFF" },
  couponError: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.error, marginTop: 6 },
  badgeText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10), color: "#FFFFFF", letterSpacing: 0.4 },
  radio: {
    width: ms(22),
    height: ms(22),
    borderRadius: ms(11),
    borderWidth: 2,
    borderColor: colors.track,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: ms(10), height: ms(10), borderRadius: ms(5), backgroundColor: colors.primary },
  planTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(16), color: colors.text },
  planSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: colors.textMuted, marginTop: 1 },

  wlLabel: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text, marginBottom: -4 },
  wlRow: { flexDirection: "row", gap: 10 },
  wlOptional: { fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: colors.textMuted },
  note: {
    minHeight: ms(84),
    maxHeight: ms(140),
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    textAlignVertical: "top",
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(14),
    color: colors.text,
  },
  noteCount: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textMuted, textAlign: "right", marginTop: -8 },
  joinedNote: {
    fontFamily: "OpenSans_500Medium",
    fontStyle: "italic",
    fontSize: ms(12.5),
    color: colors.textLight,
    textAlign: "center",
    lineHeight: ms(18),
  },
  wlPlan: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  joinedCard: {
    marginHorizontal: 16,
    marginTop: 20,
    padding: 18,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: "center",
    gap: 8,
  },
  joinedIcon: {
    width: ms(48),
    height: ms(48),
    borderRadius: ms(24),
    backgroundColor: "#10B981",
    alignItems: "center",
    justifyContent: "center",
  },
  joinedTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(18), color: colors.text },
  joinedSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(13), color: colors.textMuted, textAlign: "center", lineHeight: ms(19) },
  joinedTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.primarySoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  joinedTagText: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: colors.primary },
  notice: { flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: colors.primarySoft, borderRadius: 14, padding: 14 },
  noticeText: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(13), color: colors.text, lineHeight: ms(19) },
  footerLinks: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 20 },
  link: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: colors.textMuted, textDecorationLine: "underline" },
  dot: { color: colors.textMuted },

  ctaBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.screen,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  cta: {
    marginTop: 7,
    height: ms(46),
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primary,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  ctaOff: { opacity: 0.6 },
  ctaText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(16), color: "#FFFFFF" },
  fine: { fontFamily: "OpenSans_400Regular", fontSize: ms(10.5), color: colors.textMuted, textAlign: "center", marginTop: 5, marginBottom: 6, lineHeight: ms(14) },

  doneWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  doneBadge: { width: ms(88), height: ms(88), borderRadius: ms(44), alignItems: "center", justifyContent: "center" },
  doneTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(26), color: colors.text, marginTop: 18 },
  doneSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(14), color: colors.textMuted, textAlign: "center", marginTop: 8, marginBottom: 24 },
});

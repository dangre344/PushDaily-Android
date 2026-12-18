import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { SafeAreaView } from "react-native-safe-area-context";

import { setBubbleHidden } from "../../constants/bubbleMessage";
import { colors } from "../../constants/colors";
import { selectionHaptic, successHaptic, tapHaptic } from "../../constants/haptics";
import { setUserProperties, setUserPropertiesOnce, trackEvent } from "../../constants/mixpanel";
import {
  currentOffer,
  getPlans,
  isProActive,
  onProChange,
  plansStatus,
  purchasePlan,
  purchasesAvailable,
  restorePro,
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
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
// Set in .env (Google Play requires both on a subscription screen). A link is
// hidden until its URL is set.
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || "";
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || "";

// Free vs Pro. A string is a partial allowance; true/false = ✅ / ❌.
const COMPARE = [
  { label: "All standard workouts", free: true, pro: true },
  { label: "Custom workouts & reports", free: true, pro: true },
  { label: "Pro sessions", free: "Video unlock", pro: true },
  { label: "Chat with Jack", free: "5 / day", pro: "Unlimited" },
  { label: "Diet & meal guidance", free: false, pro: true },
  { label: "AI food scan", free: "1 / day", pro: "Unlimited" },
  { label: "Ad-free", free: false, pro: true },
];

const fmtMoney = (n, currency) => {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n)}`;
  }
};

// "1d 04:12:09" / "42:10" — only ever counts down to a REAL deadline.
const fmtLeft = (msLeft) => {
  const s = Math.max(0, Math.floor(msLeft / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n) => String(n).padStart(2, "0");
  return d > 0 ? `${d}d ${p(h)}:${p(m)}:${p(sec)}` : h > 0 ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
};

const Cell = ({ v, pro }) =>
  v === true ? (
    <Ionicons name="checkmark-circle" size={ms(20)} color={pro ? colors.primary : colors.success} />
  ) : v === false ? (
    <Ionicons name="close-circle" size={ms(20)} color={colors.track} />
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

  // Tick once a second only while a real countdown is on screen.
  const endsAt = offer?.endsAt && offer.endsAt > now ? offer.endsAt : null;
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
    trackEvent("Purchase Started", { plan: plan.id, source: String(source), offer: offer?.reason, trial: plan.trialDays > 0 });
    const res = await purchasePlan(plan);
    setBusy(false);
    if (res.ok) {
      successHaptic();
      trackEvent("Purchase Completed", { plan: plan.id, source: String(source), offer: offer?.reason });
    } else if (res.pending) {
      trackEvent("Purchase Pending", { plan: plan.id });
      Alert.alert("Payment processing", "Pro will switch on automatically as soon as your payment is confirmed.");
    } else if (res.cancelled) {
      trackEvent("Purchase Cancelled", { plan: plan.id });
    } else {
      trackEvent("Purchase Failed", { plan: plan.id });
      Alert.alert("Purchase not completed", res.error);
    }
  };

  const restore = async () => {
    if (restoring) return;
    setRestoring(true);
    const res = await restorePro();
    setRestoring(false);
    trackEvent("Purchases Restored", { found: !!res.active });
    if (res.error) Alert.alert("Restore failed", res.error);
    else if (!res.active) Alert.alert("Nothing to restore", "No Pro subscription was found for this Google account.");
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
          <Text style={styles.doneSub}>Every session unlocked. No ads. Unlimited Jack.</Text>
          <Pressable style={[styles.cta, { alignSelf: "stretch" }]} onPress={close} accessibilityRole="button">
            <Text style={styles.ctaText}>Let&apos;s go</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const trial = plan?.trialDays > 0 ? plan.trialDays : 0;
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

  return (
    <View style={styles.screen}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: ms(kbOpen ? 24 : 170) }}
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
            <Text style={styles.heroTitle}>Unlock all {sessionCount} sessions</Text>
            <Text style={styles.heroSub}>Unlimited Jack · diet guidance · no ads</Text>
            {presale ? (
              <Text style={styles.heroSoon}>We&apos;re launching Pro soon. Pre-register free and be the first to know.</Text>
            ) : null}
          </SafeAreaView>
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
        </LinearGradient>

        {/* ── Live offer (real deadline only) ── */}
        {offer?.banner || endsAt ? (
          <View style={styles.offer}>
            <Ionicons name="pricetag" size={ms(16)} color="#FFFFFF" />
            <Text style={styles.offerText} numberOfLines={1}>
              {offer?.banner || "Limited offer"}
              {offer?.badge ? ` · ${offer.badge}` : ""}
            </Text>
            {endsAt ? (
              <View style={styles.timer}>
                <Ionicons name="time-outline" size={ms(12)} color="#B91C1C" />
                <Text style={styles.timerText}>Ends in {fmtLeft(endsAt - now)}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* ── Free vs Pro ── */}
        <View style={styles.table}>
          <View style={styles.tRow}>
            <Text style={[styles.tLabel, styles.tHead]}>What you get</Text>
            <View style={styles.tCol}>
              <Text style={styles.tHead}>Free</Text>
            </View>
            <View style={[styles.tCol, styles.tProHead]}>
              <Text style={styles.tProHeadText}>PRO</Text>
            </View>
          </View>
          {COMPARE.map((r, i) => (
            <View key={r.label} style={[styles.tRow, i % 2 === 0 && styles.tRowAlt]}>
              <Text style={styles.tLabel} numberOfLines={1}>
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

        {/* ── Plans ── */}
        {presale ? null : (
        <View style={styles.plans}>
          {!available ? (
            <View style={styles.notice}>
              <Ionicons name="time-outline" size={ms(18)} color={colors.primary} />
              <Text style={styles.noticeText}>Pro plans are coming soon. You can still unlock sessions with a short video.</Text>
            </View>
          ) : plans === null ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
          ) : plans.length === 0 ? (
            <Pressable
              onPress={() => {
                tapHaptic();
                setPlans(null);
                setReload((n) => n + 1);
              }}
              style={({ pressed }) => [styles.notice, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel="Retry loading plans"
            >
              <Ionicons name="cloud-offline-outline" size={ms(18)} color={colors.primary} />
              <Text style={styles.noticeText}>Couldn&apos;t load plans. Check your connection, then tap to retry.</Text>
              <Ionicons name="refresh" size={ms(18)} color={colors.primary} />
            </Pressable>
          ) : (
            plans.map((p) => {
              const on = p.id === selected;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => {
                    selectionHaptic();
                    setSelected(p.id);
                    trackEvent("Plan Selected", { plan: p.id });
                  }}
                  style={[styles.plan, on && styles.planOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${p.title}, ${p.price}`}
                >
                  {p.savePct >= 10 || p.trialDays ? (
                    <View style={[styles.badge, !(p.savePct >= 10) && styles.badgeTrial]}>
                      <Text style={styles.badgeText}>
                        {p.savePct >= 10 ? `SAVE ${p.savePct}%` : ""}
                        {p.savePct >= 10 && p.trialDays ? " · " : ""}
                        {p.trialDays ? `${p.trialDays}-DAY FREE TRIAL` : ""}
                      </Text>
                    </View>
                  ) : null}
                  <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.planTitle}>{p.title}</Text>
                    <Text style={styles.planSub}>
                      {p.introLabel ? `${p.introLabel}, then ` : p.trialDays ? `${p.trialDays} days free, then ` : ""}
                      {p.price}
                      {period(p)}
                    </Text>
                  </View>
                  {p.months > 1 && p.perMonthNumber ? (
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={styles.perMonth}>{fmtMoney(p.perMonthNumber, p.currency)}</Text>
                      <Text style={styles.perMonthLabel}>/ month</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })
          )}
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
      {presale && kbOpen ? null : presale ? (
        <SafeAreaView edges={["bottom"]} style={styles.ctaBar}>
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
      <SafeAreaView edges={["bottom"]} style={styles.ctaBar}>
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
              ? `Free for ${trial} days, then ${plan.price}${period(plan)}. Cancel anytime in Google Play before the trial ends and you won't be charged.`
              : plan.introLabel
                ? `${plan.introLabel}, then ${plan.price}${period(plan)}. Renews automatically. Cancel anytime in Google Play.`
                : `${plan.price}${period(plan)}, renews automatically. Cancel anytime in Google Play.`
            : "Secure payment through Google Play. Cancel anytime."}
        </Text>
      </SafeAreaView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  hero: { borderBottomLeftRadius: 28, borderBottomRightRadius: 28, paddingBottom: ms(16), overflow: "hidden" },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 8 },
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
    width: ms(34),
    height: ms(34),
    borderRadius: ms(17),
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(24), color: "#FFFFFF", marginTop: 8, paddingHorizontal: 20 },
  heroSub: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13.5), color: "#FFF1E8", marginTop: 2, paddingHorizontal: 20 },
  wall: { marginTop: 14, transform: [{ rotate: "-4deg" }], marginHorizontal: -12 },
  wallRow: { flexDirection: "row", gap: 10 },
  wallCard: {
    width: ms(74),
    aspectRatio: 4 / 5,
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
    marginTop: 16,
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
    marginTop: 16,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: "hidden",
  },
  tRow: { flexDirection: "row", alignItems: "center", minHeight: ms(42), paddingLeft: 14 },
  tRowAlt: { backgroundColor: colors.screen },
  tLabel: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.text },
  tHead: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: colors.textMuted },
  tCol: { width: ms(84), alignItems: "center", justifyContent: "center", alignSelf: "stretch" },
  tProCol: { backgroundColor: colors.primarySoft },
  tProHead: { backgroundColor: colors.primary, paddingVertical: 10 },
  tProHeadText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(12), color: "#FFFFFF", letterSpacing: 1 },
  cellText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11.5), color: colors.textMuted },
  cellTextPro: { fontFamily: "OpenSans_800ExtraBold", color: colors.primary },

  plans: { paddingHorizontal: 16, marginTop: 20, gap: 14 },
  plan: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  planOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  badge: {
    position: "absolute",
    top: -10,
    right: 14,
    backgroundColor: "#00B894",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  badgeTrial: { backgroundColor: "#6366F1" },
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
  perMonth: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15), color: colors.text },
  perMonthLabel: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textMuted },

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
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  cta: {
    height: ms(52),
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
  fine: { fontFamily: "OpenSans_400Regular", fontSize: ms(11), color: colors.textMuted, textAlign: "center", marginTop: 8, marginBottom: 10, lineHeight: ms(16) },

  doneWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  doneBadge: { width: ms(88), height: ms(88), borderRadius: ms(44), alignItems: "center", justifyContent: "center" },
  doneTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(26), color: colors.text, marginTop: 18 },
  doneSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(14), color: colors.textMuted, textAlign: "center", marginTop: 8, marginBottom: 24 },
});

import Ionicons from "@expo/vector-icons/Ionicons";
import { nativeApplicationVersion, nativeBuildVersion } from "expo-application";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Image,
  Linking,
  Platform,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { BannerAd } from "../../ads/ProBannerAd";
import { SafeAreaView } from "react-native-safe-area-context";
import { AD_UNIT_IDS, BannerAdSize } from "../../ads/Admobmanager";
import { FemaleIcon, ManIconSVG } from "../../assets/AllSvgs";
import NotificationDialog from "../../components/ui/NotificationDialog";
import { maybeAskForReview } from "../../constants/appReview";
import { bubbleScrollFade } from "../../constants/bubbleMessage";
import { colors, isDark } from "../../constants/colors";
import { RECIPES_ENABLED } from "../../constants/features";
import { successHaptic, tapHaptic } from "../../constants/haptics";
import { enableNotifications, useNotificationPermission } from "../../constants/notificationPermission";
import { Logger } from "../../constants/Logger";
import { trackEvent } from "../../constants/mixpanel";
import ProMedal from "../../components/pro/ProMedal";
import { isPartnerMode } from "../../constants/periodReminders";
import {
  getProfileSnapshot,
  readCachedProfileSnapshot,
} from "../../constants/profileStatsCache";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";
import { saveUserBadge } from "../../constants/utils";
import {
  EXPRESSION_IMAGES,
  syncWidget,
  trackWidgetGuideOpened,
} from "../../constants/widgetPromo";
import WorkoutBadgeInfo, { getUserBadge } from "../home/WorkoutBadgeInfo";
import {
  currentOffer,
  getPlans,
  isProActive,
  manageSubscriptionUrl,
  onProChange,
  openPro,
  purchasesAvailable,
  subscriptionNotice,
} from "../../constants/pro";
import { offerHeadline } from "../../constants/proOffer";
import { isOnWaitlist, PRO_SALES_OPEN } from "../../constants/proWaitlist";

// The Pro row tells members what's going on with their subscription.
const fmtDay = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const proRowText = (active) => {
  if (!PRO_SALES_OPEN && !active) {
    return isOnWaitlist()
      ? { label: "You're on the Pro list ✓", subtitle: "We'll notify you the moment it launches" }
      : { label: "Pro is coming soon", subtitle: "Pre-register free for early access 🔓" };
  }
  const n = subscriptionNotice();
  if (n?.kind === "billing") return { label: "Payment problem", subtitle: "Update it in Google Play to keep Pro" };
  if (n?.kind === "ending") {
    return { label: `Pro ends ${fmtDay(n.until)}`, subtitle: "Tap to keep every session unlocked" };
  }
  if (active) return { label: "Push Daily Pro · Active", subtitle: "Thanks for your support 💛" };
  if (n?.kind === "lapsed") return { label: "Come back to Pro", subtitle: "Your welcome-back offer is waiting" };
  return { label: "Go Pro", subtitle: "All sessions unlocked · zero ads 🔓" };
};
import MilestonesModal from "./MilestonesModal";
import { AboutModal } from "./privacy/AboutModal";
import { PrivacyPolicyModal } from "./privacy/PrivacyPolicyModal";
import StatsModal from "./StatsModal";
import SupportSheet from "./SupportSheet";
import FeedbackSheet from "./FeedbackSheet";
import WidgetGuideModal from "./WidgetGuideModal";

const ms = (n) => scaling().moderateScale(n);

const appVersion = nativeApplicationVersion ?? "1.0.0";
const buildVersion = nativeBuildVersion ?? "1";

// One icon style for every menu row (Instagram keeps its brand gradient).
const ROW_TINT = colors.primary;
const ROW_TINT_BG = colors.primarySoft;

// 18400 → "18.4k", so four numbers fit side by side.
const compact = (n) => {
  const v = Number(n) || 0;
  if (v >= 10000) return `${Math.round(v / 1000)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/.0$/, "")}k`;
  return String(v);
};

// ── Rate the App
const handleRateApp = () => {
  const androidPackage = "com.pushdaily.homeworkout.fit"; // replace with your package
  const iosAppId = "123456789"; // replace with your App Store ID

  const url = Platform.select({
    ios: `itms-apps://itunes.apple.com/app/id${iosAppId}?action=write-review`,
    android: `market://details?id=${androidPackage}`,
  });

  const webFallback = Platform.select({
    ios: `https://apps.apple.com/app/id${iosAppId}?action=write-review`,
    android: `https://play.google.com/store/apps/details?id=${androidPackage}`,
  });

  Linking.canOpenURL(url)
    .then((supported) => {
      if (supported) return Linking.openURL(url);
      return Linking.openURL(webFallback);
    })
    .catch(() => Linking.openURL(webFallback));
};

// ── Share App
const handleShareApp = async () => {
  const androidPackage = "com.pushdaily.homeworkout.fit";
  const iosAppId = "123456789";

  const url = Platform.select({
    ios: `https://apps.apple.com/app/id${iosAppId}`,
    android: `https://play.google.com/store/apps/details?id=${androidPackage}`,
  });

  const message = `🏋️ Push harder every day with Push Daily! Your all-in-one fitness tracking companion 💯 ${url}`;

  try {
    await Share.share({
      message,
      url,
    });
  } catch (error) {
    Logger.log("Share error:", error);
  }
};

// ── Follow on Instagram ──
const INSTAGRAM_URL = "https://www.instagram.com/pushdaily_workouts/";

// Instagram has no single brand colour, so the row uses the brand gradient.
const INSTAGRAM_GRADIENT = [
  "#FEDA75",
  "#FA7E1E",
  "#D62976",
  "#962FBF",
  "#4F5BD5",
];

const handleOpenInstagram = async () => {
  trackEvent("Instagram Opened", { from: "profile" });
  try {
    // instagram:// jumps straight into the app when it is installed; the https
    // link is the fallback and also what a browser needs.
    const deepLink = "instagram://user?username=pushdaily_workouts";
    if (await Linking.canOpenURL(deepLink)) {
      await Linking.openURL(deepLink);
      return;
    }
    await Linking.openURL(INSTAGRAM_URL);
  } catch (error) {
    Logger.log("Instagram open error:", error);
    try {
      await Linking.openURL(INSTAGRAM_URL);
    } catch {}
  }
};

// ─── Menu sections ────────────────────────────────────────────────────────────
// Pro is its own highlighted card at the top and the notifications prompt only
// shows while they are off (see ProCard / NotifBanner). Order = priority.
const MENU_SECTIONS = [
  {
    title: "Progress & health",
    items: [
      {
        label: "Today's plan",
        subtitle: "Workout & diet plan · Pro",
        icon: "restaurant-outline",
        key: "todayplan",
      },
      ...(RECIPES_ENABLED
        ? [{ label: "Recipes", subtitle: "Ideas with calories & steps", icon: "fast-food-outline", key: "recipes", isNew: true }]
        : []),
      { label: "Milestones", icon: "trophy-outline", key: "milestones" },
      {
        label: "Water & Period",
        subtitle: "Reminders & cycle tracking",
        icon: "water-outline",
        key: "water",
      },
    ],
  },
  {
    title: "General",
    items: [
      {
        label: "Settings",
        subtitle: "Workout, notifications, theme",
        icon: "settings-outline",
        key: "workoutsettings",
      },
      {
        label: "Home-screen widget",
        mascot: EXPRESSION_IMAGES.phone,
        key: "widget",
        subtitle: "80% stay more consistent",
        subIcon: "trending-up",
      },
      {
        label: "Follow on Instagram",
        icon: "logo-instagram",
        gradient: INSTAGRAM_GRADIENT,
        key: "instagram",
      },
    ],
  },
];

// Pro row tap: members (and anyone with a payment problem) go to the Play
// subscription page, everyone else to the paywall.
const openProFromProfile = () => {
  tapHaptic();
  const notice = subscriptionNotice();
  if (isProActive() || notice?.kind === "billing") {
    trackEvent("Manage Subscription Tapped", { from: "profile" });
    Linking.openURL(manageSubscriptionUrl()).catch(() => {});
  } else {
    openPro(router, "profile");
  }
};

/**
 * The first thing on Profile: a bright Pro card (red when payment failed).
 * Hidden for Pro members (they get the medal and a "Manage plan" button in
 * the header) unless a payment needs fixing; back as soon as Pro ends.
 */
const ProCard = ({ active, offer }) => {
  if (active && subscriptionNotice()?.kind !== "billing") return null;
  // Free users with nothing else to hear (no billing / lapsed notice) see
  // the live offer instead of the generic "Go Pro".
  const live = !active && PRO_SALES_OPEN && !subscriptionNotice() && offer ? offer : null;
  const t = live ? { label: live.label, subtitle: live.subtitle } : proRowText(active);
  const billing = subscriptionNotice()?.kind === "billing";
  const grad = billing ? ["#F87171", "#DC2626"] : ["#FF9A5C", "#FF6B35"];
  const cta = billing ? "Fix" : active ? "Manage" : live?.trial ? "Try free" : PRO_SALES_OPEN ? "See plans" : isOnWaitlist() ? "View" : "Join";
  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={openProFromProfile}
      style={proStyles.wrap}
      accessibilityRole="button"
      accessibilityLabel={`${t.label}. ${t.subtitle}`}
    >
      <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={proStyles.card}>
        <View style={proStyles.glow} />
        <View style={proStyles.icon}>
          <Ionicons name={billing ? "alert" : "diamond"} size={ms(20)} color={grad[1]} />
        </View>
        <View style={{ flex: 1 }}>
          {live?.tag ? (
            <View style={proStyles.tag}>
              <Text style={proStyles.tagText}>{String(live.tag).toUpperCase()}</Text>
            </View>
          ) : null}
          <Text style={proStyles.title} numberOfLines={1}>
            {t.label}
          </Text>
          <Text style={proStyles.sub} numberOfLines={2}>
            {t.subtitle}
          </Text>
        </View>
        <View style={proStyles.cta}>
          <Text style={[proStyles.ctaText, { color: grad[1] }]}>{cta}</Text>
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
};

/**
 * Shown only while notifications are off: a switch in the off position and
 * what they are missing. Hidden once they're on (the switch lives in Settings).
 */
const NotifBanner = ({ user, onBlocked }) => {
  const { known, granted, refresh } = useNotificationPermission();
  const [pending, setPending] = useState(false);
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  if (!known || granted) return null;

  const turnOn = async () => {
    if (pending) return;
    tapHaptic();
    setPending(true);
    trackEvent("Notifications Enable Tapped", { from: "profile_banner" });
    const res = await enableNotifications(user);
    setPending(false);
    if (res === "granted") {
      successHaptic();
      trackEvent("Notifications Enabled", { from: "profile_banner" });
    } else if (res === "denied") {
      onBlocked();
    }
    refresh();
  };

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={turnOn}
      style={notifStyles.card}
      accessibilityRole="switch"
      accessibilityState={{ checked: false }}
      accessibilityLabel="Notifications are off. You are missing all reminders. Turn on"
    >
      <View style={notifStyles.icon}>
        <Ionicons name="notifications-off" size={ms(18)} color="#DC2626" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={notifStyles.title}>Notifications are off</Text>
        <Text style={notifStyles.sub} numberOfLines={2}>
          You&apos;re missing all reminders: workouts, water and quiz
        </Text>
      </View>
      <Switch
        value={pending}
        onValueChange={turnOn}
        trackColor={{ true: colors.primary, false: colors.track }}
        thumbColor="#FFFFFF"
      />
    </TouchableOpacity>
  );
};

// Stats → the stats strip. Rate / Share → one two-button card. Buy me a
// coffee → its own card. Privacy / About → footer links. See ProfileScreen.

// ═════════════════════════════════════════════════════════════════════════════
// STATS STRIP — one card, four numbers. Tapping it opens the Stats sheet
// (which is why there is no separate "Stats" menu row any more).
// ═════════════════════════════════════════════════════════════════════════════
const StatsStrip = ({ stats, bmi, bmiColor, onPress }) => {
  const cols = [
    { value: compact(stats.totalWorkouts), label: "Workouts" },
    { value: compact(stats.totalCalories), label: "kcal" },
    { value: compact(stats.activeDays), label: "Active days" },
    { value: bmi || "—", label: "BMI", dot: bmi ? bmiColor : null },
  ];
  return (
    <TouchableOpacity
      style={statStyles.strip}
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open detailed stats"
    >
      {cols.map((c, i) => (
        <View key={c.label} style={statStyles.colWrap}>
          {i > 0 ? <View style={statStyles.divider} /> : null}
          <View style={statStyles.col}>
            <Text
              style={statStyles.value}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {c.value}
            </Text>
            <View style={statStyles.labelRow}>
              {c.dot ? (
                <View style={[statStyles.dot, { backgroundColor: c.dot }]} />
              ) : null}
              <Text style={statStyles.label} numberOfLines={1}>
                {c.label}
              </Text>
            </View>
          </View>
        </View>
      ))}
      <Ionicons
        name="chevron-forward"
        size={ms(14)}
        color={colors.dim}
        style={statStyles.chevron}
      />
    </TouchableOpacity>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
// MENU ROW
// ═════════════════════════════════════════════════════════════════════════════
const MenuRow = ({
  item,
  isLast,
  setPrivacyVisible,
  setAboutVisible,
  setOpenBadgeModal,
  setMilestonesVisible,
  setStatsVisible,
  setWidgetGuideVisible,
  setSupportVisible,
  setNotificationDialog,
}) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const onPressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.97,
      useNativeDriver: true,
    }).start();
  };
  const onPressOut = () =>
    Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }).start();

  return (
    <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
      <TouchableOpacity
        style={menuStyles.row}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        activeOpacity={1}
        onPress={() => {
          Logger.log("Pressed menu item--->", item);

          if (item.key === "edit") {
            router.push({
              pathname: "../signup",
              params: {
                from: "edit",
              },
            });
          } else if (item.key === "todayplan") {
            // Free users see what it includes and the way to Pro.
            router.push({ pathname: "/plan/today", params: { source: "profile" } });
          } else if (item.key === "recipes") {
            router.push({ pathname: "/recipes", params: { source: "profile" } });
          } else if (item.key === "scanfood") {
            router.push("/scan/food");
          } else if (item.key === "support") {
            trackEvent("Support Sheet Opened", { from: "profile" });
            setSupportVisible(true);
          } else if (item.key === "widget") {
            trackWidgetGuideOpened("profile");
            setWidgetGuideVisible(true);
          } else if (item.key === "milestones") {
            setMilestonesVisible(true);
          } else if (item.key === "stats") {
            setStatsVisible(true);
          } else if (item.key === "workoutsettings") {
            trackEvent("Settings Tapped", { from: "profile" });
            router.push("/profile/workoutsettings");
          } else if (item.key === "water") {
            router.push("/profile/water");
          } else if (item.key === "instagram") {
            handleOpenInstagram();
          } else if (item.key === "privacy") {
            setPrivacyVisible(true);
          } else if (item.key === "share") {
            handleShareApp();
          } else if (item.key === "rate") {
            handleRateApp();
          } else if (item.key === "about") {
            setAboutVisible(true);
          }
        }}
      >
        {/* A gradient item (Instagram) gets the real brand mark — a flat tint
            would not read as the logo. Everything else keeps the tinted puck. */}
        {item.mascot ? (
          <View style={[menuStyles.iconWrap, { backgroundColor: ROW_TINT_BG }]}>
            <Image source={item.mascot} style={menuStyles.mascot} resizeMode="contain" />
          </View>
        ) : item.gradient ? (
          <LinearGradient
            colors={item.gradient}
            start={{ x: 0, y: 1 }}
            end={{ x: 1, y: 0 }}
            style={menuStyles.iconWrap}
          >
            <Ionicons name={item.icon} size={ms(18)} color="#FFFFFF" />
          </LinearGradient>
        ) : (
          <View style={[menuStyles.iconWrap, { backgroundColor: ROW_TINT_BG }]}>
            <Ionicons name={item.icon} size={ms(18)} color={ROW_TINT} />
          </View>
        )}
        <View style={menuStyles.labelWrap}>
          <View style={menuStyles.labelRow}>
            <Text style={menuStyles.label}>{item.label}</Text>
            {item.isNew ? <Text style={menuStyles.newTag}>NEW</Text> : null}
          </View>
          {item.subtitle ? (
            <View style={menuStyles.subRow}>
              {item.subIcon ? <Ionicons name={item.subIcon} size={ms(13)} color="#10B981" /> : null}
              <Text style={[menuStyles.subtitle, item.subIcon && menuStyles.subtitleGood]} numberOfLines={1}>
                {item.subtitle}
              </Text>
            </View>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={ms(16)} color={colors.dim} />
      </TouchableOpacity>

      {/* No divider under the last row — it overlapped the card edge. */}
      {!isLast && <View style={menuStyles.divider} />}
    </Animated.View>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
// MAIN SCREEN
// ═════════════════════════════════════════════════════════════════════════════
export default function ProfileScreen() {
  // ── Entrance animations

  const { user } = useUser();
  const [streak, setStreak] = useState(0);
  const [proActive, setProActive] = useState(isProActive);
  useEffect(() => onProChange((s) => setProActive(!!s.active)), []);
  // The best live Pro offer (trial, sale, coupon) for the Pro card. Read on
  // every visit; RevenueCat caches offerings, so this is cheap.
  const [proOffer, setProOffer] = useState(null);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      if (PRO_SALES_OPEN && purchasesAvailable() && !isProActive()) {
        getPlans()
          .then((p) => alive && setProOffer(offerHeadline(p, currentOffer)))
          .catch(() => {});
      }
      return () => {
        alive = false;
      };
    }, []),
  );

  const openEditProfile = () => {
    tapHaptic();
    router.push({ pathname: "../signup", params: { from: "edit" } });
  };

  const [stats, setStats] = useState({
    totalWorkouts: 0,
    totalCalories: 0,
    activeDays: 0,
  });

  // The level shown in the header (from the cached snapshot).
  const [storedBadge, setStoredBadge] = useState(null);

  const applySnapshot = (snap) => {
    if (!snap) return;
    setStats(snap.stats);
    setStreak(snap.streak);
    setStoredBadge(snap.badge);
  };

  // Paint straight away from the last snapshot (no database work).
  useEffect(() => {
    readCachedProfileSnapshot().then(applySnapshot);
  }, []);

  // On every visit, confirm the snapshot is still valid. That is two tiny
  // storage reads; the database is only queried after a workout was saved or
  // deleted, or when the day changed (constants/profileStatsCache.js).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const snap = await getProfileSnapshot();
          if (!active) return;
          applySnapshot(snap);
          if (!snap.fresh) return;

          saveUserBadge(snap.badge);
          // Hand the home-screen widget what it cannot work out on its own.
          syncWidget({
            name: user?.name,
            streak: snap.streak,
            daysSinceLast: snap.daysSinceLast,
          });
          // Nudge for a Play Store in-app review (uses the fetched count).
          maybeAskForReview(snap.stats?.totalWorkouts);
        } catch (e) {
          Logger.log("[Profile] stats load failed:", String(e));
          // Never leave the header without a level.
          if (active) setStoredBadge((b) => b || getUserBadge([]));
        }
      })();
      return () => {
        active = false;
      };
    }, [user?.name]),
  );

  Logger.log("user--ProfileScreen-->", user);
  const headerAnim = useRef(new Animated.Value(0)).current;
  const avatarScale = useRef(new Animated.Value(0.6)).current;
  const avatarAnim = useRef(new Animated.Value(0)).current;
  const scrollY = useRef(new Animated.Value(0)).current;

  const [privacyVisible, setPrivacyVisible] = useState(false);
  const [aboutVisible, setAboutVisible] = useState(false);
  const [openBadgeModal, setOpenBadgeModal] = useState(false);
  const [milestonesVisible, setMilestonesVisible] = useState(false);
  const [statsVisible, setStatsVisible] = useState(false);
  const [widgetGuideVisible, setWidgetGuideVisible] = useState(false);
  const [supportVisible, setSupportVisible] = useState(false);
  const [feedbackVisible, setFeedbackVisible] = useState(false);

  const [notificationDialog, setNotificationDialog] = useState({
    visible: false,
    type: "info",
    title: "",
    message: "",
    primaryText: "",
    secondaryText: "",
    onPrimaryPress: null,
  });

  useEffect(() => {
    Animated.parallel([
      Animated.timing(headerAnim, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.spring(avatarScale, {
        toValue: 1,
        tension: 50,
        friction: 7,
        delay: 200,
        useNativeDriver: true,
      }),
      Animated.timing(avatarAnim, {
        toValue: 1,
        duration: 500,
        delay: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  const getBMI = (weightKg, heightCm) => {
    if (!weightKg || !heightCm) return null;
    const heightM = heightCm / 100;
    const bmi = weightKg / (heightM * heightM);
    return bmi.toFixed(1);
  };

  const getBMIColor = (bmi) => {
    if (!bmi) return colors.muted;
    const value = parseFloat(bmi);
    if (value < 18.5) return "#3B8BD4"; // blue  — underweight
    if (value < 25) return "#1D9E75"; // green — healthy
    if (value < 30) return "#EF9F27"; // amber — overweight
    return "#E24B4A"; // red   — obese
  };

  // Avatar parallax on scroll
  const avatarTranslate = scrollY.interpolate({
    inputRange: [0, 120],
    outputRange: [0, -30],
    extrapolate: "clamp",
  });

  const headerOpacity = scrollY.interpolate({
    inputRange: [0, 80],
    outputRange: [1, 0.3],
    extrapolate: "clamp",
  });

  // Cancelled but still paid for: say until when.
  const proNotice = proActive ? subscriptionNotice() : null;
  const endingText =
    proNotice?.kind === "ending"
      ? `Pro until ${new Date(proNotice.until).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
      : null;

  const bmi = getBMI(user?.weight, user?.height);
  const bmiColor = getBMIColor(bmi);
  const profileLine = [user?.experience, user?.goal]
    .filter(Boolean)
    .join(" · ");

  return (
    // Top inset is already applied by the tab layout; adding it again left a
    // blank band above the profile card.
    <SafeAreaView style={styles.screen} edges={["left", "right"]}>
      <StatusBar style={isDark ? "light" : "dark"} backgroundColor={PAGE_BG} />
      <Animated.ScrollView
        {...bubbleScrollFade}
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true },
        )}
        scrollEventThrottle={16}
      >
        <Animated.View
          style={[
            styles.profileHeader,
            {
              opacity: Animated.multiply(headerAnim, headerOpacity),
              transform: [{ translateY: avatarTranslate }],
            },
          ]}
        >
          <Animated.View
            style={[
              styles.avatarContainer,
              { transform: [{ scale: avatarScale }], opacity: avatarAnim },
            ]}
          >
            {/* Tapping the avatar (or its pencil) opens Edit Profile. */}
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={openEditProfile}
              accessibilityRole="button"
              accessibilityLabel="Edit profile"
            >
              <View style={[styles.avatarRing, proActive && styles.avatarRingPro]}>
                <View style={styles.avatarInner}>
                  {user?.gender === "Male" ? (
                    <ManIconSVG
                      width={scaling().scaleWidth(66)}
                      height={scaling().scaleHeight(66)}
                      color={colors.primary}
                    />
                  ) : (
                    <FemaleIcon
                      width={scaling().scaleWidth(66)}
                      height={scaling().scaleHeight(66)}
                      color={colors.primary}
                    />
                  )}
                </View>
              </View>
            </TouchableOpacity>
          </Animated.View>

          <Animated.View style={{ opacity: avatarAnim, flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={[styles.name, { flexShrink: 1 }]} numberOfLines={1}>
                {user?.name || "User"}
              </Text>
            </View>
            {/* One quiet line instead of three coloured pills; BMI moved into
                the stats strip, where it reads as a number. */}
            {profileLine ? (
              <Text style={styles.subline} numberOfLines={1}>
                {profileLine}
              </Text>
            ) : null}
            <View style={styles.pillRow}>
              <TouchableOpacity
                style={styles.editPill}
                activeOpacity={0.8}
                onPress={openEditProfile}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Edit profile"
              >
                <Text style={styles.editPillText}>Edit profile</Text>
              </TouchableOpacity>
              {proActive ? (
                <TouchableOpacity
                  style={styles.editPill}
                  activeOpacity={0.8}
                  onPress={openProFromProfile}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Manage your Pro plan in Google Play"
                >
                  <Text style={styles.editPillText}>{endingText || "Manage plan"}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </Animated.View>
          {proActive ? <ProMedal /> : null}
        </Animated.View>

        {/* Everything below fades in once, together — no per-row slide-ins. */}
        <Animated.View style={{ opacity: headerAnim }}>
          {/* The stats strip moved to the Report tab (Overall progress). */}

          {/* Weight moved to the Report tab (WeightSummaryCard). */}

          <ProCard active={proActive} offer={proOffer} />
          <NotifBanner
            user={user}
            onBlocked={() =>
              setNotificationDialog({
                visible: true,
                type: "denied",
                title: "Notifications are blocked",
                message:
                  "Turn them on in your phone's settings to get workout, water and quiz reminders.",
                primaryText: "Open Settings",
                secondaryText: "Not now",
                onPrimaryPress: () => Linking.openSettings(),
              })
            }
          />

          {MENU_SECTIONS.map((section) => (
            <View key={section.title} style={styles.section}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              <View style={styles.sectionCard}>
                {section.items.map((item, iIdx) => (
                  <MenuRow
                    key={item.key}
                    item={
                      // Anyone who isn't Female tracks a partner's cycle.
                      item.key === "water" && isPartnerMode(user?.gender)
                        ? {
                            ...item,
                            subtitle: "Reminders & partner's cycle",
                          }
                        : item
                    }
                    isLast={iIdx === section.items.length - 1}
                    setPrivacyVisible={setPrivacyVisible}
                    setAboutVisible={setAboutVisible}
                    setOpenBadgeModal={setOpenBadgeModal}
                    setMilestonesVisible={setMilestonesVisible}
                    setStatsVisible={setStatsVisible}
                    setWidgetGuideVisible={setWidgetGuideVisible}
                    setSupportVisible={setSupportVisible}
                    setNotificationDialog={setNotificationDialog}
                  />
                ))}
              </View>
            </View>
          ))}

          {/* Rate + Share: two small actions, one card. */}
          <View style={styles.duoCard}>
            <TouchableOpacity
              style={styles.duoBtn}
              activeOpacity={0.7}
              onPress={() => {
                tapHaptic();
                handleRateApp();
              }}
            >
              <Ionicons name="star" size={ms(16)} color="#F59E0B" />
              <Text style={styles.duoText}>Rate app</Text>
            </TouchableOpacity>
            <View style={styles.duoDivider} />
            <TouchableOpacity
              style={styles.duoBtn}
              activeOpacity={0.7}
              onPress={() => {
                tapHaptic();
                handleShareApp();
              }}
            >
              <Ionicons
                name="share-social"
                size={ms(16)}
                color={colors.primary}
              />
              <Text style={styles.duoText}>Share app</Text>
            </TouchableOpacity>
          </View>

          {/* Feature requests → Mixpanel. */}
          <TouchableOpacity
            style={styles.feedbackCard}
            activeOpacity={0.85}
            onPress={() => {
              tapHaptic();
              trackEvent("Feature Feedback Opened", { from: "profile" });
              setFeedbackVisible(true);
            }}
          >
            <View style={styles.feedbackIcon}>
              <Ionicons name="bulb" size={ms(18)} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.feedbackTitle}>Request a feature</Text>
            </View>
            <Ionicons name="chevron-forward" size={ms(16)} color={colors.textLight} />
          </TouchableOpacity>

          {/* Support lives in its own friendly card, not among the settings. */}
          <TouchableOpacity
            style={styles.coffeeCard}
            activeOpacity={0.85}
            onPress={() => {
              tapHaptic();
              trackEvent("Support Sheet Opened", { from: "profile" });
              setSupportVisible(true);
            }}
          >
            <Text style={styles.coffeeEmoji}>☕</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.coffeeTitle}>Enjoying Push Daily?</Text>
              <Text style={styles.coffeeSub}>
                Buy me a coffee — it funds new features
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={ms(16)} color="#B45309" />
          </TouchableOpacity>

          {/* Footer: the legal bits, as quiet links. */}
          <View style={styles.footer}>
            <Text
              style={styles.footerLink}
              onPress={() => setPrivacyVisible(true)}
            >
              Privacy
            </Text>
            <Text style={styles.footerDot}>·</Text>
            <Text
              style={styles.footerLink}
              onPress={() => setAboutVisible(true)}
            >
              About
            </Text>
            <Text style={styles.footerDot}>·</Text>
            <Text style={styles.version}>
              v{appVersion} ({buildVersion})
            </Text>
          </View>
        </Animated.View>
      </Animated.ScrollView>

      <View style={styles.bannerContainer}>
        <BannerAd
          unitId={AD_UNIT_IDS.banner}
          size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
          requestOptions={{
            requestNonPersonalizedAdsOnly: false,
          }}
          onAdLoaded={() => {
            Logger.log("[AdMob] Banner loaded");
          }}
          onAdFailedToLoad={(error) => {
            console.warn("[AdMob] Banner failed:", error);
          }}
        />
      </View>

      {privacyVisible ? (
        <PrivacyPolicyModal
          privacyVisible={privacyVisible}
          setPrivacyVisible={setPrivacyVisible}
        />
      ) : null}

      {aboutVisible ? (
        <AboutModal
          aboutVisible={aboutVisible}
          setAboutVisible={setAboutVisible}
          handleRateApp={() => {
            Logger.log("Rate app from About modal");

            handleRateApp();
          }}
          handleShareApp={() => {
            handleShareApp();
          }}
        />
      ) : null}

      {openBadgeModal ? (
        <WorkoutBadgeInfo
          userBadge={storedBadge}
          visible={openBadgeModal}
          setVisible={setOpenBadgeModal}
        />
      ) : null}

      {milestonesVisible ? (
        <MilestonesModal
          visible={milestonesVisible}
          setVisible={setMilestonesVisible}
        />
      ) : null}

      {statsVisible ? (
        <StatsModal visible={statsVisible} setVisible={setStatsVisible} />
      ) : null}

      {feedbackVisible ? (
        <FeedbackSheet
          visible={feedbackVisible}
          setVisible={setFeedbackVisible}
          user={user}
        />
      ) : null}

      {supportVisible ? (
        <SupportSheet visible={supportVisible} setVisible={setSupportVisible} />
      ) : null}

      {widgetGuideVisible ? (
        <WidgetGuideModal
          visible={widgetGuideVisible}
          setVisible={setWidgetGuideVisible}
          name={user?.name}
          streak={streak}
        />
      ) : null}

      <NotificationDialog
        visible={notificationDialog.visible}
        type={notificationDialog.type}
        title={notificationDialog.title}
        message={notificationDialog.message}
        primaryText={notificationDialog.primaryText}
        secondaryText={notificationDialog.secondaryText}
        onClose={() =>
          setNotificationDialog((prev) => ({
            ...prev,
            visible: false,
          }))
        }
        onPrimaryPress={() => {
          setNotificationDialog((prev) => ({
            ...prev,
            visible: false,
          }));

          notificationDialog.onPrimaryPress?.();
        }}
        onSecondaryPress={() =>
          setNotificationDialog((prev) => ({
            ...prev,
            visible: false,
          }))
        }
      />
    </SafeAreaView>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// STYLES
// ═════════════════════════════════════════════════════════════════════════════
// Page background shared with the Workouts screen, and the soft brand tint
// used for the identity card (same as the home plan card).
const PAGE_BG = colors.screen;
const TINT = colors.primarySoft;
const TINT_BORDER = isDark ? "#4A2E20" : "#FFE0D3";

const styles = StyleSheet.create({
  editPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: ms(4),
    marginTop: ms(8),
    paddingHorizontal: ms(10),
    paddingVertical: ms(4),
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: TINT_BORDER,
  },
  editPillText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(11.5),
    color: colors.primary,
  },
  screen: {
    flex: 1,
    backgroundColor: PAGE_BG,
  },

  // Bound the scroll area so the pinned banner below it always stays on screen.
  scrollView: {
    flex: 1,
  },

  bannerContainer: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    minHeight: ms(52),
    backgroundColor: PAGE_BG,
  },

  scroll: {
    paddingBottom: ms(48),
  },

  // ── Profile header
  themeToggleRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginHorizontal: ms(16),
    marginBottom: ms(8),
  },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  avatarRingPro: { borderColor: "#F5B301" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  profileHeader: {
    alignItems: "center",
    marginTop: ms(14),
    flexDirection: "row",
    gap: ms(14),
    marginHorizontal: ms(16),
    padding: ms(14),
    borderRadius: 20,
    backgroundColor: TINT,
    borderWidth: 1,
    borderColor: TINT_BORDER,
  },
  avatarContainer: {
    marginBottom: 0,
  },
  // ~15% smaller than before and no glow — a clean ring is enough.
  avatarRing: {
    width: ms(76),
    height: ms(76),
    borderRadius: ms(38),
    borderWidth: 2,
    borderColor: colors.primary,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInner: {
    width: "100%",
    height: "100%",
    borderRadius: ms(55),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  editBadge: {
    position: "absolute",
    bottom: 0,
    right: -2,
    width: ms(26),
    height: ms(26),
    borderRadius: ms(13),
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2.5,
    borderColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    // On Android, elevation decides draw order: the avatar ring is at 12, so
    // anything lower is painted underneath it. 16 keeps the pencil on top.
    elevation: 16,
    zIndex: 2,
  },
  name: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(19),
    color: colors.text,
  },
  subline: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(12),
    color: colors.textLight,
    marginTop: 2,
  },

  // ── Stats

  // ── Menu sections
  section: {
    marginTop: ms(20),
    paddingHorizontal: ms(16),
  },
  sectionTitle: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(11),
    color: colors.muted,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    marginBottom: ms(10),
    marginLeft: ms(4),
  },
  sectionCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: "hidden",
  },

  // ── Rate / Share
  duoCard: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: ms(16),
    marginTop: ms(20),
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  duoBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: ms(7),
    paddingVertical: ms(14),
  },
  duoDivider: { width: 1, height: ms(22), backgroundColor: colors.track },
  duoText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(13.5),
    color: colors.text,
  },

  // ── Buy me a coffee
  feedbackCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(12),
    backgroundColor: colors.card,
    borderRadius: ms(16),
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingVertical: ms(13),
    paddingHorizontal: ms(14),
    marginHorizontal: ms(16),
    marginTop: ms(12),
  },
  feedbackIcon: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(12),
    backgroundColor: colors.primary + "14",
    alignItems: "center",
    justifyContent: "center",
  },
  feedbackTitle: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(13.5),
    color: colors.text,
  },
  feedbackSub: {
    fontFamily: "OpenSans_400Regular",
    fontSize: ms(11.5),
    color: colors.textLight,
    marginTop: 1,
  },
  coffeeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(12),
    marginHorizontal: ms(16),
    marginTop: ms(12),
    paddingHorizontal: ms(14),
    paddingVertical: ms(12),
    borderRadius: 16,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: "#FDE3C4",
  },
  coffeeEmoji: { fontSize: ms(24) },
  coffeeTitle: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(13.5),
    color: colors.text,
  },
  coffeeSub: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(11.5),
    color: "#92400E",
    marginTop: 1,
  },

  // ── Footer
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: ms(6),
    marginTop: ms(22),
  },
  footerLink: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(11.5),
    color: colors.textLight,
    paddingVertical: 4,
  },
  footerDot: { fontSize: ms(11.5), color: colors.dim },

  // ── Sign out

  // ── Version
  version: {
    fontFamily: "OpenSans_400Regular",
    fontSize: ms(11.5),
    color: colors.dim,
  },
});

// ── Stats strip ───────────────────────────────────────────────────────────────
const statStyles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: ms(16),
    marginTop: ms(12),
    paddingVertical: ms(14),
    paddingRight: ms(14),
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  colWrap: { flex: 1, flexDirection: "row", alignItems: "center" },
  divider: { width: 1, height: ms(28), backgroundColor: colors.track },
  col: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  value: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(17),
    color: colors.text,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 1,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(10.5),
    color: colors.textLight,
  },
  chevron: { position: "absolute", right: ms(8) },
});

const proStyles = StyleSheet.create({
  wrap: {
    marginTop: ms(18),
    marginHorizontal: ms(16),
    borderRadius: 20,
    shadowColor: "#FF6B35",
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(12),
    borderRadius: 20,
    paddingVertical: ms(16),
    paddingHorizontal: ms(16),
    overflow: "hidden",
  },
  glow: {
    position: "absolute",
    right: -30,
    top: -40,
    width: ms(130),
    height: ms(130),
    borderRadius: ms(65),
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  icon: {
    width: ms(42),
    height: ms(42),
    borderRadius: ms(14),
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15.5), color: "#FFFFFF" },
  sub: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: "#FFF4EC", marginTop: ms(2), lineHeight: ms(15) },
  cta: { backgroundColor: "#FFFFFF", borderRadius: 999, paddingHorizontal: ms(12), paddingVertical: ms(6) },
  tag: {
    alignSelf: "flex-start",
    backgroundColor: "#FFD23F",
    borderRadius: ms(6),
    paddingHorizontal: ms(6),
    paddingVertical: ms(1),
    marginBottom: ms(3),
  },
  tagText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(9.5), color: "#7A2E00", letterSpacing: 0.5 },
  ctaText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(12) },
});

const notifStyles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: ms(12),
    marginTop: ms(12),
    marginHorizontal: ms(16),
    paddingVertical: ms(12),
    paddingHorizontal: ms(14),
    borderRadius: 16,
    backgroundColor: isDark ? "#3A1D1D" : "#FEF2F2",
    borderWidth: 1,
    borderColor: isDark ? "#7F1D1D" : "#FECACA",
  },
  icon: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(10),
    backgroundColor: isDark ? "#4C1D1D" : "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text },
  sub: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: isDark ? "#FCA5A5" : "#B91C1C", marginTop: ms(1) },
});

const menuStyles = StyleSheet.create({
  labelRow: { flexDirection: "row", alignItems: "center", gap: ms(7) },
  newTag: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: ms(9),
    letterSpacing: 0.6,
    color: "#FFFFFF",
    backgroundColor: colors.primary,
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: ms(7),
    paddingVertical: ms(1.5),
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: ms(14),
    paddingVertical: ms(13),
  },
  rowLast: {
    // no special style needed, divider handled separately
  },
  iconWrap: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(10),
    alignItems: "center",
    justifyContent: "center",
    marginRight: ms(12),
  },
  labelWrap: {
    flex: 1,
  },
  label: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(14),
    color: colors.text,
  },
  subtitle: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(11),
    color: colors.textLight,
    lineHeight: ms(15),
  },
  divider: {
    height: 0.5,
    backgroundColor: colors.grey,
  },
  mascot: { width: ms(30), height: ms(30) },
  subRow: { flexDirection: "row", alignItems: "center", gap: ms(4), marginTop: ms(2) },
  subtitleGood: { color: "#10B981", fontFamily: "OpenSans_600SemiBold" },
});

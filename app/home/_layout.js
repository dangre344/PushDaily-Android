import { SafeAreaView } from "react-native-safe-area-context";

import {
  Animated,
  Dimensions,
  StatusBar,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useEffect, useRef, useState } from "react";
import {
  markNavigationGone,
  markNavigationReady,
} from "../../constants/jackNotifications";
import OfferNudge from "../../components/pro/OfferNudge.js";
import ProOfferDialog from "../../components/pro/ProOfferDialog.js";
import TabTourOverlay, {
  hasSeenTabTour,
} from "../../components/ui/TabTourOverlay.js";
import { runAfterStartup } from "../../constants/afterStartup.js";
import { colors, isDark } from "../../constants/colors.js";
import { trackScreen } from "../../constants/mixpanel.js";
import { syncPeriodReminders } from "../../constants/periodReminders.js";
import { scheduleQuizReminder } from "../../constants/quizNotifications.js";
import { upgradeWaterRemindersIfNeeded } from "../../constants/waterReminder.js";
import { upgradeWorkoutRemindersIfNeeded } from "../../constants/workoutReminders.js";
import { useUser } from "../../constants/UserContext.js";
import { initPurchases } from "../../constants/pro";
import { syncWaitlist } from "../../constants/proWaitlist";
import { rememberWorkoutTime, syncProgramReminders } from "../../constants/programReminders";
import { syncCoachReminders } from "../../constants/coachReminders";
import TodayPlanPopup from "../../components/pro/TodayPlanPopup";
import { RecapPopup } from "../../components/recap/RecapEntry";
import { registerTabNavigation } from "../../constants/tabNavigation.js";
import { scaling } from "../../constants/useScaling";
import DiscoverScreen from "../discover/DiscoverScreen.js";
import EventHub from "../event/EventHub.js";
import ProfileScreen from "../profile/ProfileScreen.js";
import ProgressScreen from "../progress/ProgressScreen.js";
import WorkoutScreen from "../workouts/workoutscreen.js";

const { scaleHeight, scaleWidth, moderateScale } = scaling();

const Tab = createBottomTabNavigator();
const ms = (n) => scaling().moderateScale(n);
const { width } = Dimensions.get("window");

// Five tabs, Workouts in the centre. Quiz lives inside Event; Attendance is
// now Report.
const TABS = [
  { name: "Report", icon: "stats-chart-outline", activeIcon: "stats-chart" },

  { name: "Discover", icon: "compass-outline", activeIcon: "compass" },

  { name: "Workouts", icon: "barbell-outline", activeIcon: "barbell" },

  { name: "Event", icon: "trophy-outline", activeIcon: "trophy" },
  { name: "Profile", icon: "person-outline", activeIcon: "person" },
];

// ─── Single tab button ────────────────────────────────────────────────────────
const TabButton = ({ tab, isFocused, onPress }) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const translateAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(isFocused ? 1 : 0)).current;
  const labelOpacity = useRef(new Animated.Value(isFocused ? 1 : 0)).current;
  const labelTranslate = useRef(new Animated.Value(isFocused ? 0 : 6)).current;

  useEffect(() => {
    if (isFocused) {
      // Rise on focus — one light motion (the old two-step pop was dropped).
      scaleAnim.setValue(1);
      Animated.parallel([
        Animated.spring(translateAnim, {
          toValue: -6,
          tension: 70,
          friction: 8,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(labelOpacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.spring(labelTranslate, {
          toValue: 0,
          tension: 70,
          friction: 8,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.spring(translateAnim, {
          toValue: 0,
          tension: 70,
          friction: 8,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(labelOpacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.spring(labelTranslate, {
          toValue: 0,
          tension: 70,
          friction: 8,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isFocused]);

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={tabStyles.btn}
    >
      <Animated.View
        style={[
          tabStyles.iconWrap,
          { transform: [{ translateY: translateAnim }, { scale: scaleAnim }] },
        ]}
      >
        {/* Active pill background */}
        <Animated.View
          style={[tabStyles.activePill, { opacity: opacityAnim }]}
        />

        <Ionicons
          name={isFocused ? tab.activeIcon : tab.icon}
          size={ms(22)}
          color={isFocused ? colors.primary : colors.muted}
        />
      </Animated.View>

      {/* Label slides up and fades in when active */}
      <Animated.Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={[
          tabStyles.label,
          {
            color: isFocused ? colors.primary : colors.muted,
            opacity: labelOpacity,
            transform: [{ translateY: labelTranslate }],
          },
        ]}
      >
        {tab.name}
      </Animated.Text>
    </TouchableOpacity>
  );
};

// ─── Custom tab bar ───────────────────────────────────────────────────────────
const CustomTabBar = ({ state, navigation }) => {
  const slideAnim = useRef(new Animated.Value(60)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  // Expose the tab navigation so notification taps can jump to a tab.
  registerTabNavigation(navigation);

  // Entrance animation on mount
  useEffect(() => {
    Animated.parallel([
      Animated.spring(slideAnim, {
        toValue: 0,
        tension: 60,
        friction: 10,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  return (
    <Animated.View
      style={[
        tabStyles.container,
        {
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      {/* Glow line at top */}
      <View style={tabStyles.glowLine} />

      <View style={tabStyles.inner}>
        {TABS.map((tab, index) => (
          <TabButton
            key={tab.name}
            tab={tab}
            isFocused={state.index === index}
            onPress={() => navigation.navigate(tab.name)}
          />
        ))}
      </View>
    </Animated.View>
  );
};

// ═════════════════════════════════════════════════════════════════════════════
// MAIN LAYOUT
// ═════════════════════════════════════════════════════════════════════════════
export default function AppLayout() {
  const [showTour, setShowTour] = useState(false);
  const [tab, setTab] = useState("Workouts");
  const { user } = useUser();

  // A notification tap that launched the app waits until this screen exists
  // (navigating earlier closes the app). Release it now.
  useEffect(() => {
    markNavigationReady();
    return markNavigationGone;
  }, []);

  // Period reminders go to everyone; the gender only picks the wording ("your"
  // for women, "her" for anyone tracking a partner). Re-synced on every launch
  // and whenever the gender is edited, so the wording follows the profile.
  // Never prompts for permission here; that's an explicit tap in Periods.
  // Waits until the home screen has drawn — it's notification scheduling the
  // first frame doesn't need.
  useEffect(() => {
    if (!user) return;
    return runAfterStartup(() => syncPeriodReminders({ gender: user.gender }), 2500);
  }, [user?.gender]);

  // Reminders scheduled by an older version (plain text, system sound) are
  // rebuilt once with Jack's copy, picture and tunes. Each is a no-op when
  // already current or when notifications aren't allowed — never prompts.
  useEffect(() => {
    if (!user) return;
    return runAfterStartup(async () => {
      await upgradeWorkoutRemindersIfNeeded(user);
      await upgradeWaterRemindersIfNeeded(user.name);
      await scheduleQuizReminder();
    }, 3000);
  }, [user?._id]);

  // Push Daily Pro: tie purchases to this user and refresh the entitlement
  // (cached on the phone, so Pro also works offline). No-op without a key.
  useEffect(() => {
    if (!user?._id) return;
    return runAfterStartup(() => {
      initPurchases();
      syncWaitlist(); // a pre-registration that couldn't upload earlier
      rememberWorkoutTime(user); // for the pre-workout fuel reminder
      syncCoachReminders(user); // water / walk / snack nudges, capped (coachReminders.js)
      syncProgramReminders(); // the next 7 days of program nudges
    }, 1500);
  }, [user?._id]);

  // First app open only: walk the user through the tabs. Delayed slightly so
  // it doesn't collide with the tab bar's own entrance animation.
  useEffect(() => {
    let active = true;
    const t = setTimeout(async () => {
      try {
        const seen = await hasSeenTabTour();
        if (!seen && active) setShowTour(true);
      } catch {}
    }, 1200);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, []);

  return (
    <SafeAreaView style={layoutStyles.container}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} backgroundColor={colors.background} />
      <Tab.Navigator
        initialRouteName="Workouts" // 👈 Added: set Workouts as default tab
        tabBar={(props) => <CustomTabBar {...props} />}
        screenOptions={{ headerShown: false }}
        screenListeners={({ route }) => ({
          // Bottom-tab switches keep the same /home pathname, so track them here.
          // Gated by the Remote Config flag inside trackScreen().
          focus: () => {
            setTab(route.name);
            trackScreen(route.name);
          },
        })}
      >
        <Tab.Screen name="Report" component={ProgressScreen} />

        <Tab.Screen name="Discover" component={DiscoverScreen} />

        <Tab.Screen name="Workouts" component={WorkoutScreen} />

        <Tab.Screen name="Event" component={EventHub} />
        <Tab.Screen name="Profile" component={ProfileScreen} />
      </Tab.Navigator>

      <TabTourOverlay visible={showTour} onDone={() => setShowTour(false)} />
      {/* Pro launch offer for free users; waits for the tab tour. */}
      <ProOfferDialog blocked={showTour} />
      {/* Rare reminder of a live yearly offer, above the tab bar. */}
      <OfferNudge tab={tab} blocked={showTour} />
      <TodayPlanPopup blocked={showTour} />
      {/* Year recap, once; dates in constants/recap.js. */}
      <RecapPopup blocked={showTour} />
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const tabStyles = StyleSheet.create({
  container: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    borderTopLeftRadius: ms(24),
    borderTopRightRadius: ms(24),
    overflow: "hidden",
    paddingBottom: ms(4),

    // Shadow
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 20,
  },
  glowLine: {
    height: 1,
    marginHorizontal: ms(40),
    backgroundColor: colors.primary,
    opacity: 0.4,
    borderRadius: 1,
  },
  inner: {
    flexDirection: "row",
    paddingTop: ms(8),
    paddingHorizontal: ms(4),
  },
  btn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: ms(6),
    minHeight: ms(52),
  },
  iconWrap: {
    width: ms(42),
    height: ms(36),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: ms(12),
  },
  activePill: {
    position: "absolute",
    width: ms(42),
    height: ms(36),
    borderRadius: ms(12),
    backgroundColor: colors.primary + "20",
    borderWidth: 1,
    borderColor: colors.primary + "35",
  },
  label: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: ms(10),
    marginTop: ms(3),
  },
});

const layoutStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
});

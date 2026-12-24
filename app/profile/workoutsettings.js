import Ionicons from "@expo/vector-icons/Ionicons";
import * as Speech from "expo-speech";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { coachVoice, prepareCoachVoice } from "../../constants/coachVoice";
import { colors } from "../../constants/colors";
import { selectionHaptic, successHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { enableNotifications, useNotificationPermission } from "../../constants/notificationPermission";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";
import {
  getWorkoutSettings,
  REST_OPTIONS,
  setWorkoutSetting,
  VOICE_OPTIONS,
} from "../../constants/workoutSettings";
import { coachRemindersOn, morningPlanOn, setCoachRemindersOn, setMorningPlanOn } from "../../constants/coachReminders";
import { isProActive } from "../../constants/pro";
import ThemeToggleButton from "./ThemeToggleButton";

const ms = (n) => scaling().moderateScale(n);

const Section = ({ title, children }) => (
  <View style={styles.section}>
    <Text style={styles.sectionTitle}>{title}</Text>
    <View style={styles.card}>{children}</View>
  </View>
);

const RowHead = ({ icon, color, title, sub }) => (
  <View style={styles.rowHead}>
    <View style={[styles.iconWrap, { backgroundColor: color + "22" }]}>
      <Ionicons name={icon} size={ms(18)} color={color} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.rowTitle}>{title}</Text>
      {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
    </View>
  </View>
);

const Chips = ({ options, value, onPick, suffix }) => (
  <View style={styles.chips}>
    {options.map((o) => {
      const active = o === value;
      return (
        <Pressable
          key={o}
          onPress={() => onPick(o)}
          style={[styles.chip, active && styles.chipActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
        >
          <Text style={[styles.chipText, active && styles.chipTextActive]}>
            {o === 0 ? "Off" : `${o}${suffix}`}
          </Text>
        </Pressable>
      );
    })}
  </View>
);

/** Pro: "Your plan for today is ready" at 7:30 (constants/coachReminders.js). */
function MorningPlanRow() {
  const [on, setOn] = useState(morningPlanOn);
  return (
    <View style={styles.switchRow}>
      <RowHead icon="sunny-outline" color="#F59E0B" title="Morning plan" sub="7:30 note that today's workout and meals are ready" />
      <Switch
        value={on}
        onValueChange={(v) => {
          selectionHaptic?.();
          setOn(v);
          setMorningPlanOn(v);
          trackEvent("Morning Plan Toggled", { on: v });
        }}
        trackColor={{ true: colors.primary, false: colors.track }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

/** Water / walk / snack nudges between workouts (constants/coachReminders.js). */
function CoachRemindersRow() {
  const [on, setOn] = useState(coachRemindersOn);
  return (
    <View style={styles.switchRow}>
      <RowHead
        icon="walk-outline"
        color="#10B981"
        title="Healthy-habit reminders"
        sub="Water, short walks and snack ideas. At most 1–2 a day"
      />
      <Switch
        value={on}
        onValueChange={(v) => {
          selectionHaptic?.();
          setOn(v);
          setCoachRemindersOn(v);
          trackEvent("Coach Reminders Toggled", { on: v });
        }}
        trackColor={{ true: colors.primary, false: colors.track }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

/**
 * Notifications switch. On = permission granted. Android has no way for an app
 * to revoke its own permission, so switching off opens the phone's settings.
 */
function NotificationsRow() {
  const { user } = useUser();
  const { known, granted, refresh } = useNotificationPermission();
  const [pending, setPending] = useState(false);

  const toggle = async (on) => {
    if (pending) return;
    selectionHaptic?.();
    if (!on) {
      trackEvent("Notifications Manage Tapped", { from: "settings" });
      Linking.openSettings().catch(() => {});
      return;
    }
    setPending(true);
    trackEvent("Notifications Enable Tapped", { from: "settings" });
    const res = await enableNotifications(user);
    setPending(false);
    if (res === "granted") {
      successHaptic?.();
      trackEvent("Notifications Enabled", { from: "settings" });
    }
    refresh();
  };

  return (
    <View style={styles.switchRow}>
      <RowHead
        icon={granted ? "notifications-outline" : "notifications-off-outline"}
        color={granted ? "#F59E0B" : "#DC2626"}
        title="Notifications"
        sub={
          !known
            ? " "
            : granted
              ? "Workout, water and quiz reminders are on"
              : "Off · you're missing all reminders"
        }
      />
      <Switch
        value={granted || pending}
        disabled={!known}
        onValueChange={toggle}
        trackColor={{ true: colors.primary, false: colors.track }}
        thumbColor="#FFFFFF"
        accessibilityLabel="Notifications"
      />
    </View>
  );
}

export default function WorkoutSettingsScreen() {
  const router = useRouter();
  const [s, setS] = useState(getWorkoutSettings);

  useEffect(() => {
    trackEvent("Workout Settings Opened", { ...getWorkoutSettings() });
    return () => Speech.stop();
  }, []);

  const change = (key, value) => {
    const before = s[key];
    if (before === value) return;
    selectionHaptic?.();
    setS(setWorkoutSetting(key, value));
    trackEvent("Workout Setting Changed", { setting: key, from: before, to: value });
  };

  const testVoice = async () => {
    trackEvent("Workout Voice Tested", { voice: s.voice });
    Speech.stop();
    await prepareCoachVoice();
    Speech.speak("Hi! I'm your coach. Let's do ten push ups together.", coachVoice({ rate: 0.9 }));
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="arrow-back" size={ms(22)} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Settings</Text>
          <Text style={styles.subtitle}>Notifications, workouts and appearance</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Section title="Notifications">
          <NotificationsRow />
        </Section>

        <Section title="Rest">
          <RowHead
            icon="cafe-outline"
            color="#2E90FA"
            title="Rest time"
            sub="Break between exercises (you can still add +20/+30)"
          />
          <Chips options={REST_OPTIONS} value={s.restSeconds} suffix="s" onPick={(v) => change("restSeconds", v)} />
        </Section>

        <Section title="Daily habits">
          <CoachRemindersRow />
          {isProActive() ? (
            <>
              <View style={styles.divider} />
              <MorningPlanRow />
            </>
          ) : null}
        </Section>

        <Section title="Sound & coaching">
          <View style={styles.switchRow}>
            <RowHead
              icon="volume-mute-outline"
              color="#64748B"
              title="Always mute"
              sub="Sound is on by default. Turn this on to start workouts silent"
            />
            <Switch
              value={s.alwaysMute}
              onValueChange={(v) => change("alwaysMute", v)}
              trackColor={{ true: colors.primary, false: colors.track }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.switchRow}>
            <RowHead
              icon="bulb-outline"
              color="#00B894"
              title="Coach tips"
              sub="Read out the form steps before each exercise"
            />
            <Switch
              value={s.coachTips}
              onValueChange={(v) => change("coachTips", v)}
              trackColor={{ true: colors.primary, false: colors.track }}
              thumbColor="#FFFFFF"
            />
          </View>
        </Section>

        <Section title="Coach voice">
          {VOICE_OPTIONS.map((o, i) => {
            const active = s.voice === o.id;
            return (
              <View key={o.id}>
                {i > 0 ? <View style={styles.divider} /> : null}
                <Pressable style={styles.voiceRow} onPress={() => change("voice", o.id)} accessibilityRole="radio" accessibilityState={{ checked: active }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{o.label}</Text>
                    <Text style={styles.rowSub}>{o.sub}</Text>
                  </View>
                  <Ionicons
                    name={active ? "radio-button-on" : "radio-button-off"}
                    size={ms(22)}
                    color={active ? colors.primary : colors.textMuted}
                  />
                </Pressable>
              </View>
            );
          })}
          <Pressable style={styles.testBtn} onPress={testVoice}>
            <Ionicons name="play" size={ms(16)} color="#FFFFFF" />
            <Text style={styles.testText}>Test voice</Text>
          </Pressable>
          <Text style={styles.note}>
            Voices come from your phone. If one sounds the same, your phone may not have it installed.
          </Text>
        </Section>

        {/* The toggle brings its own padding, so this card has none. */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Appearance</Text>
          <View style={[styles.card, { padding: 0, paddingVertical: 4 }]}>
            <ThemeToggleButton variant="row" />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  backBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: "OpenSans_700Bold", fontSize: ms(18), color: colors.text },
  subtitle: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  section: { marginTop: 14 },
  sectionTitle: {
    fontFamily: "OpenSans_700Bold",
    fontSize: ms(12),
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
  },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  iconWrap: { width: ms(34), height: ms(34), borderRadius: ms(10), alignItems: "center", justifyContent: "center" },
  rowTitle: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(14), color: colors.text },
  rowSub: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted, marginTop: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  chip: {
    minWidth: ms(48),
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.hairline,
    backgroundColor: colors.screen,
    alignItems: "center",
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.text },
  chipTextActive: { color: "#FFFFFF" },
  divider: { height: 1, backgroundColor: colors.hairline, marginVertical: 12 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  voiceRow: { flexDirection: "row", alignItems: "center", paddingVertical: 2 },
  testBtn: {
    marginTop: 14,
    height: ms(42),
    borderRadius: 14,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  testText: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: "#FFFFFF" },
  note: { fontFamily: "OpenSans_400Regular", fontSize: ms(11), color: colors.textMuted, marginTop: 8, textAlign: "center" },
});

import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, AppState, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import ProgramJourneySheet from "../../components/program/ProgramJourneySheet";
import { colors, isDark } from "../../constants/colors";
import { successHaptic, tapHaptic } from "../../constants/haptics";
import { fromWidget } from "../../constants/launchSource";
import { trackEvent } from "../../constants/mixpanel";
import { DAILY_HABITS, tipFor } from "../../constants/fatLossTips";
import { onProChange, openPro } from "../../constants/pro";
import { getProSessions } from "../../constants/proSessions";
import {
  dayNeedsPro,
  getDayPlan,
  getProgram,
  groupedMoves,
  habitsFor,
  markStarted,
  PROGRAM_LEVEL,
  programLocked,
  programState,
  remindersOn,
  repeatToday,
  restartProgram,
  setHasBar,
  setRemindersOn,
  startNextCycle,
  stopProgram,
  toggleHabit,
} from "../../constants/programs";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
const GREEN = "#10B981";
const fmtDate = (key) => {
  const [y, m, d] = String(key).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
const inDaysText = (n) => (n <= 1 ? "tomorrow" : `in ${n} days`);
const PRO_COLOR = "#FF6B35";

// Programs with reminders ask for notification permission once, on the first
// start, and only while Android still shows the system prompt.
const askNotificationsOnce = async () => {
  try {
    const N = require("expo-notifications");
    const p = await N.getPermissionsAsync();
    if (p.status !== "granted" && p.canAskAgain !== false) await N.requestPermissionsAsync();
  } catch {}
};

/**
 * A beginner plan (First Push-Up / First Pull-Up): today's workout or rest
 * day up top, the whole plan as a week-by-week calendar below. Start plays
 * the day in the normal workout player; finishing it moves the plan on
 * (constants/programs.js).
 */
export default function ProgramScreen() {
  const router = useRouter();
  const { key } = useLocalSearchParams();
  const prog = getProgram(String(key || ""));
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const [preview, setPreview] = useState(null); // a day from the calendar
  const [exercise, setExercise] = useState(null); // a move's how-to
  const [journey, setJourney] = useState(true); // locked plan: its journey sheet

  // Fresh state on every visit (back from a workout) and when the app returns
  // to the foreground (a new day may have started).
  useFocusEffect(
    useCallback(() => {
      refresh();
      setJourney(true);
    }, [refresh]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());
    return () => sub.remove();
  }, [refresh]);
  // Buying Pro (from this screen's paywall) unlocks the rest at once.
  useEffect(() => onProChange(() => refresh()), [refresh]);

  // `tick` re-reads the saved progress (on focus, on app resume, after edits).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const state = useMemo(() => (prog ? programState(prog.key) : null), [prog, tick]);

  useEffect(() => {
    if (!prog || !state) return;
    trackEvent("Beginner Plan Viewed", { plan: prog.key, status: state.status, day: state.dayNumber });
    // Once per visit is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prog?.key]);

  if (!prog || !state) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <Text style={styles.cardTitle}>Plan not found</Text>
        <Pressable style={[styles.startBtn, { marginTop: 16, paddingHorizontal: 24 }]} onPress={() => router.back()}>
          <Text style={styles.startText}>Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  // No Pro: the journey instead of the workouts. (Cards in Discover open the
  // same sheet directly; this covers chat, notifications and the Workouts tab.)
  if (programLocked(prog.key)) {
    return (
      <LinearGradient colors={prog.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.screen, styles.center]}>
        <Image source={prog.mark} style={styles.lockedMark} contentFit="contain" />
        <ProgramJourneySheet
          programKey={journey ? prog.key : null}
          source="plan_screen"
          onClose={(how) => {
            setJourney(false);
            if (how === "pro") return; // the plans open on top; back here reopens the sheet
            if (router.canGoBack()) router.back();
            else router.replace("/home");
          }}
        />
      </LinearGradient>
    );
  }

  const total = prog.days.length;
  const unlockPro = (d, via) => {
    tapHaptic();
    trackEvent("Program Pro Gate", { plan: prog.key, day: d?.day, via });
    setPreview(null);
    openPro(router, `program_${prog.key}`);
  };
  const go = (d, via) => {
    const plan = getDayPlan(prog.key, d.day);
    if (!plan) return;
    // Pro programs: free preview days, then Pro (every start comes through here).
    if (dayNeedsPro(prog.key, d.day)) {
      unlockPro(d, via);
      return;
    }
    tapHaptic();
    if (prog.reminders && !state.started) askNotificationsOnce();
    markStarted(prog.key);
    trackEvent("Beginner Plan Day Started", { plan: prog.key, day: d.day, via, status: state.status, from_widget: fromWidget() });
    setPreview(null);
    router.push({
      pathname: "/workouts/workoutdetail",
      params: { id: String(plan.workoutId), name: plan.bodyPart, level: PROGRAM_LEVEL },
    });
  };
  const startDay = (d, via) => {
    // From day 4 the pull-up plan needs a bar: ask once.
    if (d.needs === "bar" && !state.hasBar) {
      Alert.alert("You'll need a pull-up bar", "From today the workouts use a bar. A doorway bar is fine.", [
        { text: "Not yet", style: "cancel" },
        {
          text: "I have one",
          onPress: () => {
            setHasBar(prog.key);
            go(d, via);
          },
        },
      ]);
      return;
    }
    go(d, via);
  };

  const openMenu = () => {
    tapHaptic();
    Alert.alert(prog.title, "What would you like to do?", [
      {
        text: "Restart from Day 1",
        onPress: () =>
          Alert.alert("Restart the plan?", "Your progress goes back to Day 1.", [
            { text: "Cancel", style: "cancel" },
            {
              text: "Restart",
              style: "destructive",
              onPress: () => {
                restartProgram(prog.key);
                trackEvent("Beginner Plan Restarted", { plan: prog.key, from: state.dayNumber });
                refresh();
              },
            },
          ]),
      },
      ...(prog.reminders
        ? [
            {
              text: remindersOn(prog.key) ? "Turn reminders off" : "Turn reminders on",
              onPress: () => {
                const on = !remindersOn(prog.key);
                setRemindersOn(prog.key, on);
                if (on) askNotificationsOnce();
                trackEvent("Program Reminders Toggled", { plan: prog.key, on });
                Alert.alert(
                  on ? "Reminders on" : "Reminders off",
                  on
                    ? "Up to 4 a day: water before meals, a snack idea and your workout. Never after 9 pm."
                    : "You won't get water, snack or workout reminders for this plan.",
                );
                refresh();
              },
            },
          ]
        : []),
      {
        text: "Stop this plan",
        style: "destructive",
        onPress: () =>
          Alert.alert("Stop the plan?", "Your progress is cleared and it leaves your Workouts tab.", [
            { text: "Cancel", style: "cancel" },
            {
              text: "Stop",
              style: "destructive",
              onPress: () => {
                stopProgram(prog.key);
                trackEvent("Beginner Plan Stopped", { plan: prog.key, at: state.dayNumber });
                refresh();
              },
            },
          ]),
      },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const nextSession = prog.next ? getProSessions().find((s) => s.key === prog.next.session) : null;
  const openNext = () => {
    if (!nextSession) return;
    trackEvent("Beginner Plan Next Tapped", { plan: prog.key, next: nextSession.key });
    router.push({
      pathname: "/workouts/workoutlisting",
      params: { selectedBodyPart: JSON.stringify({ id: nextSession.workoutId, name: nextSession.bodyPart, level: nextSession.level }) },
    });
  };

  // The calendar's rows: the plan's short named phases.
  const phases = prog.phases.map((ph) => ({ ...ph, days: prog.days.filter((d) => d.day >= ph.from && d.day <= ph.to) }));

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconBtn} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={ms(22)} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {prog.title}
        </Text>
        {state.started ? (
          <Pressable onPress={openMenu} hitSlop={10} style={styles.iconBtn} accessibilityLabel="Plan options">
            <Ionicons name="ellipsis-horizontal" size={ms(20)} color={colors.text} />
          </Pressable>
        ) : (
          <View style={styles.iconBtnSpace} />
        )}
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* ── Hero: the goal and how far along you are ── */}
        <LinearGradient colors={prog.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <View style={styles.eyebrowRow}>
                {prog.pro ? <Ionicons name="diamond" size={ms(11)} color="#FFFFFF" /> : null}
                <Text style={styles.heroEyebrow}>{prog.eyebrow || "BEGINNER PLAN"}</Text>
              </View>
              <Text style={styles.heroTitle}>{prog.headline}</Text>
              <View style={styles.heroChips}>
                {[
                  ["calendar-outline", `${total} days`],
                  ["time-outline", prog.minutesLabel || "10 min/day"],
                  ["barbell-outline", `${state.totalWorkouts} workouts`],
                ].map(([icon, label]) => (
                  <View key={icon} style={styles.heroChip}>
                    <Ionicons name={icon} size={ms(11)} color="#FFFFFF" />
                    <Text style={styles.heroChipText}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
            <Image source={prog.mark} style={styles.heroMark} contentFit="contain" />
          </View>
          {state.started ? (
            <>
              <View style={styles.heroTrack}>
                <View style={[styles.heroFill, { width: `${Math.max(state.progress * 100, 4)}%` }]} />
              </View>
              <View style={styles.heroStats}>
                <Text style={styles.heroStat}>
                  {state.status === "finished" ? "Plan complete" : `${prog.cycles && state.cycle > 1 ? `Cycle ${state.cycle} · ` : ""}Day ${state.dayNumber} of ${total}`}
                </Text>
                <Text style={styles.heroStat}>
                  {state.doneCount}/{state.totalWorkouts} done
                </Text>
              </View>
            </>
          ) : null}
        </LinearGradient>

        {prog.equipment && state.status !== "finished" ? (
          <View style={styles.notice}>
            <Ionicons name="construct-outline" size={ms(14)} color={colors.textLight} />
            <Text style={styles.noticeText} numberOfLines={1}>
              {prog.equipment}
            </Text>
          </View>
        ) : null}

        {/* ── Today ── */}
        <TodayCard
          prog={prog}
          state={state}
          onStart={startDay}
          onUnlock={unlockPro}
          onExercise={setExercise}
          onRepeat={() => {
            if (repeatToday(prog.key)) {
              trackEvent("Beginner Plan Day Repeated", { plan: prog.key, day: state.day.day });
              refresh();
            }
          }}
          onStretch={() => {
            const s = getProSessions().find((x) => x.key === "morning");
            if (!s) return;
            trackEvent("Beginner Plan Rest Stretch", { plan: prog.key, day: state.dayNumber });
            router.push({
              pathname: "/workouts/workoutlisting",
              params: { selectedBodyPart: JSON.stringify({ id: s.workoutId, name: s.bodyPart, level: s.level }) },
            });
          }}
          onRestart={() => {
            restartProgram(prog.key);
            trackEvent("Beginner Plan Restarted", { plan: prog.key, from: "finished" });
            refresh();
          }}
          onNextCycle={(feel) => {
            tapHaptic();
            const next = startNextCycle(prog.key, feel);
            trackEvent("Program Cycle Started", { plan: prog.key, cycle: next.cycle, level: next.level, feel });
            refresh();
          }}
          nextLabel={nextSession ? prog.next.label : null}
          onNext={openNext}
        />

        {/* ── Pro programs: today's habits and snack idea ── */}
        {prog.habits && state.status !== "finished" && !dayNeedsPro(prog.key, state.dayNumber) ? (
          <HabitsCard prog={prog} day={state.dayNumber} onChange={refresh} />
        ) : null}

        {/* ── The whole plan, week by week ── */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Your plan</Text>
          <View style={styles.legend}>
            <Legend color={GREEN} label="Done" />
            <Legend ring label="Today" />
            <Legend icon="moon" label="Rest" />
          </View>
        </View>
        {phases.map((ph, pi) => {
          const workouts = ph.days.filter((d) => d.type !== "rest");
          const doneIn = workouts.filter((d) => state.done[d.day]).length;
          return (
            <View key={pi} style={styles.week}>
              <View style={styles.weekHead}>
                <Text style={styles.weekTitle} numberOfLines={1}>
                  {ph.title}
                </Text>
                <Text style={[styles.weekCount, doneIn === workouts.length && { color: GREEN }]}>
                  {doneIn}/{workouts.length}
                </Text>
              </View>
              <View style={styles.dots}>
                {ph.days.map((d) => (
                  <DayDot key={d.day} d={d} state={state} onPress={() => setPreview(d)} />
                ))}
              </View>
            </View>
          );
        })}

        {/* ── How it works ── */}
        <Text style={[styles.sectionTitle, { marginTop: 20 }]}>How it works</Text>
        <View style={styles.howRow}>
          {(
            prog.how || [
              ["repeat", "2 days on,\n1 day off"],
              ["moon", "Rest makes\nyou stronger"],
              ["hourglass-outline", "Missed a day?\nIt waits"],
            ]
          ).map(([icon, text]) => (
            <View key={icon} style={styles.howTile}>
              <View style={[styles.howIcon, { backgroundColor: prog.color + "1A" }]}>
                <Ionicons name={icon} size={ms(16)} color={prog.color} />
              </View>
              <Text style={styles.howText}>{text}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.footNote}>Move slow and controlled. Stop if anything hurts.</Text>
        {prog.howNote ? <Text style={styles.healthNote}>{prog.howNote}</Text> : null}
      </ScrollView>

      <DaySheet
        prog={prog}
        state={state}
        day={preview}
        onClose={() => setPreview(null)}
        onStart={(d) => startDay(d, "calendar")}
        onUnlock={(d) => unlockPro(d, "calendar")}
      />
      <ExerciseSheet exercise={exercise} onClose={() => setExercise(null)} />
    </SafeAreaView>
  );
}

// ── Today card: one clear thing to do (or not) today ────────────────────────
function TodayCard({ prog, state, onStart, onUnlock, onExercise, onRepeat, onStretch, onRestart, onNextCycle, nextLabel, onNext }) {
  const { status, day, next } = state;

  // Pro programs with cycles: the next 28 days are built from how this felt.
  if (status === "finished" && prog.cycles && onNextCycle) {
    return (
      <View style={styles.card}>
        <Text style={styles.bigEmoji}>🏆</Text>
        <Text style={[styles.cardTitle, styles.centerText]}>Cycle {state.cycle} complete!</Text>
        <Text style={[styles.cardSub, styles.centerText]}>
          {state.totalWorkouts} workouts done. Your next 28 days use new moves for the same muscles. How did this cycle feel?
        </Text>
        {[
          { feel: "easy", label: "Too easy", hint: "Harder moves, more reps", icon: "flash" },
          { feel: "right", label: "Just right", hint: "New moves, a little more", icon: "thumbs-up" },
          { feel: "hard", label: "Too hard", hint: "New moves, same effort", icon: "leaf" },
        ].map((o) => (
          <Pressable
            key={o.feel}
            onPress={() => onNextCycle(o.feel)}
            accessibilityRole="button"
            accessibilityLabel={`${o.label}: ${o.hint}`}
            style={({ pressed }) => [styles.feelRow, { borderColor: prog.color }, pressed && styles.pressed]}
          >
            <Ionicons name={o.icon} size={ms(18)} color={prog.color} />
            <View style={{ flex: 1 }}>
              <Text style={styles.feelLabel}>{o.label}</Text>
              <Text style={styles.feelHint}>{o.hint}</Text>
            </View>
            <Ionicons name="chevron-forward" size={ms(16)} color={colors.textLight} />
          </Pressable>
        ))}
        <Pressable style={styles.textBtn} onPress={onRestart}>
          <Text style={[styles.textBtnText, { color: prog.color }]}>Repeat the same 28 days</Text>
        </Pressable>
      </View>
    );
  }

  if (status === "finished") {
    return (
      <View style={styles.card}>
        <Text style={styles.bigEmoji}>🏆</Text>
        <Text style={[styles.cardTitle, styles.centerText]}>Plan complete!</Text>
        <Text style={[styles.cardSub, styles.centerText]}>{state.totalWorkouts} workouts done. Proud of you 💪</Text>
        {nextLabel ? (
          <Pressable style={({ pressed }) => [styles.startBtn, { backgroundColor: prog.color }, pressed && styles.pressed]} onPress={onNext}>
            <Ionicons name="arrow-forward" size={ms(18)} color="#FFFFFF" />
            <Text style={styles.startText}>Next challenge: {nextLabel}</Text>
          </Pressable>
        ) : null}
        <Pressable style={styles.textBtn} onPress={onRestart}>
          <Text style={[styles.textBtnText, { color: prog.color }]}>Run it again</Text>
        </Pressable>
      </View>
    );
  }

  if (status === "rest") {
    return (
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <View style={[styles.stateIcon, { backgroundColor: isDark ? "#25283A" : "#EEF2FF" }]}>
            <Ionicons name="moon" size={ms(20)} color="#6366F1" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>DAY {day.day} OF {prog.days.length}</Text>
            <Text style={styles.cardTitle}>Rest day 😴</Text>
            <Text style={styles.cardLine}>Recovery is when you get stronger</Text>
          </View>
        </View>
        <View style={styles.nextRow}>
          <Ionicons name="calendar-outline" size={ms(15)} color={colors.textLight} />
          <Text style={styles.nextText} numberOfLines={1}>
            Next: <Text style={styles.nextStrong}>Day {next.day}</Text> · {inDaysText(state.inDays)}
          </Text>
        </View>
        <Pressable style={({ pressed }) => [styles.outlineBtn, pressed && styles.pressed]} onPress={onStretch}>
          <Ionicons name="leaf-outline" size={ms(17)} color={GREEN} />
          <Text style={[styles.outlineText, { color: GREEN }]}>Light stretch</Text>
        </Pressable>
        {dayNeedsPro(prog.key, next.day) ? (
          <ProUnlockLine prog={prog} onPress={() => onUnlock(next, "rest")} />
        ) : (
          <Pressable style={styles.textBtn} onPress={() => onStart(next, "rest_early")}>
            <Text style={[styles.textBtnText, { color: prog.color }]}>Start Day {next.day} now</Text>
          </Pressable>
        )}
      </View>
    );
  }

  if (status === "done_today") {
    const restNext = next && next.day > day.day + 1;
    return (
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <View style={[styles.stateIcon, { backgroundColor: GREEN + "22" }]}>
            <Ionicons name="checkmark" size={ms(22)} color={GREEN} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>DAY {day.day} OF {prog.days.length}</Text>
            <Text style={styles.cardTitle}>Day {day.day} done 💪</Text>
            <Text style={styles.cardLine}>See you tomorrow</Text>
          </View>
        </View>
        {next ? (
          <View style={styles.nextRow}>
            <Ionicons name="calendar-outline" size={ms(15)} color={colors.textLight} />
            <Text style={styles.nextText} numberOfLines={2}>
              {restNext ? (
                <>
                  Tomorrow: <Text style={styles.nextStrong}>Rest</Text> · then Day {next.day}
                </>
              ) : (
                <>
                  Tomorrow: <Text style={styles.nextStrong}>Day {next.day}</Text> · {next.title}
                </>
              )}
            </Text>
          </View>
        ) : null}
        {next && dayNeedsPro(prog.key, next.day) ? <ProUnlockLine prog={prog} onPress={() => onUnlock(next, "done")} /> : null}
        <Pressable style={styles.textBtn} onPress={onRepeat}>
          <Text style={[styles.textBtnText, { color: colors.textLight }]}>Too hard? Repeat it</Text>
        </Pressable>
      </View>
    );
  }

  // "new" or "ready": today's workout.
  const plan = getDayPlan(prog.key, day.day);
  const moves = groupedMoves(prog.key, day.day);
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={[styles.stateIcon, { backgroundColor: prog.color + "1F" }]}>
          <Ionicons name={day.type === "test" ? "trophy" : "barbell"} size={ms(20)} color={prog.color} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>DAY {day.day} OF {prog.days.length}</Text>
          <Text style={styles.cardTitle}>{day.title}</Text>
        </View>
        {state.lateDays > 0 ? (
          <View style={styles.welcomePill}>
            <Text style={styles.welcomeText}>Welcome back 🙌</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.metaChips}>
        <MetaChip icon="time-outline" label={`${plan?.minutes || 10} min`} />
        <MetaChip icon="list-outline" label={`${moves.length} moves`} />
        {day.needs === "bar" ? <MetaChip icon="construct-outline" label="Pull-up bar" /> : null}
      </View>
      <View style={styles.moves}>
        {moves.map((m, i) => (
          <Pressable
            key={`${m.name}-${i}`}
            style={({ pressed }) => [styles.moveRow, i > 0 && styles.moveRowNext, pressed && styles.pressed]}
            onPress={() => onExercise(m.exercise)}
            accessibilityRole="button"
            accessibilityLabel={`${m.name}, ${m.sets > 1 ? `${m.sets} sets of ` : ""}${m.label}. How to do it`}
          >
            <View style={styles.moveThumb}>
              {m.exercise.photo ? <Image source={m.exercise.photo} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
            </View>
            <Text style={styles.moveName} numberOfLines={1}>
              {m.name}
            </Text>
            <Text style={styles.moveAmount}>{m.sets > 1 ? `${m.sets} × ${m.label}` : m.label}</Text>
            <Ionicons name="information-circle-outline" size={ms(17)} color={colors.textMuted} />
          </Pressable>
        ))}
      </View>
      {dayNeedsPro(prog.key, day.day) ? (
        <>
          <Pressable
            style={({ pressed }) => [styles.startBtn, { backgroundColor: PRO_COLOR }, pressed && styles.pressed]}
            onPress={() => onUnlock(day, "today")}
            accessibilityRole="button"
          >
            <Ionicons name="diamond" size={ms(16)} color="#FFFFFF" />
            <Text style={styles.startText}>Unlock Day {day.day} with Pro</Text>
          </Pressable>
          <Text style={styles.proNote}>
            Days 1–{prog.pro.freeDays} are free. Pro unlocks all {prog.days.length} days, reminders and daily habits.
          </Text>
        </>
      ) : (
        <>
          <Pressable
            style={({ pressed }) => [styles.startBtn, { backgroundColor: prog.color }, pressed && styles.pressed]}
            onPress={() => onStart(day, status === "new" ? "first" : "today")}
            accessibilityRole="button"
          >
            <Ionicons name="play" size={ms(18)} color="#FFFFFF" />
            <Text style={styles.startText}>{status === "new" ? "Start the plan" : `Start Day ${day.day}`}</Text>
          </Pressable>
          {status === "new" && prog.pro && dayNeedsPro(prog.key, prog.days.length) ? (
            <Text style={styles.proNote}>
              First {prog.pro.freeDays} days free · then Pro
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}

// "Day 4 is a Pro day" line under rest / done cards.
function ProUnlockLine({ prog, onPress }) {
  return (
    <Pressable style={({ pressed }) => [styles.proLine, pressed && styles.pressed]} onPress={onPress} accessibilityRole="button">
      <Ionicons name="diamond" size={ms(14)} color={PRO_COLOR} />
      <Text style={styles.proLineText} numberOfLines={2}>
        Your free days are done. <Text style={{ color: PRO_COLOR }}>Unlock all {prog.days.length} days with Pro</Text>
      </Text>
      <Ionicons name="chevron-forward" size={ms(16)} color={colors.textMuted} />
    </Pressable>
  );
}

// ── Today's habits (Pro programs): water, a walk and one small habit ────────
function HabitsCard({ prog, day, onChange }) {
  const tip = tipFor(day, prog.key);
  const [ticked, setTicked] = useState(() => habitsFor(prog.key));
  const items = [...DAILY_HABITS, { id: "tip", icon: "sparkles", label: tip.habit }];
  const done = items.filter((h) => ticked.includes(h.id)).length;
  const toggle = (h) => {
    const next = toggleHabit(prog.key, h.id);
    setTicked(next);
    if (next.includes(h.id)) {
      tapHaptic();
      if (next.length === items.length) successHaptic();
    }
    trackEvent("Program Habit Ticked", { plan: prog.key, habit: h.id, on: next.includes(h.id), day });
    onChange?.();
  };
  return (
    <View style={styles.card}>
      <View style={[styles.sectionRow, { marginTop: 0, marginBottom: 4 }]}>
        <Text style={styles.sectionTitle}>Today&apos;s habits</Text>
        <Text style={[styles.weekCount, done === items.length && { color: GREEN }]}>
          {done}/{items.length}
        </Text>
      </View>
      {items.map((h) => {
        const on = ticked.includes(h.id);
        return (
          <Pressable
            key={h.id}
            onPress={() => toggle(h)}
            style={({ pressed }) => [styles.habitRow, pressed && styles.pressed]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={h.label}
          >
            <View style={[styles.habitBox, on && { backgroundColor: GREEN, borderColor: GREEN }]}>
              {on ? <Ionicons name="checkmark" size={ms(14)} color="#FFFFFF" /> : null}
            </View>
            <Ionicons name={h.icon} size={ms(16)} color={on ? colors.textMuted : prog.color} />
            <Text style={[styles.habitText, on && styles.habitTextDone]} numberOfLines={2}>
              {h.label}
            </Text>
          </Pressable>
        );
      })}
      <View style={styles.snackRow}>
        <Text style={styles.snackEmoji}>🥗</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.snackLabel}>SNACK IDEA</Text>
          <Text style={styles.snackText}>{tip.snack}</Text>
        </View>
      </View>
    </View>
  );
}

// ── One day in the calendar ─────────────────────────────────────────────────
function DayDot({ d, state, onPress }) {
  const done = !!state.done[d.day];
  const current = state.status !== "finished" && d.day === state.dayNumber;
  const rest = d.type === "rest";
  const past = d.day < state.dayNumber || state.status === "finished";
  let body;
  if (done) body = <Ionicons name="checkmark" size={ms(16)} color="#FFFFFF" />;
  else if (rest) body = <Ionicons name="moon" size={ms(12)} color={current ? colors.primary : past ? colors.textMuted : colors.track} />;
  else if (d.type === "test") body = <Ionicons name="trophy" size={ms(14)} color={current ? colors.primary : "#F59E0B"} />;
  else body = <Text style={[styles.dotNum, current && styles.dotNumCurrent]}>{d.day}</Text>;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={3}
      style={[
        styles.dot,
        rest && styles.dotRest,
        done && styles.dotDone,
        current && styles.dotCurrent,
        current && done && styles.dotCurrentDone,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Day ${d.day}, ${rest ? "rest day" : d.title}${done ? ", done" : ""}${current ? ", today" : ""}`}
    >
      {body}
    </Pressable>
  );
}

function MetaChip({ icon, label }) {
  return (
    <View style={styles.metaChip}>
      <Ionicons name={icon} size={ms(12)} color={colors.textLight} />
      <Text style={styles.metaChipText}>{label}</Text>
    </View>
  );
}

function Legend({ color, ring, icon, label }) {
  return (
    <View style={styles.legendItem}>
      {icon ? (
        <Ionicons name={icon} size={ms(11)} color={colors.textMuted} />
      ) : (
        <View style={[styles.legendDot, color && { backgroundColor: color }, ring && styles.legendRing]} />
      )}
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

// ── A day from the calendar: what's in it, and Start when it's the one ──────
function DaySheet({ prog, state, day, onClose, onStart, onUnlock }) {
  const insets = useSafeAreaInsets();
  if (!day) return null;
  const done = state.done[day.day];
  const isNext = state.next && state.next.day === day.day && ["new", "ready", "rest"].includes(state.status);
  const plan = day.type === "rest" ? null : getDayPlan(prog.key, day.day);
  const moves = plan ? groupedMoves(prog.key, day.day) : [];
  const locked = !done && !isNext && day.type !== "rest" && state.next && day.day > state.next.day;
  const proDay = day.type !== "rest" && dayNeedsPro(prog.key, day.day);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { marginBottom: 12 + insets.bottom }]}>
          <View style={styles.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>
                DAY {day.day}
                {done ? ` · DONE ${fmtDate(done).toUpperCase()}` : ` · ${String(day.phase).toUpperCase()}`}
              </Text>
              <Text style={styles.cardTitle}>{day.title}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn} accessibilityLabel="Close">
              <Ionicons name="close" size={ms(18)} color={colors.textMuted} />
            </Pressable>
          </View>
          {day.type === "rest" ? (
            <Text style={styles.cardSub}>Recovery day. Nothing to do: your muscles grow today.</Text>
          ) : (
            <>
              <View style={styles.metaChips}>
                <MetaChip icon="time-outline" label={`${plan?.minutes || 10} min`} />
                <MetaChip icon="list-outline" label={`${moves.length} moves`} />
                {day.needs === "bar" ? <MetaChip icon="construct-outline" label="Pull-up bar" /> : null}
              </View>
              <View style={styles.moves}>
                {moves.map((m, i) => (
                  <View key={`${m.name}-${i}`} style={[styles.moveRow, i > 0 && styles.moveRowNext]}>
                    <View style={styles.moveThumb}>
                      {m.exercise.photo ? <Image source={m.exercise.photo} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
                    </View>
                    <Text style={styles.moveName} numberOfLines={1}>
                      {m.name}
                    </Text>
                    <Text style={styles.moveAmount}>{m.sets > 1 ? `${m.sets} × ${m.label}` : m.label}</Text>
                  </View>
                ))}
              </View>
              {proDay ? (
                <Pressable
                  style={({ pressed }) => [styles.startBtn, { backgroundColor: PRO_COLOR }, pressed && styles.pressed]}
                  onPress={() => onUnlock(day)}
                >
                  <Ionicons name="diamond" size={ms(16)} color="#FFFFFF" />
                  <Text style={styles.startText}>Unlock with Pro</Text>
                </Pressable>
              ) : isNext && state.status !== "done_today" ? (
                <Pressable style={({ pressed }) => [styles.startBtn, { backgroundColor: prog.color }, pressed && styles.pressed]} onPress={() => onStart(day)}>
                  <Ionicons name="play" size={ms(18)} color="#FFFFFF" />
                  <Text style={styles.startText}>Start Day {day.day}</Text>
                </Pressable>
              ) : done ? (
                <Pressable style={({ pressed }) => [styles.outlineBtn, pressed && styles.pressed]} onPress={() => onStart(day)}>
                  <Ionicons name="refresh" size={ms(17)} color={prog.color} />
                  <Text style={[styles.outlineText, { color: prog.color }]}>Do it again</Text>
                </Pressable>
              ) : locked ? (
                <View style={styles.lockedRow}>
                  <Ionicons name="lock-closed" size={ms(14)} color={colors.textMuted} />
                  <Text style={styles.lockedText}>Unlocks after Day {state.next.day}</Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

// ── How to do a move ────────────────────────────────────────────────────────
function ExerciseSheet({ exercise, onClose }) {
  const insets = useSafeAreaInsets();
  if (!exercise) return null;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { marginBottom: 12 + insets.bottom }]}>
          <View style={styles.sheetHead}>
            <Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={2}>
              {exercise.name}
            </Text>
            <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn} accessibilityLabel="Close">
              <Ionicons name="close" size={ms(18)} color={colors.textMuted} />
            </Pressable>
          </View>
          {exercise.photo ? (
            <View style={styles.exPhoto}>
              <Image source={exercise.photo} style={StyleSheet.absoluteFill} contentFit="contain" />
            </View>
          ) : null}
          {exercise.description ? <Text style={styles.cardSub}>{exercise.description}</Text> : null}
          {(exercise.steps || []).map((s, i) => (
            <View key={i} style={styles.stepRow}>
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText}>{s}</Text>
            </View>
          ))}
          <Pressable
            style={({ pressed }) => [styles.outlineBtn, pressed && styles.pressed]}
            onPress={() => {
              successHaptic?.();
              onClose();
            }}
          >
            <Text style={[styles.outlineText, { color: colors.text }]}>Got it</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const DOT = ms(36);
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  center: { alignItems: "center", justifyContent: "center" },
  centerText: { textAlign: "center" },
  lockedMark: { width: ms(120), height: ms(120) },
  pressed: { opacity: 0.88 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  iconBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnSpace: { width: ms(38) },
  headerTitle: { flex: 1, fontFamily: "OpenSans_700Bold", fontSize: ms(17), color: colors.text },
  content: { paddingHorizontal: 16, paddingBottom: 40 },

  hero: { borderRadius: 20, padding: 16, marginTop: 4 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  heroEyebrow: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10.5), color: "rgba(255,255,255,0.85)", letterSpacing: 0.8 },
  heroTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(22), color: "#FFFFFF", marginTop: 2 },
  heroChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  heroChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  heroChipText: { fontFamily: "OpenSans_700Bold", fontSize: ms(11), color: "#FFFFFF" },
  heroMark: { width: ms(72), height: ms(72) },
  heroTrack: { height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.3)", marginTop: 14, overflow: "hidden" },
  heroFill: { height: "100%", borderRadius: 4, backgroundColor: "#FFFFFF" },
  heroStats: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  heroStat: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: "#FFFFFF" },

  notice: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    marginTop: 10,
    paddingHorizontal: 4,
  },
  noticeText: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textLight },

  card: {
    marginTop: 14,
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 16,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  stateIcon: { width: ms(42), height: ms(42), borderRadius: ms(14), alignItems: "center", justifyContent: "center" },
  eyebrow: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10), color: colors.textMuted, letterSpacing: 0.8 },
  cardTitle: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(17), color: colors.text, marginTop: 1 },
  cardSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(13), color: colors.textLight, lineHeight: ms(19), marginTop: 10 },
  cardMeta: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textMuted, marginTop: 10 },
  cardLine: { fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: colors.textLight, marginTop: 1 },
  welcomePill: { backgroundColor: GREEN + "1F", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  welcomeText: { fontFamily: "OpenSans_700Bold", fontSize: ms(11), color: GREEN },
  metaChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.screen,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  metaChipText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11.5), color: colors.textLight },
  bigEmoji: { fontSize: ms(44), textAlign: "center" },

  moves: { marginTop: 8 },
  moveRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
  moveRowNext: { borderTopWidth: 1, borderTopColor: colors.hairline },
  moveThumb: { width: ms(48), height: ms(32), borderRadius: 8, overflow: "hidden", backgroundColor: "#F5F5F5" },
  moveName: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.text },
  moveAmount: { fontFamily: "OpenSans_700Bold", fontSize: ms(12.5), color: colors.text },

  startBtn: {
    marginTop: 14,
    height: ms(50),
    borderRadius: 14,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  startText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15), color: "#FFFFFF" },
  outlineBtn: {
    marginTop: 14,
    height: ms(46),
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  outlineText: { fontFamily: "OpenSans_700Bold", fontSize: ms(14) },
  textBtn: { alignSelf: "center", paddingVertical: 10, marginTop: 4 },
  feelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginTop: 10,
  },
  feelLabel: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(14), color: colors.text },
  feelHint: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: colors.textLight, marginTop: 1 },
  textBtnText: { fontFamily: "OpenSans_700Bold", fontSize: ms(13) },
  nextRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.screen,
  },
  nextText: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(12.5), color: colors.textLight },
  nextStrong: { fontFamily: "OpenSans_700Bold", color: colors.text },

  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 22 },
  sectionTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(15.5), color: colors.text },
  legend: { flexDirection: "row", gap: 10 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendRing: { borderWidth: 2, borderColor: colors.primary, backgroundColor: "transparent" },
  legendText: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textMuted },
  week: {
    marginTop: 10,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 12,
  },
  weekHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  weekTitle: { flex: 1, fontFamily: "OpenSans_700Bold", fontSize: ms(13), color: colors.text },
  weekCount: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: colors.textMuted },
  dots: { flexDirection: "row", gap: ms(10) },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.track,
  },
  dotRest: { backgroundColor: colors.screen, borderColor: "transparent" },
  dotDone: { backgroundColor: GREEN, borderColor: GREEN },
  dotCurrent: { borderWidth: 2.5, borderColor: colors.primary, backgroundColor: colors.primarySoft },
  dotCurrentDone: { backgroundColor: GREEN },
  dotNum: { fontFamily: "OpenSans_700Bold", fontSize: ms(12.5), color: colors.textMuted },
  dotNumCurrent: { color: colors.primary },

  howRow: { flexDirection: "row", gap: 10, marginTop: 10 },
  howTile: {
    flex: 1,
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  howIcon: { width: ms(34), height: ms(34), borderRadius: ms(12), alignItems: "center", justifyContent: "center" },
  howText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(11.5), lineHeight: ms(15), color: colors.text, textAlign: "center" },
  footNote: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: colors.textMuted, textAlign: "center", marginTop: 14 },
  healthNote: {
    fontFamily: "OpenSans_500Medium",
    fontSize: ms(10.5),
    lineHeight: ms(15),
    color: colors.textMuted,
    textAlign: "center",
    marginTop: 8,
    paddingHorizontal: 8,
  },
  eyebrowRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  proNote: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: colors.textMuted, textAlign: "center", marginTop: 8 },
  proLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: PRO_COLOR + "14",
  },
  proLineText: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: colors.text, lineHeight: ms(17) },
  habitRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9 },
  habitBox: {
    width: ms(22),
    height: ms(22),
    borderRadius: ms(7),
    borderWidth: 2,
    borderColor: colors.track,
    alignItems: "center",
    justifyContent: "center",
  },
  habitText: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(13.5), color: colors.text },
  habitTextDone: { color: colors.textMuted, textDecorationLine: "line-through" },
  snackRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: isDark ? "#1F2A22" : "#ECFDF5",
  },
  snackEmoji: { fontSize: ms(22) },
  snackLabel: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(10), color: GREEN, letterSpacing: 0.8 },
  snackText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.text, marginTop: 1 },

  sheetRoot: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { backgroundColor: colors.card, borderRadius: 24, marginHorizontal: 12, padding: 16, maxHeight: "86%" },
  sheetHead: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  closeBtn: {
    width: ms(30),
    height: ms(30),
    borderRadius: ms(15),
    backgroundColor: colors.screen,
    alignItems: "center",
    justifyContent: "center",
  },
  lockedRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 14, paddingVertical: 8 },
  lockedText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12.5), color: colors.textMuted },
  exPhoto: { width: "100%", aspectRatio: 3 / 2, borderRadius: 14, overflow: "hidden", backgroundColor: "#FFFFFF", marginTop: 12 },
  stepRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 10 },
  stepNum: { width: ms(22), height: ms(22), borderRadius: ms(11), backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  stepNumText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(11.5), color: colors.primary },
  stepText: { flex: 1, fontFamily: "OpenSans_500Medium", fontSize: ms(13), color: colors.text, lineHeight: ms(19) },
});

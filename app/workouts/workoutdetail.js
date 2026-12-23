import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { preloadExerciseVideo } from "../../components/workout/ExerciseVideoPlayer";
import { prepareCoachVoice } from "../../constants/coachVoice";
import { preloadExercisePhoto } from "../../components/workout/exercisePhotos";
import { logWorkoutCompleted } from "../../constants/analytics";
import { colors } from "../../constants/colors";
import { findPlan } from "../../constants/customWorkouts";
import { trackEvent } from "../../constants/mixpanel";
import { workoutType } from "../../constants/workoutType";
import { successHaptic, tapHaptic } from "../../constants/haptics";
import { Logger } from "../../constants/Logger";
import { useUser } from "../../constants/UserContext";
import { scaling } from "../../constants/useScaling";
import {
  getAllWorkouts,
  getCurrentStreak,
  initDB,
  insertMultipleWorkouts,
} from "../../offlinedb/workoutdb";
import { EXPRESSION_IMAGES, syncWidget } from "../../constants/widgetPromo";
import { Image as ExpoImage } from "expo-image";
import {
  exercisePrefill,
  setChatContext,
} from "../../constants/chatContext";
import { markProgramDay } from "../../constants/programs";
import { canPlay } from "../../constants/proAccess";
import { fromWidget } from "../../constants/launchSource";
import CongratsScreen from "./Componenets/CongratsScreen";
import CurrentWorkout, { applyAlwaysMute } from "./Componenets/CurrentWorkout";
import NextWorkoutInfo from "./Componenets/NextWorkoutInfo";

export default function WorkoutDetail() {
  const { id, name, level } = useLocalSearchParams();
  const router = useRouter();
  const [quitModalVisible, setQuitModalVisible] = useState(false);
  const { user } = useUser();

  // ─── Helper: normalize strings for comparison ────────────────────────────
  // Many string-mismatch bugs come from extra whitespace or casing differences
  // ("Shoulder" vs "shoulder", "Full Body" vs " Full Body "). Normalizing both
  // sides before comparing makes the lookup defensive against those.
  const normalize = (s) =>
    String(s ?? "")
      .toLowerCase()
      .trim();

  const bodyPartObj = { id: Number(id), name, level };

  // ─── BUG FIX 2: Case-insensitive + trimmed lookup ────────────────────────
  // The original strict === comparison silently failed when the navigating
  // screen passed slightly different strings (e.g. "shoulder" vs "Shoulder"),
  // returning undefined and causing the save to be skipped with no UI feedback.
  // Built-in plan, or a custom workout (level "Custom") — see customWorkouts.js.
  // Memoised: a custom plan is rebuilt by toPlan(), and a new object every
  // render would re-run effects that depend on it.
  const workoutsListForBodyPart = useMemo(
    () => findPlan(id, name, level),
    [id, name, level],
  );

  const workouts = workoutsListForBodyPart;
  // Decided once on entry: a link or notification can open a Pro workout
  // directly, without the Start button's checks. Once in, a workout is never
  // stopped half-way.
  const [allowed] = useState(() => canPlay(workoutsListForBodyPart));
  // Opened within 30 min of a home-screen widget tap (constants/launchSource.js).
  const [widgetRun] = useState(fromWidget);
  useEffect(() => {
    if (!allowed) trackEvent("Pro Workout Blocked", { plan: workoutsListForBodyPart?.bodyPart || "" });
  }, [allowed, workoutsListForBodyPart]);
  const totalCount = workouts?.workoutList?.length || 0;

  // ─── BUG FIX 6: Diagnostic log so we can debug silent failures in prod ───
  useEffect(() => {
    Logger.log("WorkoutDetail mounted with params:", {
      paramId: id,
      paramName: name,
      paramLevel: level,
      found: !!workoutsListForBodyPart,
      workoutId: workoutsListForBodyPart?.workoutId,
      bodyPart: workoutsListForBodyPart?.bodyPart,
      totalExercises: workoutsListForBodyPart?.workoutList?.length,
    });

    if (!workoutsListForBodyPart) {
      Logger.log(
        "WorkoutDetail: NO MATCH FOUND — check params vs workoutListGlobal",
      );
    }
  }, [id, name, level, workoutsListForBodyPart]);

  const [index, setIndex] = useState(0);
  const [completedIndices, setCompletedIndices] = useState(new Set());
  const [loadingPage, setLoadingPage] = useState("play_workout");

  // The first exercise has no rest screen before it to preload its clip, so
  // start fetching it as soon as the plan is known.
  const firstVideo = workouts?.workoutList?.[0]?.video;
  useEffect(() => {
    preloadExerciseVideo(firstVideo);
  }, [firstVideo]);

  // Pick the coach's deep voice before the first instruction is spoken.
  useEffect(() => {
    prepareCoachVoice();
  }, []);
  // Runs during this render, before the first exercise mounts and reads it.
  useState(() => applyAlwaysMute());

  // The rest screen after this exercise shows the next one's photo: decode it
  // now so it's on screen the moment the rest starts.
  const nextPhoto = workouts?.workoutList?.[index + 1]?.photo;
  useEffect(() => {
    preloadExercisePhoto(nextPhoto);
  }, [nextPhoto]);

  // Tell the floating trainer bubble which exercise is on screen, so tapping
  // Jack opens the chat with a "how do I perform this?" question ready to send.
  const currentExerciseName = workouts?.workoutList?.[index]?.name;
  useEffect(() => {
    if (currentExerciseName) {
      setChatContext({
        kind: "exercise",
        title: currentExerciseName,
        prefill: exercisePrefill(currentExerciseName),
      });
    }
    return () => setChatContext(null); // plain chat everywhere else
  }, [currentExerciseName]);

  // When the user entered the workout — used to report total time on completion.
  const startTimeRef = useRef(Date.now());

  // Controls whether CongratsScreen can render
  // "none"   → not finished yet
  // "saving" → DB insert in progress, show loader
  // "done"   → DB done, render CongratsScreen
  const [finishState, setFinishState] = useState("none");
  // League + points from Congrats, shown in the header beside the back button.
  const [league, setLeague] = useState(null);

  // ─── BUG FIX 1: Composite key for the save guard ─────────────────────────
  // The original guard used `workoutId` alone. But workoutId is shared across
  // levels of the same body part (Chest Beginner, Chest Intermediate, and
  // Chest Advanced all have workoutId=4). That meant once any Chest workout
  // was saved, subsequent Chest workouts at different levels would be skipped.
  //
  // We now key by `workoutId + bodyPart + level` so the three Chest levels
  // are treated as three distinct workouts.
  const lastSavedWorkoutKeyRef = useRef(null);

  const getWorkoutKey = () =>
    workouts
      ? `${workouts.workoutId}-${workouts.bodyPart}-${workouts.level}`
      : null;

  const completedCount = completedIndices.size;

  // What Jack says when they try to leave, by how far they've got.
  const quitMood = (() => {
    const first = (user?.name || "").trim().split(/\s+/)[0] || "champ";
    const left = Math.max(totalCount - completedCount, 0);
    const pct = totalCount > 0 ? completedCount / totalCount : 0;
    if (completedCount === 0) {
      return {
        jack: "sad",
        title: "Leaving already? 🥺",
        message: "We haven't even warmed up! Just one exercise — I'll count every rep with you.",
      };
    }
    if (pct >= 0.8) {
      return {
        jack: "wow",
        title: `Only ${left} left, ${first}?! 😱`,
        message: "You're SO close. Quitting now would hurt me more than leg day.",
      };
    }
    if (pct >= 0.5) {
      return {
        jack: "think",
        title: "Past halfway! Don't stop now 🔥",
        message: `${completedCount} of ${totalCount} done. Finish strong and I'll throw you a mini party 🎉`,
      };
    }
    return {
      jack: "phone",
      title: "Don't ghost me, " + first + " 💔",
      message: `${completedCount} of ${totalCount} done. Leaving now is like walking out at the movie's intro 🍿`,
    };
  })();

  const workoutCompletedWorkouts =
    workouts?.workoutList?.filter((_, i) => completedIndices.has(i)) ?? [];

  const markCompleted = (idx) => {
    setCompletedIndices((prev) => {
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
  };

  const markIncomplete = (idx) => {
    setCompletedIndices((prev) => {
      const next = new Set(prev);
      next.delete(idx);
      return next;
    });
  };

  // ─── Save completed workouts to DB, then open Congrats ───────────────────
  const finishWorkoutAndSave = async (completedList) => {
    const currentKey = getWorkoutKey();

    // BUG FIX 1 GUARD: skip only if THIS exact (workoutId + bodyPart + level)
    // was already saved. Different workouts always pass through.
    if (
      lastSavedWorkoutKeyRef.current &&
      lastSavedWorkoutKeyRef.current === currentKey
    ) {
      Logger.log(
        "Skipping save: this exact workout already saved →",
        currentKey,
      );
      setFinishState("done");
      return;
    }

    // A beginner-plan day counts once at least half of it was done.
    if (workouts?.program && (completedList?.length || 0) >= Math.ceil(totalCount * 0.5)) {
      if (markProgramDay(workouts.program.key, workouts.program.day)) {
        trackEvent("Beginner Plan Day Completed", {
          plan: workouts.program.key,
          day: workouts.program.day,
          completed: completedList.length,
          total: totalCount,
          from_widget: widgetRun,
        });
      }
    }

    setFinishState("saving");

    try {
      if (!workouts?.workoutId) {
        Logger.log(
          "Skipping save: workoutId missing — likely a param mismatch",
          { params: { id, name, level }, workouts },
        );
        setFinishState("done");
        return;
      }

      if (!completedList || completedList.length === 0) {
        Logger.log("Skipping save: no completed workouts in list");
        setFinishState("done");
        return;
      }

      await initDB();

      const completedWorkouts = completedList
        .filter((w) => w?.name)
        // Custom workouts credit each exercise to the plan it came from, so
        // stats, attendance and body-part balance stay correct.
        .map((w) => ({
          workoutId: String(w._srcWorkoutId ?? workouts.workoutId),
          calories: String(w.calories || 0),
          name: w.name,
          bodyPart: w._srcBodyPart || workouts.bodyPart || "",
          level: w._srcLevel || workouts.level || "",
        }));

      if (completedWorkouts.length === 0) {
        Logger.log("Skipping save: empty after filter");
        setFinishState("done");
        return;
      }

      Logger.log(
        "Inserting workouts:",
        completedWorkouts.length,
        "key:",
        currentKey,
      );

      await insertMultipleWorkouts(completedWorkouts);

      // Remember the composite key so duplicate saves of the SAME workout
      // (e.g. accidental re-trigger) are blocked, while different workouts
      // (different level / body part) still save normally.
      lastSavedWorkoutKeyRef.current = currentKey;

      // Conversion signal for Google Ads (imported from Firebase). Fired only
      // after a real save, so skipped/duplicate finishes never count.
      logWorkoutCompleted({
        exercisesDone: completedWorkouts.length,
        exercisesTotal: totalCount,
        durationSec: (Date.now() - startTimeRef.current) / 1000,
      });

      const allWorkouts = await getAllWorkouts();
      Logger.log(
        "Save successful. Total workouts in DB now:",
        allWorkouts.length,
      );

      // Refresh the home-screen widget straight away — finishing a session is
      // the moment the streak changes, and waiting for the user to open the
      // Profile tab would leave Jack nagging someone who already trained.
      syncWidget({
        name: user?.name,
        streak: await getCurrentStreak(),
        daysSinceLast: 0, // they just finished one
      });
    } catch (error) {
      Logger.log("Workout save failed:", error);
      // Don't update lastSavedWorkoutKeyRef on failure → allows retry on next attempt
    } finally {
      // Whether success or failure → proceed to Congrats (which shows the ad)
      setFinishState("done");
    }
  };

  // ─── Next Exercise ───────────────────────────────────────────────────────
  const onNextWorkout = () => {
    const nextIndex = index + 1;

    // Build the updated completed-indices set synchronously so we can pass
    // the correct list into the DB save without waiting on setState.
    const updatedCompleted = new Set(completedIndices);
    updatedCompleted.add(index);
    setCompletedIndices(updatedCompleted);

    setIndex(nextIndex);

    if (nextIndex >= totalCount) {
      successHaptic(); // whole workout done
      // Finished — compute completed list and save BEFORE showing congrats
      const completedList =
        workouts?.workoutList?.filter((_, i) => updatedCompleted.has(i)) ?? [];
      finishWorkoutAndSave(completedList);
    } else {
      tapHaptic(); // exercise done → next
      setLoadingPage("next_workout");
    }
  };

  // ─── Previous ────────────────────────────────────────────────────────────
  const handlePrev = () => {
    if (index <= 0) return;
    const prevIndex = index - 1;
    markIncomplete(prevIndex);
    setIndex(prevIndex);
    setLoadingPage("next_workout");
  };

  // ─── Skip (does NOT mark completed) ──────────────────────────────────────
  const handleSkip = () => {
    const nextIndex = index + 1;
    setIndex(nextIndex);

    if (nextIndex >= totalCount) {
      // Finished via skip — save whatever was completed up to now.
      // Note: if the user skipped every exercise, completedIndices is empty
      // and finishWorkoutAndSave will short-circuit (no save). That's intentional.
      const completedList =
        workouts?.workoutList?.filter((_, i) => completedIndices.has(i)) ?? [];
      finishWorkoutAndSave(completedList);
    } else {
      setLoadingPage("next_workout");
    }
  };

  // Helper: are we on the finish flow?
  const isFinishing = index >= totalCount;

  // The workout is already saved by the time Congrats shows, so there is nothing
  // to "quit" — go straight back to the Workouts screen instead of asking.
  const exitToWorkouts = () => {
    // A beginner-plan day returns to its plan screen (it shows what's next).
    if (workouts?.program) {
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: "/discover/program", params: { key: workouts.program.key } });
      return;
    }
    router.replace("/home");
  };

  // Android hardware back: mirror the header button in both states.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (isFinishing) {
        exitToWorkouts();
      } else {
        setQuitModalVisible(true);
      }
      return true; // we handled it
    });
    return () => sub.remove();
  }, [isFinishing]);

  // ─── Safety: if workout lookup failed entirely, render a fallback ────────
  // Without this, accessing `workouts.bodyPart` below would throw and crash
  // the screen with a red box, which is worse than a friendly message.
  if (!workouts) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            activeOpacity={0.8}
            style={styles.backButton}
          >
            <Ionicons
              name="arrow-back"
              size={scaling().moderateScale(24)}
              color={colors.primary}
            />
          </TouchableOpacity>
        </View>
        <View style={styles.savingContainer}>
          <Text style={styles.savingText}>
            Workout not found. Please go back and try again.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!allowed) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/home"))} activeOpacity={0.8} style={styles.backButton}>
            <Ionicons name="arrow-back" size={scaling().moderateScale(24)} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <View style={styles.savingContainer}>
          <Ionicons name="diamond" size={scaling().moderateScale(36)} color={colors.primary} />
          <Text style={[styles.savingText, { marginTop: scaling().moderateScale(12) }]}>
            This workout is part of Push Daily Pro.
          </Text>
          <TouchableOpacity
            onPress={() => {
              tapHaptic();
              router.replace({ pathname: "/pro/paywall", params: { source: "workout_link" } });
            }}
            activeOpacity={0.85}
            style={{ marginTop: scaling().moderateScale(16), backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: scaling().moderateScale(22), paddingVertical: scaling().moderateScale(11) }}
          >
            <Text style={{ color: "#FFFFFF", fontFamily: "OpenSans_700Bold", fontSize: scaling().moderateScale(14) }}>See Pro plans</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Animated.View style={styles.header}>
        <TouchableOpacity
          onPress={() =>
            isFinishing ? exitToWorkouts() : setQuitModalVisible(true)
          }
          activeOpacity={0.8}
          style={styles.backButton}
        >
          <Ionicons
            name="arrow-back"
            size={scaling().moderateScale(24)}
            color={colors.primary}
          />
        </TouchableOpacity>

        {/* Where you are, in one quiet line beside the back button (the old
            count + progress bar took a whole row). */}
        <View style={styles.headerCount}>
          {isFinishing && finishState === "done" && league ? (
            <View accessible accessibilityLabel={`${league.title} league, ${league.score} points${league.earned ? `, plus ${league.earned} today` : ""}${league.remaining > 0 ? `, ${league.remaining} to ${league.nextTitle}` : ""}`}>
              <View style={styles.leagueRow}>
                <Text style={styles.leagueEmoji}>{league.emoji}</Text>
                <Text style={styles.leagueText} numberOfLines={1}>
                  {league.title} <Text style={styles.headerCountNum}>{league.score}</Text>
                </Text>
                {league.earned > 0 ? (
                  <View style={styles.leaguePill}>
                    <Text style={styles.leaguePillText}>+{league.earned}</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.leagueTrack}>
                <View style={[styles.leagueFill, { width: `${Math.max(league.percent, 4)}%` }]} />
              </View>
            </View>
          ) : !isFinishing && totalCount > 0 ? (
            <Text style={styles.headerCountText} numberOfLines={1}>
              Exercise{" "}
              <Text style={styles.headerCountNum}>
                {Math.min(index + 1, totalCount)}
              </Text>{" "}
              of {totalCount}
            </Text>
          ) : null}
        </View>

        {/* Skip the exercise on screen (or, while resting, the one up next) —
            not counted as done. */}
        {!isFinishing && (
          <TouchableOpacity
            style={styles.skipButton}
            onPress={handleSkip}
            activeOpacity={0.8}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={`Skip ${workouts.workoutList[index]?.name}`}
          >
            <Text style={styles.skipText}>Skip</Text>
            <Ionicons
              name="play-skip-forward"
              size={scaling().moderateScale(14)}
              color={colors.primary}
            />
          </TouchableOpacity>
        )}
      </Animated.View>


      <ScrollView
        style={styles.scrollView}
        // Lets the rest screen stretch to the visible height so its timer
        // never sits below the fold.
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
      >
        {isFinishing ? (
          finishState === "done" ? (
            <CongratsScreen
              workouts={workouts}
              workoutCompletedWorkouts={workoutCompletedWorkouts}
              userId={user?._id}
              startTime={startTimeRef.current}
              fromWidget={widgetRun}
              onLeague={setLeague}
            />
          ) : (
            // Saving state — small inline loader before Congrats appears
            <View style={styles.savingContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.savingText}>Saving your workout…</Text>
            </View>
          )
        ) : loadingPage === "next_workout" ? (
          <NextWorkoutInfo
            workouts={workouts}
            index={index}
            setIndex={setIndex}
            setLoadingPage={setLoadingPage}
          />
        ) : (
          <CurrentWorkout
            workout={workouts.workoutList[index]}
            index={index}
            setIndex={setIndex}
            setLoadingPage={setLoadingPage}
            onNext={onNextWorkout}
          />
        )}
      </ScrollView>

      {loadingPage === "next_workout" && !isFinishing && (
        <View style={styles.footer}>
          <TouchableOpacity
            style={[
              styles.navButton,
              styles.prevButton,
              index === 0 && styles.disabledButton,
            ]}
            onPress={handlePrev}
            disabled={index === 0}
          >
            <Ionicons
              name="arrow-back"
              size={20}
              color={index === 0 ? "#CBD5E1" : colors.primary}
            />
            <Text
              style={[
                styles.navButtonText,
                index === 0 && styles.disabledButtonText,
              ]}
            >
              Previous
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.navButton, styles.nextButton]}
            onPress={() => setLoadingPage("play_workout")}
          >
            <Text style={styles.nextButtonText}>Skip Rest</Text>
            <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      )}

      {loadingPage === "play_workout" && !isFinishing && (
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.nextBtn}
            onPress={onNextWorkout}
            activeOpacity={0.8}
          >
            <Text style={styles.nextButtonText}>Next Exercise</Text>
            <Ionicons name="arrow-forward" size={22} color="white" />
          </TouchableOpacity>
        </View>
      )}

      {/* Quit modal */}
      <Modal
        visible={quitModalVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setQuitModalVisible(false)}
      >
        <View style={styles.quitOverlay}>
          <View style={styles.quitCard}>
            <View style={styles.quitMascotWrap}>
              <ExpoImage
                source={EXPRESSION_IMAGES[quitMood.jack]}
                style={styles.quitMascot}
                contentFit="contain"
              />
            </View>
            <Text style={styles.quitTitle}>{quitMood.title}</Text>
            <Text style={styles.quitQuestion}>{quitMood.message}</Text>

            {/* How far they've got, at a glance. */}
            {totalCount > 0 ? (
              <View style={styles.quitProgress}>
                <View style={styles.quitTrack}>
                  <View
                    style={[
                      styles.quitFill,
                      { width: `${Math.max(4, (completedCount / totalCount) * 100)}%` },
                    ]}
                  />
                </View>
                <Text style={styles.quitProgressText}>
                  {completedCount}/{totalCount}
                </Text>
              </View>
            ) : null}

            <View style={styles.quitActions}>
              {/* Staying is the big, obvious choice. */}
              <TouchableOpacity
                activeOpacity={0.85}
                style={[styles.quitButton, styles.quitNoButton]}
                onPress={() => {
                  tapHaptic();
                  setQuitModalVisible(false);
                }}
              >
                <Text style={styles.quitNoText}>Keep going 💪</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.7}
                style={styles.quitLeaveLink}
                onPress={() => {
                  trackEvent("Workout Quit", {
                    bodyPart: workouts?.bodyPart || "",
                    level: workouts?.level || "",
                    workout_type: workoutType(workouts),
                    completed: completedCount,
                    total: totalCount,
                    atExercise: Math.min(index + 1, totalCount),
                    from_widget: widgetRun,
                  });
                  setQuitModalVisible(false);
                  router.back();
                }}
              >
                <Text style={styles.quitYesText}>Quit anyway</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.lightColor,
  },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",

    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 15,
    backgroundColor: colors.lightColor,
  },

  backButton: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: "rgba(255, 107, 53, 0.1)",
  },

  savingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 80,
    gap: 14,
  },
  savingText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(14),
    color: colors.secondary,
    textAlign: "center",
    paddingHorizontal: 20,
  },

  // Shrinks (title ellipsizes) so long names like "Posture Correction" never
  // run under the Skip button.
  headerCount: { flex: 1, marginStart: 10, justifyContent: "center" },
  headerCountText: {
    fontFamily: "OpenSans_500Medium",
    fontSize: scaling().moderateScale(14),
    color: colors.textLight,
  },
  headerCountNum: { fontFamily: "OpenSans_700Bold", color: colors.text },
  leagueRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  leagueEmoji: { fontSize: scaling().moderateScale(15) },
  leagueText: {
    flexShrink: 1,
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(13),
    color: colors.textLight,
  },
  leaguePill: { backgroundColor: "#10B981", borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  leaguePillText: { fontFamily: "OpenSans_800ExtraBold", fontSize: scaling().moderateScale(10.5), color: "#FFFFFF" },
  leagueTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.track,
    marginTop: 4,
    overflow: "hidden",
    maxWidth: scaling().moderateScale(150),
  },
  leagueFill: { height: "100%", borderRadius: 2, backgroundColor: colors.primary },
  leagueHint: { fontFamily: "OpenSans_500Medium", fontSize: scaling().moderateScale(10.5), color: colors.textMuted, marginTop: 2 },
  headerCenter: {
    flexShrink: 1,
    alignItems: "flex-start",
    marginStart: 10,
    marginEnd: 10,
  },

  headerTitle: {
    fontFamily: "OpenSans_700Bold",
    fontSize: scaling().moderateScale(18),
    color: colors.secondary,
  },

  headerSubtitle: {
    fontFamily: "OpenSans_400Regular",
    fontSize: scaling().moderateScale(12),

    color: "#718096",
    marginTop: 2,
  },

  // Session progress
  sessionProgress: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  sessionProgressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  sessionProgressText: {
    fontFamily: "OpenSans_700Bold",
    fontSize: scaling().moderateScale(12),
    color: colors.secondary,
  },
  sessionProgressPct: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: scaling().moderateScale(12),
    color: colors.primary,
  },
  sessionProgressTrack: {
    height: scaling().moderateScale(7),
    backgroundColor: colors.track,
    borderRadius: 999,
    overflow: "hidden",
  },
  sessionProgressFill: {
    height: "100%",
    backgroundColor: colors.primary,
    borderRadius: 999,
  },

  // ScrollView
  scrollView: {
    flex: 1,
  },

  scrollContent: {
    flexGrow: 1,
  },

  // Progress
  progressContainer: {
    paddingHorizontal: 20,
    marginTop: 10,
  },

  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },

  progressText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(14),
    color: colors.secondary,
  },

  progressDots: {
    flexDirection: "row",
  },

  progressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.track,
    marginHorizontal: 3,
  },

  skipButton: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255, 107, 53, 0.35)",
    backgroundColor: "rgba(255, 107, 53, 0.08)",
  },

  skipText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(13),
    color: colors.primary,
  },

  progressDotActive: {
    backgroundColor: colors.primary,
    width: scaling().moderateScale(14),
  },

  progressDotCompleted: {
    backgroundColor: "#48BB78",
  },

  progressBar: {
    height: scaling().moderateScale(4),
    backgroundColor: colors.track,
    borderRadius: scaling().moderateScale(2),
    overflow: "hidden",
  },

  progressFill: {
    height: "100%",
    backgroundColor: colors.primary,
    borderRadius: scaling().moderateScale(2),
  },

  // Image Card
  imageCard: {
    height: 200,
    marginHorizontal: 20,
    marginTop: 20,
    borderRadius: 20,
    overflow: "hidden",
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
  },

  exerciseImage: {
    width: "100%",
    height: "100%",
  },

  imageGradient: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: scaling().moderateScale(120),
    padding: 16,
    justifyContent: "flex-end",
  },

  imageBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },

  imageBadgeText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(12),
    color: "#FFFFFF",
  },

  // Exercise Info
  exerciseInfo: {
    paddingHorizontal: 20,
    paddingTop: 15,
    paddingBottom: 30,
  },

  exerciseName: {
    fontFamily: "OpenSans_700Bold",
    fontSize: scaling().moderateScale(18),
    color: colors.text,
    marginBottom: 10,
  },

  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 20,
  },

  statItem: {
    alignItems: "center",
    backgroundColor: "rgba(255, 107, 53, 0.08)",
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 12,
    marginEnd: 10,
  },

  statText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(12),
    color: colors.secondary,
    marginTop: 5,
  },

  exerciseDescription: {
    fontFamily: "OpenSans_400Regular",
    fontSize: scaling().moderateScale(12),

    color: "#4A5568",
    marginBottom: 15,
  },

  // Muscle Focus
  muscleFocus: {
    marginBottom: 15,
  },

  sectionTitle: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(20),
    color: colors.text,
    marginBottom: 12,
  },

  muscleTags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  muscleTag: {
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },

  muscleTagText: {
    fontFamily: "OpenSans_500Medium",
    fontSize: scaling().moderateScale(10),
    color: colors.secondary,
  },

  // Steps
  stepsToggle: {
    marginBottom: 20,
    marginTop: 15,
  },

  stepsToggleHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },

  stepsToggleText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(16),
    color: colors.primary,
  },

  stepsContainer: {
    marginBottom: 25,
  },

  stepItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 16,
  },

  stepNumber: {
    width: scaling().moderateScale(14),
    height: scaling().moderateScale(30),
    borderRadius: scaling().moderateScale(15),
    backgroundColor: colors.primary,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
    marginTop: 2,
  },

  stepNumberText: {
    fontFamily: "OpenSans_700Bold",
    fontSize: scaling().moderateScale(14),
    color: "#FFFFFF",
  },

  stepText: {
    flex: 1,
    fontFamily: "OpenSans_400Regular",
    fontSize: scaling().moderateScale(16),
    color: "#4A5568",
    lineHeight: scaling().moderateScale(24),
  },

  videoButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 107, 53, 0.1)",
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 10,
    gap: 8,
  },

  videoButtonText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(16),
    color: colors.primary,
  },

  // Timer
  timerSection: {
    alignItems: "center",
    backgroundColor: colors.card,
    padding: 25,
    borderRadius: 20,
    marginTop: 10,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },

  timerTitle: {
    fontFamily: "OpenSans_400Regular",
    fontSize: 14,
    color: "#718096",
    marginBottom: 5,
  },

  timer: {
    fontFamily: "OpenSans_700Bold",
    fontSize: scaling().moderateScale(48),
    color: colors.primary,
    marginBottom: 20,
  },

  timeButtons: {
    flexDirection: "row",
    gap: 12,
  },

  timeButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.screen,
  },

  timeButtonText: {
    fontFamily: "OpenSans_500Medium",
    fontSize: scaling().moderateScale(14),
    color: colors.secondary,
  },

  // Footer Navigation
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: colors.lightColor,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },

  navButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 16,
    minWidth: 140,
    justifyContent: "center",
    gap: 8,
  },

  prevButton: {
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },

  nextButtonContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: 20,
    paddingBottom: 40,
    backgroundColor: colors.card,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
  },

  nextBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: 20,
    paddingVertical: 20,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
    shadowColor: "#4F46E5",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 8,
  },

  nextButton: {
    backgroundColor: colors.primary,
  },

  disabledButton: {
    opacity: 0.5,
  },

  navButtonText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(16),
    paddingVertical: 10,
    color: colors.secondary,
  },

  nextButtonText: {
    fontFamily: "OpenSans_600SemiBold",
    fontSize: scaling().moderateScale(16),
    color: "#FFFFFF",
  },

  disabledButtonText: {
    color: "#CBD5E1",
  },

  quitOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: scaling().moderateScale(20),
  },

  quitCard: {
    width: "100%",
    backgroundColor: colors.card,
    borderRadius: scaling().moderateScale(24),
    paddingHorizontal: scaling().moderateScale(20),
    paddingVertical: scaling().moderateScale(24),
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 8,
  },

  quitMascotWrap: {
    width: scaling().moderateScale(104),
    height: scaling().moderateScale(104),
    borderRadius: scaling().moderateScale(52),
    backgroundColor: "#FFF3EC",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: scaling().moderateScale(12),
  },

  quitMascot: {
    width: scaling().moderateScale(92),
    height: scaling().moderateScale(92),
  },

  quitProgress: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: scaling().moderateScale(10),
    marginTop: scaling().moderateScale(16),
  },

  quitTrack: {
    flex: 1,
    height: scaling().moderateScale(8),
    borderRadius: 999,
    backgroundColor: colors.track,
    overflow: "hidden",
  },

  quitFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: colors.primary,
  },

  quitProgressText: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: scaling().moderateScale(12.5),
    color: colors.text,
  },

  quitLeaveLink: {
    alignItems: "center",
    paddingVertical: scaling().moderateScale(10),
  },

  quitTitle: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: scaling().moderateScale(20),
    color: colors.text,
    textAlign: "center",
  },

  quitQuestion: {
    fontFamily: "OpenSans_500Medium",
    fontSize: scaling().moderateScale(13),
    color: colors.textLight || "#64748B",
    textAlign: "center",
    marginTop: scaling().moderateScale(8),
    lineHeight: scaling().moderateScale(19),
  },

  quitActions: {
    width: "100%",
    marginTop: scaling().moderateScale(22),
    gap: scaling().moderateScale(10),
  },

  quitButton: {
    width: "100%",
    height: scaling().moderateScale(48),
    borderRadius: scaling().moderateScale(16),
    alignItems: "center",
    justifyContent: "center",
  },

  quitNoButton: {
    backgroundColor: colors.primary,
  },

  quitYesText: {
    fontFamily: "OpenSans_700Bold",
    fontSize: scaling().moderateScale(13.5),
    color: colors.textMuted,
  },

  quitNoText: {
    fontFamily: "OpenSans_800ExtraBold",
    fontSize: scaling().moderateScale(14),
    color: "#FFFFFF",
  },
});

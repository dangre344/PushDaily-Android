import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Toast } from "toastify-react-native";

import CustomWorkoutIcon from "../../components/discover/CustomWorkoutIcon";
import ExercisePicker from "../../components/discover/ExercisePicker";
import { colors } from "../../constants/colors";
import {
  CUSTOM_ICONS,
  CUSTOM_LEVEL,
  deleteCustomWorkout,
  estimateMinutes,
  exerciseInfo,
  getCustomWorkout,
  isNameTaken,
  MAX_EXERCISES,
  NAME_MAX,
  REPS_MAX,
  REPS_MIN,
  saveCustomWorkout,
  TIME_MAX,
  TIME_MIN,
} from "../../constants/customWorkouts";
import { selectionHaptic, successHaptic, tapHaptic, warningHaptic } from "../../constants/haptics";
import { trackEvent } from "../../constants/mixpanel";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);
let uidSeq = 0;
const uid = () => `i${Date.now().toString(36)}${(uidSeq++).toString(36)}`;

// Builder item = saved item + display info + a stable key for the list.
const fromSaved = (it) => {
  const info = exerciseInfo(it.ref);
  return info ? { ...it, uid: uid(), name: info.name, photo: info.photo } : null;
};
const fromCatalogue = (e) => ({
  uid: uid(),
  ref: e.ref,
  timed: e.timed,
  reps: e.timed ? undefined : Math.min(REPS_MAX, Math.max(REPS_MIN, e.reps)),
  seconds: e.timed ? Math.min(TIME_MAX, Math.max(TIME_MIN, e.seconds)) : undefined,
  name: e.name,
  photo: e.photo,
});

function Stepper({ item, onChange }) {
  const timed = item.timed;
  const value = timed ? item.seconds : item.reps;
  const step = timed ? 5 : 1;
  const lo = timed ? TIME_MIN : REPS_MIN;
  const hi = timed ? TIME_MAX : REPS_MAX;
  const set = (v) => {
    const n = Math.min(hi, Math.max(lo, v));
    if (n === value) return;
    selectionHaptic();
    onChange(timed ? { seconds: n } : { reps: n });
  };
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => set(value - step)} hitSlop={6} disabled={value <= lo} style={styles.stepBtn} accessibilityLabel="Decrease">
        <Ionicons name="remove" size={ms(16)} color={value <= lo ? colors.track : colors.primary} />
      </Pressable>
      <Text style={styles.stepValue}>
        {value}
        <Text style={styles.stepUnit}>{timed ? " s" : " reps"}</Text>
      </Text>
      <Pressable onPress={() => set(value + step)} hitSlop={6} disabled={value >= hi} style={styles.stepBtn} accessibilityLabel="Increase">
        <Ionicons name="add" size={ms(16)} color={value >= hi ? colors.track : colors.primary} />
      </Pressable>
    </View>
  );
}

export default function CreateWorkoutScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { id } = useLocalSearchParams();
  const editingId = id != null && id !== "" ? Number(id) : null;
  const original = useMemo(() => (editingId != null ? getCustomWorkout(editingId) : null), [editingId]);
  const missing = editingId != null && !original;

  const [name, setName] = useState(original?.name || "");
  const [icon, setIcon] = useState(original?.icon || "logo");
  const [items, setItems] = useState(() => (original?.items || []).map(fromSaved).filter(Boolean));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState(""); // highlights the name box
  const leaving = useRef(false);
  const nameRef = useRef(null);

  // Exercises that vanished after an app update were dropped on load.
  const dropped = (original?.items?.length || 0) - items.length;
  const snapshot = useRef(JSON.stringify({ name: original?.name || "", icon: original?.icon || "logo", items: (original?.items || []).length })).current;
  const dirty =
    JSON.stringify({ name: name.trim(), icon, items: items.length }) !== snapshot ||
    items.some((it, i) => {
      const o = original?.items?.[i];
      return !o || o.ref.name !== it.ref.name || o.reps !== it.reps || o.seconds !== it.seconds;
    });

  useEffect(() => {
    trackEvent(editingId != null ? "Custom Workout Edit Opened" : "Custom Workout Builder Opened");
  }, [editingId]);

  // Ask before throwing away unsaved changes (back button, swipe, gesture).
  useEffect(() => {
    const sub = navigation.addListener("beforeRemove", (e) => {
      if (leaving.current || !dirty) return;
      e.preventDefault();
      Alert.alert("Discard changes?", "Your workout hasn't been saved.", [
        { text: "Keep editing", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => {
            leaving.current = true;
            navigation.dispatch(e.data.action);
          },
        },
      ]);
    });
    return sub;
  }, [navigation, dirty]);

  const cleanName = name.replace(/\s+/g, " ").trim();
  const nameTaken = cleanName ? isNameTaken(cleanName, editingId ?? undefined) : false;

  // Problems are said in a toast (and the name box turns red and gets focus),
  // so Save and Add are never silently disabled.
  const needName = (msg) => {
    warningHaptic();
    setError(msg);
    Toast.error(msg, "top");
    nameRef.current?.focus();
  };
  const openPicker = () => {
    if (!cleanName) return needName("Name your workout first");
    if (nameTaken) return needName("You already have a workout with this name");
    tapHaptic();
    setPickerOpen(true);
  };
  const remaining = MAX_EXERCISES - items.length;
  const existingNames = useMemo(() => new Set(items.map((i) => i.name)), [items]);

  const update = (key, patch) => setItems((prev) => prev.map((it) => (it.uid === key ? { ...it, ...patch } : it)));
  const remove = (key) => {
    selectionHaptic();
    setItems((prev) => prev.filter((it) => it.uid !== key));
  };
  const move = (index, dir) => {
    const j = index + dir;
    if (j < 0 || j >= items.length) return;
    selectionHaptic();
    setItems((prev) => {
      const next = [...prev];
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });
  };

  const addPicked = (entries) => {
    const room = MAX_EXERCISES - items.length;
    const add = entries.slice(0, Math.max(0, room)).map(fromCatalogue);
    setItems((prev) => [...prev, ...add]);
    setPickerOpen(false);
    setError("");
    trackEvent("Custom Workout Exercises Added", { added: add.length, total: items.length + add.length });
  };

  const save = () => {
    if (!cleanName) return needName("Give your workout a name");
    if (nameTaken) return needName("You already have a workout with this name");
    if (!items.length) {
      warningHaptic();
      Toast.error("Add at least one exercise", "top");
      return;
    }
    const res = saveCustomWorkout({
      workoutId: editingId ?? undefined,
      name: cleanName,
      icon,
      items: items.map(({ ref, timed, reps, seconds }) => ({ ref, timed, reps, seconds })),
    });
    if (!res.ok) {
      warningHaptic();
      Toast.error(res.error, "top");
      return;
    }
    successHaptic();
    trackEvent(editingId != null ? "Custom Workout Updated" : "Custom Workout Created", {
      exercises: items.length,
      minutes: estimateMinutes(items),
      icon,
    });
    leaving.current = true;
    if (editingId != null) {
      router.back();
    } else {
      // Straight to the new workout, ready to start.
      router.replace({
        pathname: "/workouts/workoutlisting",
        params: { selectedBodyPart: JSON.stringify({ id: res.workout.workoutId, name: res.workout.name, level: CUSTOM_LEVEL }) },
      });
    }
  };

  const confirmDelete = () => {
    Alert.alert("Delete workout?", `"${original?.name}" will be removed. This can't be undone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteCustomWorkout(editingId);
          trackEvent("Custom Workout Deleted", { from: "builder" });
          leaving.current = true;
          router.back();
        },
      },
    ]);
  };

  if (missing) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <Text style={styles.emptyTitle}>Workout not found</Text>
        <Text style={styles.emptySub}>It may have been deleted.</Text>
        <Pressable style={[styles.saveBtn, { marginTop: 16, alignSelf: "center" }]} onPress={() => router.back()}>
          <Text style={styles.saveText}>Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconBtn} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={ms(22)} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>{editingId != null ? "Edit workout" : "New workout"}</Text>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* One card: icon preview + name, then the icon choices */}
          <View style={styles.identityCard}>
            <View style={styles.nameRow}>
              <CustomWorkoutIcon icon={icon} size={ms(56)} />
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Workout name</Text>
                <View style={[styles.inputBox, (nameTaken || (error && !cleanName)) && styles.inputError]}>
                  <TextInput
                    ref={nameRef}
                    value={name}
                    onChangeText={(t) => {
                      setName(t.replace(/\n/g, "").slice(0, NAME_MAX));
                      setError("");
                    }}
                    placeholder="e.g. Morning burn"
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                    maxLength={NAME_MAX}
                    returnKeyType="done"
                    autoCapitalize="sentences"
                  />
                  <Text style={styles.counter}>
                    {name.length}/{NAME_MAX}
                  </Text>
                </View>
              </View>
            </View>
            <Text style={[styles.label, { marginTop: 14 }]}>Icon</Text>
            <View style={styles.iconRow}>
              {CUSTOM_ICONS.map((ic) => {
                const active = ic.id === icon;
                return (
                  <Pressable
                    key={ic.id}
                    onPress={() => {
                      selectionHaptic();
                      setIcon(ic.id);
                    }}
                    style={[styles.iconChoice, active && { borderColor: ic.color }]}
                    accessibilityLabel={ic.id === "logo" ? "App logo icon" : `${ic.id} icon`}
                    accessibilityState={{ selected: active }}
                  >
                    <CustomWorkoutIcon icon={ic.id} size={ms(30)} />
                  </Pressable>
                );
              })}
            </View>
          </View>
          {nameTaken ? <Text style={styles.errorText}>You already have a workout with this name.</Text> : null}

          {/* Exercises */}
          <View style={styles.listHead}>
            <Text style={styles.label}>Exercises</Text>
            {items.length ? (
              <Text style={styles.summary}>
                {items.length}/{MAX_EXERCISES} · ~{estimateMinutes(items)} min
              </Text>
            ) : null}
          </View>
          {dropped > 0 ? (
            <Text style={styles.notice}>
              {`${dropped} exercise${dropped > 1 ? "s were" : " was"} removed because ${dropped > 1 ? "they're" : "it's"} no longer in the app.`}
            </Text>
          ) : null}

          {items.length === 0 ? (
            <Pressable style={styles.emptyCard} onPress={openPicker}>
              <View style={styles.emptyIcon}>
                <Ionicons name="barbell-outline" size={ms(26)} color={colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>No exercises yet</Text>
              <Text style={styles.emptySub}>Tap to pick moves from any workout in the app</Text>
            </Pressable>
          ) : (
            items.map((it, i) => (
              <View key={it.uid} style={styles.item}>
                <View style={styles.order}>
                  <Pressable onPress={() => move(i, -1)} disabled={i === 0} hitSlop={6} accessibilityLabel="Move up">
                    <Ionicons name="chevron-up" size={ms(18)} color={i === 0 ? colors.track : colors.textMuted} />
                  </Pressable>
                  <Text style={styles.orderNum}>{i + 1}</Text>
                  <Pressable onPress={() => move(i, 1)} disabled={i === items.length - 1} hitSlop={6} accessibilityLabel="Move down">
                    <Ionicons name="chevron-down" size={ms(18)} color={i === items.length - 1 ? colors.track : colors.textMuted} />
                  </Pressable>
                </View>
                <View style={styles.itemThumb}>
                  {it.photo ? <Image source={it.photo} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {it.name}
                  </Text>
                  <Stepper item={it} onChange={(patch) => update(it.uid, patch)} />
                </View>
                <Pressable onPress={() => remove(it.uid)} hitSlop={8} style={styles.removeBtn} accessibilityLabel={`Remove ${it.name}`}>
                  <Ionicons name="close" size={ms(16)} color={colors.textMuted} />
                </Pressable>
              </View>
            ))
          )}

          {items.length ? (
            <Pressable
              style={({ pressed }) => [styles.addBtn, remaining <= 0 && styles.addBtnOff, pressed && { opacity: 0.8 }]}
              disabled={remaining <= 0}
              onPress={openPicker}
            >
              <Ionicons name="add-circle-outline" size={ms(19)} color={remaining <= 0 ? colors.textMuted : colors.primary} />
              <Text style={[styles.addBtnText, remaining <= 0 && { color: colors.textMuted }]}>
                {remaining <= 0 ? "Workout is full" : "Add more exercises"}
              </Text>
            </Pressable>
          ) : null}

          {editingId != null ? (
            <Pressable onPress={confirmDelete} style={styles.deleteBtn}>
              <Ionicons name="trash-outline" size={ms(16)} color={colors.error} />
              <Text style={styles.deleteText}>Delete workout</Text>
            </Pressable>
          ) : null}
        </ScrollView>

        {/* Save: the one solid button, always at the bottom */}
        <View style={styles.bottomBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.barTitle} numberOfLines={1}>
              {items.length ? `${items.length} ${items.length === 1 ? "move" : "moves"}` : "No moves yet"}
            </Text>
            <Text style={styles.barSub}>{items.length ? `~${estimateMinutes(items)} min` : "Add exercises to save"}</Text>
          </View>
          <Pressable
            onPress={save}
            style={({ pressed }) => [styles.saveBtn, pressed && { opacity: 0.9 }]}
            accessibilityRole="button"
          >
            <Ionicons name="checkmark" size={ms(18)} color="#FFFFFF" />
            <Text style={styles.saveText}>{editingId != null ? "Save changes" : "Save workout"}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <ExercisePicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onAdd={addPicked}
        existingNames={existingNames}
        remaining={remaining}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  center: { justifyContent: "center", alignItems: "center", textAlign: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  iconBtn: {
    width: ms(38),
    height: ms(38),
    borderRadius: ms(19),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flex: 1, fontFamily: "OpenSans_700Bold", fontSize: ms(18), color: colors.text },
  content: { paddingHorizontal: 16, paddingBottom: 24 },

  identityCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: 14,
    marginTop: 4,
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  iconChoice: { padding: 3, borderRadius: ms(12), borderWidth: 2, borderColor: "transparent" },

  label: { fontFamily: "OpenSans_700Bold", fontSize: ms(12.5), color: colors.textMuted, marginBottom: 6 },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.screen,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.hairline,
    paddingHorizontal: 12,
    height: ms(44),
  },
  inputError: { borderColor: colors.error },
  input: { flex: 1, fontFamily: "OpenSans_600SemiBold", fontSize: ms(15), color: colors.text, paddingVertical: 0 },
  counter: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textMuted },
  errorText: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.error, marginTop: 6 },
  notice: { fontFamily: "OpenSans_500Medium", fontSize: ms(12), color: "#B45309", marginBottom: 8 },

  listHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: 18 },
  summary: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(12), color: colors.textMuted },

  emptyCard: {
    alignItems: "center",
    paddingVertical: 26,
    borderRadius: 18,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.primary + "77",
    backgroundColor: colors.primarySoft,
  },
  emptyIcon: {
    width: ms(52),
    height: ms(52),
    borderRadius: ms(26),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  emptyTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(15), color: colors.text },
  emptySub: { fontFamily: "OpenSans_400Regular", fontSize: ms(12), color: colors.textMuted, marginTop: 2 },

  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    marginBottom: 8,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  order: { alignItems: "center", width: ms(22) },
  orderNum: { fontFamily: "OpenSans_700Bold", fontSize: ms(12), color: colors.textMuted },
  itemThumb: { width: ms(56), height: ms(56), borderRadius: 12, overflow: "hidden", backgroundColor: "#F5F5F5" },
  itemName: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13.5), color: colors.text },
  removeBtn: {
    width: ms(28),
    height: ms(28),
    borderRadius: ms(14),
    backgroundColor: colors.screen,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  stepper: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  stepBtn: {
    width: ms(28),
    height: ms(28),
    borderRadius: ms(14),
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: { minWidth: ms(64), textAlign: "center", fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text },
  stepUnit: { fontFamily: "OpenSans_500Medium", fontSize: ms(11), color: colors.textMuted },

  // Secondary action: light and outlined, so it never competes with Save.
  addBtn: {
    marginTop: 4,
    height: ms(46),
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.primary + "88",
    backgroundColor: colors.primarySoft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  addBtnOff: { borderColor: colors.hairline, backgroundColor: colors.card },
  addBtnText: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.primary },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  barTitle: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.text },
  barSub: { fontFamily: "OpenSans_500Medium", fontSize: ms(11.5), color: colors.textMuted, marginTop: 1 },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: ms(48),
    paddingHorizontal: 22,
    borderRadius: 14,
    backgroundColor: colors.primary,
  },
  saveText: { fontFamily: "OpenSans_800ExtraBold", fontSize: ms(15), color: "#FFFFFF" },
  deleteBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 22, paddingVertical: 10 },
  deleteText: { fontFamily: "OpenSans_700Bold", fontSize: ms(14), color: colors.error },
});

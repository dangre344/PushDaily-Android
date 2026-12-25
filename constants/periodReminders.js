import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Linking } from "react-native";

import { cancelJack, scheduleJack } from "./jackNotifications";
import { Logger } from "./Logger";
import { averageCycle, fromKey, loadPeriodData } from "./periodTracker";

// ─── Period reminders (local notifications) ──────────────────────────────────
// Nudges the user to log a period date so predictions stay accurate.
//
//   • Logged at least once → around the expected date (last start + her
//     average cycle): 2 days before, the day before, the day itself ("caring
//     days have begun"), and 3 days after if it still hasn't been logged.
//     Logging an early start re-plans everything from the real date.
//   • Nothing logged yet, or the expected date is long gone → every 15 days.
//
// Available to everyone. A woman tracks her own cycle; anyone else is tracking
// a partner's, so the wording switches to "her" (isPartnerMode). The wording is
// re-applied whenever the profile gender changes (syncPeriodReminders is
// called from the home layout on every launch and on gender edits).
//
// Every sync cancels and re-creates the reminders from FIXED dates (her last
// start, or a stored anchor), so opening the app never pushes them further
// away — a plain "repeat every 15 days" would restart on every launch.
//
// Notification text never includes dates or cycle details: it shows on the
// lock screen.

export const PERIOD_TYPE = "period";
const K_OFF = "period_reminders_off"; // "true" = user switched them off
const K_ANCHOR = "period_reminder_anchor"; // ms; start of the 15-day rhythm
const K_ASKED = "period_reminder_primer_shown";

const DAY = 86400000;
const EVERY_DAYS = 15;
const HOUR = 10; // 10:00 local — awake, not intrusive

/** Anyone whose profile isn't Female is tracking a partner's cycle. */
export const isPartnerMode = (gender) => String(gender || "").trim().toLowerCase() !== "female";

// [title, body, Jack's mood] — gentle and caring, never alarming. Each slot
// has a few versions; the cycle picks one so the words don't repeat monthly.
// Men track a partner's cycle, so the copy talks about "her".
const COPY = {
  self: {
    before2: [
      ["Your period may start in 2 days 🌸", "Stock up on pads, snacks and a heat pad now, so future you can relax.", "hi"],
      ["Heads up: period in about 2 days 🌸", "Plan lighter workouts and an early night. You've got this.", "hi"],
      ["Your cycle is nearly here 🌷", "Drink extra water and keep comfy clothes ready. Started early? Log it in the app.", "hi"],
    ],
    before: [
      ["Your period may start tomorrow 🌸", "Heat pad, warm tea, comfy clothes. Started early? Tap to log it.", "hi"],
      ["Tomorrow might be day 1 🌷", "Be kind to your body. Tap for do's & don'ts for the next few days.", "hi"],
    ],
    began: [
      ["Your caring days have begun 🌸", "Rest when you need to, stay warm and hydrated. Tap for do's & don'ts.", "hi"],
      ["Take it easy today 🤍", "Gentle stretches beat heavy workouts right now. Tap for do's & don'ts.", "hi"],
      ["Day 1 vibes 🌷", "Warm water, iron-rich food and extra sleep help. Tap to log it and see tips.", "hi"],
    ],
    late: [["Still waiting? 🤍", "A few days late is common. If it has started, log the date here.", "hi"]],
    every: [["Add your period date 🩸", "Takes 5 seconds and keeps your cycle predictions spot on.", "think"]],
  },
  partner: {
    before2: [
      ["Her period may start in 2 days 🌸", "Pick up her favourite snacks and a heat pad. Small things mean a lot.", "hi"],
      ["Her cycle is nearly here 💗", "Plan a calm evening and be extra patient this week.", "hi"],
      ["Heads up: her period in about 2 days 🌷", "Offer help with chores and keep warm drinks handy.", "hi"],
    ],
    before: [
      ["Her period may start tomorrow 💗", "A little extra care goes a long way. Tap for do's & don'ts.", "hi"],
      ["Tomorrow might be her day 1 🌷", "Keep things calm, offer a hug and a hot water bottle.", "hi"],
    ],
    began: [
      ["Her caring days have begun 💗", "Take care of her today: warm drinks, rest, a little extra love. Tap for do's & don'ts.", "hi"],
      ["Take care of her today 🤍", "Cramps and low energy are normal now. Be patient and kind. Tap for tips.", "hi"],
      ["She needs a little extra care 🌷", "Comfort food, a heat pad and no pressure. Tap for do's & don'ts.", "hi"],
    ],
    late: [["Still waiting? 🤍", "A few days late is common. If it has started, log the date here.", "hi"]],
    every: [["Add her period date 🩸", "Takes 5 seconds and keeps her cycle predictions spot on.", "think"]],
  },
};

// Same version for a whole cycle, a different one next cycle.
const pick = (list, seed) => list[Math.abs(seed) % list.length];

const at = (date, hour = HOUR) => {
  const d = new Date(date);
  d.setHours(hour, 0, 0, 0);
  return d;
};

export const cancelPeriodReminders = () => cancelJack(PERIOD_TYPE);

export const arePeriodRemindersOff = async () =>
  (await AsyncStorage.getItem(K_OFF).catch(() => null)) === "true";

export const hasNotificationPermission = async () => {
  try {
    return (await Notifications.getPermissionsAsync()).status === "granted";
  } catch {
    return false;
  }
};

/**
 * The reminder plan for a given state — pure, so it can be tested.
 * Returns [{ date, title, body, jack }] in the future, soonest first.
 */
export const planPeriodReminders = (
  data,
  { now = new Date(), anchor = now.getTime(), partner = false } = {},
) => {
  const c = partner ? COPY.partner : COPY.self;
  const out = [];
  // `care`: the tap opens the Periods screen with Do's & Don'ts showing.
  const add = (date, [title, body, jack], care = false) => {
    if (date.getTime() > now.getTime() + 60000) out.push({ date, title, body, jack, care });
  };

  if (data?.cycles?.length) {
    const expected = at(fromKey(data.cycles[0].start));
    expected.setDate(expected.getDate() + averageCycle(data));
    const seed = Math.floor(expected.getTime() / DAY / 7);

    add(new Date(expected.getTime() - 2 * DAY), pick(c.before2, seed));
    add(new Date(expected.getTime() - DAY), pick(c.before, seed), true);
    add(expected, pick(c.began, seed), true);
    add(new Date(expected.getTime() + 3 * DAY), pick(c.late, seed));
    if (out.length) return out;
    // Expected date long past and nothing new logged → fall through to the
    // regular rhythm, counted from the expected date.
    anchor = expected.getTime();
  }

  // Every 15 days from the anchor — the next three occurrences.
  const first = at(new Date(anchor));
  for (let k = 1; out.length < 3 && k < 400; k++) {
    add(new Date(first.getTime() + k * EVERY_DAYS * DAY), pick(c.every, k));
  }
  return out;
};

/**
 * Makes the scheduled reminders match the current state. Safe to call often.
 * Never asks for permission — that only happens from an explicit tap
 * (enablePeriodReminders), after the benefits have been shown.
 *
 * @return "scheduled" | "off" | "no_permission" | "error"
 */
export const syncPeriodReminders = async ({ gender } = {}) => {
  try {
    if (await arePeriodRemindersOff()) {
      await cancelPeriodReminders();
      return "off";
    }
    if (!(await hasNotificationPermission())) return "no_permission";

    let anchor = Number(await AsyncStorage.getItem(K_ANCHOR));
    if (!Number.isFinite(anchor) || anchor <= 0) {
      anchor = Date.now();
      await AsyncStorage.setItem(K_ANCHOR, String(anchor));
    }

    const plan = planPeriodReminders(await loadPeriodData(), {
      anchor,
      partner: isPartnerMode(gender),
    });

    await cancelPeriodReminders();
    for (const r of plan) {
      await scheduleJack({
        type: PERIOD_TYPE,
        channel: "period",
        title: r.title,
        body: r.body,
        jack: r.jack,
        when: { kind: "date", date: r.date },
        data: r.care ? { care: "1" } : {},
      });
    }
    Logger.log(`[PeriodReminder] scheduled ${plan.length}`, plan.map((p) => p.date.toISOString()));
    return "scheduled";
  } catch (e) {
    Logger.log("[PeriodReminder] sync failed:", String(e));
    return "error";
  }
};

/**
 * User tapped "Turn on reminders" (after seeing the benefits). Asks for the
 * notification permission if needed, then schedules.
 *
 * @return "scheduled" | "denied" | "blocked" | other sync results
 */
export const enablePeriodReminders = async ({ gender } = {}) => {
  await AsyncStorage.setItem(K_ASKED, "true").catch(() => {});
  let perm = await Notifications.getPermissionsAsync();
  if (perm.status !== "granted") {
    if (perm.canAskAgain === false) return "blocked";
    perm = await Notifications.requestPermissionsAsync();
    if (perm.status !== "granted") return perm.canAskAgain === false ? "blocked" : "denied";
  }
  await AsyncStorage.removeItem(K_OFF).catch(() => {});
  return syncPeriodReminders({ gender });
};

export const disablePeriodReminders = async () => {
  await AsyncStorage.setItem(K_OFF, "true").catch(() => {});
  await cancelPeriodReminders();
};

/** Whether reminders are actually active right now (on + permission). */
export const periodRemindersActive = async () =>
  !(await arePeriodRemindersOff()) && (await hasNotificationPermission());

/** The benefits sheet auto-opens once (after the first log); never nags. */
export const wasPeriodPrimerShown = async () =>
  (await AsyncStorage.getItem(K_ASKED).catch(() => null)) === "true";
export const markPeriodPrimerShown = () => AsyncStorage.setItem(K_ASKED, "true").catch(() => {});

export const openNotificationSettings = () => Linking.openSettings().catch(() => {});

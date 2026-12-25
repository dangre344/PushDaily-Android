import * as Notifications from "expo-notifications";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";

import { Logger } from "./Logger";
import { scheduleWorkoutReminders } from "./workoutReminders";

// ─── Notification permission ────────────────────────────────────────────────
// One source of truth for "are notifications on?", shared by the Profile
// banner and the Settings switch. Re-checked whenever the app comes back to
// the foreground, so a change made in the phone's settings shows straight away.

const read = async () => {
  try {
    const p = await Notifications.getPermissionsAsync();
    return { granted: p.status === "granted", canAskAgain: p.canAskAgain !== false };
  } catch {
    return { granted: false, canAskAgain: false };
  }
};

/**
 * Turns notifications on. Shows the system prompt while Android still allows
 * it; after a permanent "Don't allow" only the phone's settings can, so it
 * opens them. On a fresh grant the workout reminders are (re)built — users
 * who skipped the prompt at signup never had them delivered.
 * Resolves "granted" | "settings" | "denied".
 */
export async function enableNotifications(user) {
  const now = await read();
  if (now.granted) return "granted";
  if (!now.canAskAgain) {
    Linking.openSettings().catch(() => {});
    return "settings";
  }
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return "denied";
    scheduleWorkoutReminders(user).catch((e) => Logger.log("[Notif] reminders after grant failed:", String(e)));
    return "granted";
  } catch {
    return "denied";
  }
}

/** Live permission state: { known, granted, refresh }. */
export function useNotificationPermission() {
  const [state, setState] = useState(null); // null until the first read
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    const s = await read();
    if (alive.current) setState(s);
    return s;
  }, []);

  useEffect(() => {
    alive.current = true;
    refresh();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") refresh();
    });
    return () => {
      alive.current = false;
      sub.remove();
    };
  }, [refresh]);

  return { known: state != null, granted: !!state?.granted, refresh };
}

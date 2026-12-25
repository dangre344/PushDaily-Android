import { Mixpanel } from "mixpanel-react-native";
import { mirrorEvent, mirrorScreen, setAnalyticsUser } from "./analytics";
import { Logger } from "./Logger";
import { isScreenTrackingEnabled } from "./remoteConfig";

const MIXPANEL_TOKEN = "3342707f6d2ec658953866e71502b736";

const trackAutomaticEvents = false;
const useNative = false; // Important for Expo JavaScript Mode

export const mixpanel = new Mixpanel(
  MIXPANEL_TOKEN,
  trackAutomaticEvents,
  useNative,
);

let isMixpanelReady = false;

// Debug builds (Metro / dev client) never send anything to Mixpanel, so test
// taps don't pollute the real numbers. Events are only logged to the console.
export const MIXPANEL_ENABLED = !__DEV__;

export const initMixpanel = async () => {
  if (!MIXPANEL_ENABLED || isMixpanelReady) return;

  try {
    await mixpanel.init();
    isMixpanelReady = true;
  } catch (error) {
    Logger.log("Mixpanel init error:", String(error));
  }
};

// Ensures init() has run before any call that touches the SDK. Resolves
// false in debug builds: callers then return without touching the SDK.
const ensureReady = async () => {
  if (!MIXPANEL_ENABLED) return false;
  if (!isMixpanelReady) await initMixpanel();
  return true;
};

// On every event, so any funnel can be split by free / trial / paying users.
// Lazy: constants/pro.js also reports to this file.
const proProps = () => {
  try {
    const s = require("./pro").getProStatus();
    return { is_pro: !!s?.active, pro_trial: !!(s?.active && s.trial), pro_plan: s?.active ? s.product || "unknown" : "free" };
  } catch {
    return {};
  }
};

// ─── Core event tracking ─────────────────────────────────────────────────────
export const trackEvent = async (eventName, properties = {}) => {
  const pro = proProps(); // as it was when the event happened
  mirrorEvent(eventName, { ...pro, ...properties }); // Firebase Analytics
  try {
    if (!(await ensureReady())) {
      Logger.log("[Mixpanel · debug, not sent]", eventName, properties);
      return;
    }

    mixpanel.track(eventName, {
      ...pro,
      ...properties,
      app_source: "PushDaily",
      tracked_at: new Date().toISOString(),
    });

    mixpanel.flush();
  } catch (error) {
    Logger.log(`Mixpanel track error: ${eventName}`, String(error));
  }
};

// ─── Screen / journey tracking (gated by Firebase Remote Config) ─────────────
/**
 * Sends a "Screen Viewed" event for Pro members, and for everyone else when the `enable_screen_tracking`
 * Remote Config flag is true. This lets us follow the full user journey for
 * smaller traffic and instantly switch it off (from the Firebase console) when
 * traffic spikes would flood Mixpanel with events.
 */
let lastScreen = null;
export const trackScreen = async (screenName, properties = {}) => {
  if (!screenName) return;
  const previous = lastScreen;
  lastScreen = screenName;
  mirrorScreen(screenName, previous); // Firebase is free: always sent
  // Flag off → no event, no cost. Pro members are few and always followed.
  if (!isScreenTrackingEnabled() && !proProps().is_pro) return;

  await trackEvent("Screen Viewed", {
    screen: screenName,
    previous_screen: previous,
    ...properties,
  });
};

// ─── User identity / profile ─────────────────────────────────────────────────
/**
 * Creates (or updates) the Mixpanel user. In Mixpanel a "user" is a People
 * profile, created by identify() + people.set(). Call this once at signup so
 * the person shows up under Users, with all subsequent events attributed to
 * their distinct id.
 */
export const registerUser = async (userId, profile = {}) => {
  setAnalyticsUser(userId); // Firebase gets the random ID only, no profile
  try {
    if (!(await ensureReady())) return;

    const id = String(userId);
    mixpanel.identify(id);

    const people = mixpanel.getPeople();

    // Map common fields to Mixpanel's reserved profile properties so they show
    // nicely in the dashboard, then spread the rest as custom properties.
    people.set({
      $name: profile.name ?? "",
      $email: profile.email ?? "",
      $created: profile.$created ?? new Date().toISOString(),
      distinct_id: id,
      gender: profile.gender ?? "",
      age: profile.age ?? null,
      experience: profile.experience ?? "",
      goal: profile.goal ?? "",
      days: profile.days ?? [],
      time: profile.time ?? "",
      height: profile.height ?? null,
      weight: profile.weight ?? null,
    });

    mixpanel.flush();
    Logger.log("[Mixpanel] User registered:", id);
  } catch (error) {
    Logger.log("Mixpanel registerUser error:", String(error));
  }
};

/**
 * Identifies an existing user (without rewriting the full profile). Useful on
 * app launch when we already know who the user is.
 */
export const identifyUser = async (userId, properties = {}) => {
  setAnalyticsUser(userId);
  try {
    if (!(await ensureReady())) return;

    mixpanel.identify(String(userId));
    if (Object.keys(properties).length > 0) {
      mixpanel.getPeople().set(properties);
    }
  } catch (error) {
    Logger.log("Mixpanel identify error:", String(error));
  }
};

// Sets / updates arbitrary properties on the current user's People profile.
export const setUserProperties = async (properties = {}) => {
  try {
    if (!(await ensureReady())) return;
    mixpanel.getPeople().set(properties);
    mixpanel.flush();
  } catch (error) {
    Logger.log("Mixpanel setUserProperties error:", String(error));
  }
};

/**
 * Sets profile properties only if they are not already set — first-touch
 * attribution must survive later profile edits, so it never overwrites.
 */
export const setUserPropertiesOnce = async (properties = {}) => {
  try {
    if (!(await ensureReady())) return;
    mixpanel.getPeople().setOnce(properties);
    mixpanel.flush();
  } catch (error) {
    Logger.log("Mixpanel setUserPropertiesOnce error:", String(error));
  }
};

/**
 * Attaches properties to EVERY event this device sends from now on, without
 * overwriting values already registered. Used for install attribution, so a
 * workout logged months later still carries utm_source.
 */
export const registerSuperPropertiesOnce = async (properties = {}) => {
  try {
    if (!(await ensureReady())) return;
    mixpanel.registerSuperPropertiesOnce(properties);
  } catch (error) {
    Logger.log("Mixpanel registerSuperPropertiesOnce error:", String(error));
  }
};

// Increments a numeric People property (e.g. total workouts, total calories).
export const incrementUserProperty = async (property, value = 1) => {
  try {
    if (!(await ensureReady())) return;
    mixpanel.getPeople().increment(property, value);
    mixpanel.flush();
  } catch (error) {
    Logger.log("Mixpanel increment error:", String(error));
  }
};

export const resetMixpanel = async () => {
  setAnalyticsUser(null);
  try {
    if (!(await ensureReady())) return;
    mixpanel.reset();
  } catch (error) {
    Logger.log("Mixpanel reset error:", String(error));
  }
};

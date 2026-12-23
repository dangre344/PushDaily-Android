// ─── Did this workout come from the home-screen widget? ─────────────────────
// Funnel in Mixpanel:
//   Deep Link Opened (source = widget)
//   → Workout Started / Beginner Plan Day Started (from_widget = true)
//   → Exercise Completed (from_widget = true) + Widget Workout Completed
//
// A workout counts as "from the widget" when it is opened within
// WINDOW_MS of a widget tap. The first workout finished after the tap uses it
// up, so a second workout in the same session isn't counted again. Memory
// only: a widget tap always opens the app, so it is never needed across runs.

const WINDOW_MS = 30 * 60000;
let tappedAt = 0;

/** Called when the widget opens the app (cold or warm start). */
export const markWidgetOpen = () => {
  tappedAt = Date.now();
};

/** True when the user tapped the widget in the last 30 minutes. */
export const fromWidget = () => tappedAt > 0 && Date.now() - tappedAt < WINDOW_MS;

/** Minutes since the widget tap (for the completed event), or null. */
export const minutesSinceWidget = () => (tappedAt ? Math.round((Date.now() - tappedAt) / 6000) / 10 : null);

/** A workout opened from the widget was finished: the tap is used up. */
export const spendWidgetOpen = () => {
  tappedAt = 0;
};

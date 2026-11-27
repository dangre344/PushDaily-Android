// Lets code outside the bottom-tab navigator (e.g. the notification handler in
// app/_layout.tsx) switch tabs. The custom tab bar registers its navigation
// object here on render — kept in its own module to avoid import cycles.
let tabNav = null;

export const registerTabNavigation = (nav) => {
  tabNav = nav;
};

// Old tab names still used by notifications, widgets and older deep links:
// the quiz opens from the Event tab (its own screen), Attendance is now Report.
const ALIASES = {
  Quiz: (p) => ["Event", { ...p, segment: "quiz", at: Date.now() }],
  Event: (p) => ["Event", { segment: "pushup", ...p, at: Date.now() }],
  Attendance: (p) => ["Report", p],
};

export const switchToTab = (name, params) => {
  try {
    const [target, args] = ALIASES[name] ? ALIASES[name](params) : [name, params];
    tabNav?.navigate(target, args);
    return true;
  } catch {
    return false;
  }
};

/**
 * Opens the Attendance tab on a given local date ("YYYY-MM-DD"). `at` makes
 * every tap a new param value, so tapping the same day twice still re-selects
 * it after the user has moved the calendar elsewhere.
 */
export const openAttendanceOn = (dateKey) =>
  switchToTab("Report", { date: dateKey, at: Date.now() });

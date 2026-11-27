// "standard" | "pro" | "custom" — sent with workout events so Mixpanel can
// compare built-in workouts, ready-made sessions and users' own workouts.
export const workoutType = (plan) =>
  plan?.custom ? "custom" : plan?.pro ? "pro" : plan?.free ? "free_session" : "standard";

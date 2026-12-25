// ─── Pro launch offer: when the start-up dialog may appear ──────────────────
// Shown on app open to users without Pro, never pushy:
//   • at most MAX_SHOWS times ever, at least GAP_DAYS apart
//   • stops for good after DISMISS_LIMIT "Not now"/✕, or after a purchase
//   • never in the same launch as the water/period prompt
// The offer itself always stays on the Profile Pro card, so nobody misses it.
// Pure rules are exported for tests.

export const GAP_DAYS = 7;
export const MAX_SHOWS = 3;
export const DISMISS_LIMIT = 2;
const KEY = "pro_offer_v1";
const DAY = 86400000;

const storage = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};

const read = () => {
  try {
    const s = JSON.parse(storage()?.getItemSync(KEY) || "{}");
    return s && typeof s === "object" ? s : {};
  } catch {
    return {};
  }
};
const write = (s) => {
  try {
    storage()?.setItemSync(KEY, JSON.stringify(s));
  } catch {}
};

/**
 * Pure: may the dialog show now, given its saved state? `key` names the live
 * offer (e.g. the coupon "NEWYEAR2027"): a NEW offer may be announced once
 * even to someone who reached the limits for older ones (still never twice
 * in a day, never after a purchase).
 */
export function offerDueFor(state, now = Date.now(), key = null) {
  const s = state || {};
  if (key && !s.bought && !(s.seen || []).includes(key)) {
    return !s.last || now - s.last >= DAY;
  }
  if ((s.count || 0) >= MAX_SHOWS) return false;
  if (s.bought) return false;
  if ((s.dismissed || 0) >= DISMISS_LIMIT) return false;
  if (s.last && now - s.last < GAP_DAYS * DAY) return false;
  return true;
}

export const offerDue = (now = Date.now(), key = null) => offerDueFor(read(), now, key);

export function markOfferShown(now = Date.now(), key = null) {
  const s = read();
  const seen = key ? [...new Set([...(s.seen || []), key])].slice(-10) : s.seen || [];
  write({ ...s, count: (s.count || 0) + 1, last: now, seen });
}

/** "Not now" / ✕ / back: two of these and it never shows again. */
export function markOfferDismissed() {
  const s = read();
  write({ ...s, dismissed: (s.dismissed || 0) + 1 });
}

/** After a purchase from the dialog: never show it again. */
export function markOfferBought() {
  write({ ...read(), bought: true });
}

// One start-up prompt per launch: whoever shows first takes the slot.
let slotTaken = false;
export const claimStartupSlot = () => {
  if (slotTaken) return false;
  slotTaken = true;
  return true;
};
export const startupSlotTaken = () => slotTaken;

// ─── Offer reminder on the tabs (OfferNudge) ────────────────────────────────
// A small card above the tab bar that reminds free users of a live offer and
// opens it with a reveal animation. Kept rare, so it never feels like spam:
//   • not in the first day after the app is first opened
//   • never on a day the start-up offer dialog appeared (nor within 20 hours)
//   • at least NUDGE_GAP_DAYS apart, NUDGE_OPENED_GAP_DAYS after it was opened
//   • at most NUDGE_MAX per offer; stops after NUDGE_DISMISS_LIMIT ✕ taps
//   • one extra "last chance" reminder in the final 48 hours of a real deadline
//   • never after a purchase
// A different offer (new coupon / sale) starts a fresh count.
export const NUDGE_GAP_DAYS = 3;
export const NUDGE_OPENED_GAP_DAYS = 7;
export const NUDGE_MAX = 4;
export const NUDGE_DISMISS_LIMIT = 2;
export const NUDGE_FIRST_DAY_MS = DAY;
const HOUR = 3600000;

/** Pure. state: the saved offer state; returns false or { final: boolean }. */
export function nudgeDueFor(state, now = Date.now(), { key = "offer", endsAt = null } = {}) {
  const s = state || {};
  if (s.bought) return false;
  if (endsAt && endsAt <= now) return false;
  const first = s.firstSeen || now;
  if (now - first < NUDGE_FIRST_DAY_MS) return false;
  if (s.last && (now - s.last < 20 * HOUR || sameDay(s.last, now))) return false;
  const n = s.nudge && s.nudge.key === key ? s.nudge : {};
  if ((n.dismissed || 0) >= NUDGE_DISMISS_LIMIT) return false;
  if (n.last && sameDay(n.last, now)) return false;
  const finalWindow = !!endsAt && endsAt - now <= 48 * HOUR;
  if (finalWindow && !n.final && (!n.last || now - n.last >= 20 * HOUR)) return { final: true };
  if ((n.count || 0) >= NUDGE_MAX) return false;
  const gap = (n.openedAt && n.openedAt === n.last ? NUDGE_OPENED_GAP_DAYS : NUDGE_GAP_DAYS) * DAY;
  if (n.last && now - n.last < gap) return false;
  return { final: false };
}

function sameDay(a, b) {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/** Remembers when the app was first opened (the nudge waits a day). */
export function noteFirstSeen(now = Date.now()) {
  const s = read();
  if (!s.firstSeen) write({ ...s, firstSeen: now });
}

export const nudgeDue = (now = Date.now(), opts) => nudgeDueFor(read(), now, opts);

const nudgeOf = (s, key) => (s.nudge && s.nudge.key === key ? s.nudge : { key });

export function markNudgeShown(now = Date.now(), { key = "offer", final = false } = {}) {
  const s = read();
  const n = nudgeOf(s, key);
  write({ ...s, nudge: { ...n, key, count: (n.count || 0) + (final ? 0 : 1), last: now, final: n.final || final } });
}

/** ✕ on the reminder. Two of these and it stops for this offer. */
export function markNudgeDismissed(key = "offer") {
  const s = read();
  const n = nudgeOf(s, key);
  write({ ...s, nudge: { ...n, dismissed: (n.dismissed || 0) + 1 } });
}

/** The reminder was opened: the next one waits longer. */
export function markNudgeOpened(key = "offer") {
  const s = read();
  const n = nudgeOf(s, key);
  write({ ...s, nudge: { ...n, openedAt: n.last || Date.now() } });
}

/**
 * Pure: the one-line pitch for the best offer in `plans` (from getPlans),
 * or null when there's nothing special to say. Used by the Profile card.
 *   { label, subtitle, tag }
 */
export function offerHeadline(plans, offer) {
  if (!plans?.length) return null;
  const best = plans.find((p) => p.months >= 12) || plans[0];
  const unit = best.months >= 12 ? "year" : "month";
  const coupon = plans.find((p) => p.couponApplied && p.introLabel);
  if (offer?.theme === "newyear" && (coupon || best.trialDays)) {
    return {
      label: "🎆 New Year offer",
      subtitle: coupon ? `Pro at ${coupon.introLabel}` : `${best.trialDays} days free, then ${best.price}/${unit}`,
      tag: offer.badge || offer.coupon || "NEW YEAR",
    };
  }
  if (offer?.coupon && coupon) {
    return { label: `Coupon ${offer.coupon} applied`, subtitle: `Pro at ${coupon.introLabel}`, tag: offer.badge || "COUPON" };
  }
  const intro = plans.find((p) => p.introLabel);
  if (intro) {
    return { label: offer?.banner || "Limited-time price", subtitle: `Pro at ${intro.introLabel}`, tag: offer?.badge || "OFFER" };
  }
  if (best.trialDays) {
    return {
      label: `Try Pro free for ${best.trialDays} days`,
      subtitle: `Then ${best.price}/${unit} · cancel anytime`,
      tag: "FREE TRIAL",
      trial: true,
    };
  }
  if (best.savePct >= 10) {
    return { label: `Save ${best.savePct}% with yearly Pro`, subtitle: "All sessions unlocked · zero ads", tag: `-${best.savePct}%` };
  }
  return null;
}

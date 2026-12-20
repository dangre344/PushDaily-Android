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

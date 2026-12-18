// ─── Pro launch offer: when the start-up dialog may appear ──────────────────
// Shown on app open to users without Pro, at most once every GAP_DAYS and
// MAX_SHOWS times in all, and never in the same launch as another start-up
// prompt (tab tour, water/period prompt). Pure rules are exported for tests.

export const GAP_DAYS = 3;
export const MAX_SHOWS = 8;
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

/** Pure: may the dialog show now, given its saved state? */
export function offerDueFor(state, now = Date.now()) {
  const s = state || {};
  if ((s.count || 0) >= MAX_SHOWS) return false;
  if (s.bought) return false;
  if (s.last && now - s.last < GAP_DAYS * DAY) return false;
  return true;
}

export const offerDue = (now = Date.now()) => offerDueFor(read(), now);

export function markOfferShown(now = Date.now()) {
  const s = read();
  write({ ...s, count: (s.count || 0) + 1, last: now });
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

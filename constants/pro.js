import { Platform } from "react-native";

import { Logger } from "./Logger";

// ─── Push Daily Pro (RevenueCat) ────────────────────────────────────────────
// RevenueCat is the source of truth: it checks receipts with Google / Apple,
// so the app has no backend of its own for this. The result is cached on the
// phone so Pro works offline and shows instantly on launch.
//
// Keys come from .env (EXPO_PUBLIC_RC_ANDROID_KEY / EXPO_PUBLIC_RC_IOS_KEY).
// These are RevenueCat's PUBLIC SDK keys, designed to ship in apps — they can
// only read/purchase for the current user. The SECRET key must never be here.
//
// Every call is defensive: with no key (or on a build without the native
// module) Pro is simply "not available" and nothing crashes.

export const ENTITLEMENT = "pro";
const CACHE_KEY = "pro_status_v1";

// Dummy purchases while developing: with EXPO_PUBLIC_RC_TEST_KEY (the key of
// RevenueCat's Test Store) in .env, buying shows a "succeed / fail / cancel"
// popup instead of Google Play. Debug builds only: a release build must never
// use it (RevenueCat stops the app if it does), so __DEV__ removes it there.
const TEST_STORE_KEY = __DEV__ ? process.env.EXPO_PUBLIC_RC_TEST_KEY : null;
const API_KEY =
  TEST_STORE_KEY ||
  Platform.select({
    android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY,
    ios: process.env.EXPO_PUBLIC_RC_IOS_KEY,
  });
if (TEST_STORE_KEY) Logger.log("[Pro] TEST STORE: purchases are simulated, no money moves");

let Purchases = null;
try {
  Purchases = require("react-native-purchases").default;
} catch {
  Purchases = null;
}

const storage = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};

// ── Cached status ───────────────────────────────────────────────────────────
// { active, expires (ms|null), product } — read synchronously.
const readCache = () => {
  try {
    const raw = storage()?.getItemSync(CACHE_KEY);
    const v = raw ? JSON.parse(raw) : null;
    if (!v || typeof v.active !== "boolean") return { active: false };
    // A cached subscription past its expiry no longer counts offline.
    if (v.active && v.expires && v.expires < Date.now()) return { ...v, active: false };
    return v;
  } catch {
    return { active: false };
  }
};

let status = readCache();
const listeners = new Set();

// One reminder 24 h before a free trial turns into a paid plan (Google
// recommends it; it prevents surprise charges and refund requests).
const TRIAL_REMINDER = "pro_trial";
let reminderFor = null;
function syncTrialReminder(s) {
  try {
    const { cancelJack, scheduleJack } = require("./jackNotifications");
    const when = s.active && s.trial && s.willRenew && s.expires ? s.expires - 24 * 3600000 : null;
    const tag = when && when > Date.now() + 60000 ? String(when) : null;
    if (tag === reminderFor) return;
    reminderFor = tag;
    cancelJack(TRIAL_REMINDER).catch?.(() => {});
    if (!tag) return;
    scheduleJack({
      type: TRIAL_REMINDER,
      channel: "general",
      title: "Your Pro trial ends tomorrow",
      body: "You'll be charged then. Keep Pro, or cancel anytime in Google Play before it ends.",
      jack: "hi",
      when: { kind: "date", date: new Date(when) },
    }).catch?.(() => {});
  } catch (e) {
    Logger.log("[Pro] trial reminder failed:", String(e));
  }
}

/** What changed between two subscription states, for analytics; null = nothing. */
export const proChange = (a, b) => {
  if (!a?.active && b?.active) return b.trial ? "trial_started" : "activated";
  if (a?.active && !b?.active) return "expired";
  if (!b?.active) return null;
  if (a.trial && !b.trial) return "trial_converted";
  if (!a.billingIssue && b.billingIssue) return "billing_issue";
  if (a.willRenew === true && b.willRenew === false) return "renewal_cancelled";
  if (a.willRenew === false && b.willRenew === true) return "renewal_resumed";
  return a.product !== b.product ? "plan_changed" : null;
};

const reportProChange = (change, next) => {
  try {
    const { setUserProperties, trackEvent } = require("./mixpanel");
    trackEvent("Pro Status Changed", { change, product: next.product || null });
    setUserProperties({
      "Pro Active": !!next.active,
      "Pro Status": change,
      "Pro Plan": next.active ? next.product || "unknown" : "free",
      "Pro Expires At": next.expires ? new Date(next.expires).toISOString() : null,
    });
  } catch {}
};

const setStatus = (next) => {
  const changed = !!status?.active !== !!next?.active;
  const change = proChange(status, next);
  status = next;
  if (change) reportProChange(change, next);
  if (pendingPurchase && (change === "activated" || change === "trial_started")) setTimeout(() => announceWelcome(), 0);
  syncTrialReminder(next);
  // Pro programs schedule reminders only for days the user can open.
  if (changed) {
    try {
      require("./programReminders")
        .syncProgramReminders()
        .catch(() => {});
    } catch {}
  }
  try {
    storage()?.setItemSync(CACHE_KEY, JSON.stringify(next));
  } catch {}
  watchExpiry(next);
  listeners.forEach((fn) => {
    try {
      fn(next);
    } catch {}
  });
};

// Pro ends at its expiry even while the app stays open (ads come back then);
// RevenueCat moves the date forward when the plan renews.
const stillValid = (s) => !!s?.active && !(s.expires && s.expires <= Date.now());
export const isProActive = () => stillValid(status);
export const getProStatus = () => status;
// ── Welcome screen after a purchase (components/pro/ProWelcome.js) ─────────
// Only for a purchase made in this app: right away, or later for a payment
// that was pending (UPI) and then went through. Not for a restore at start-up.
const welcomeListeners = new Set();
let pendingPurchase = false;
export const onProWelcome = (fn) => {
  welcomeListeners.add(fn);
  return () => welcomeListeners.delete(fn);
};
const announceWelcome = (extra = {}) => {
  pendingPurchase = false;
  welcomeListeners.forEach((fn) => {
    try {
      fn({ ...status, ...extra });
    } catch {}
  });
};

export const onProChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

const fromCustomerInfo = (info) => {
  const ent = info?.entitlements?.active?.[ENTITLEMENT];
  const any = info?.entitlements?.all?.[ENTITLEMENT];
  if (ent) {
    return {
      active: true,
      expires: ent.expirationDate ? new Date(ent.expirationDate).getTime() : null,
      product: ent.productIdentifier || null,
      willRenew: !!ent.willRenew, // false = cancelled, Pro until `expires`
      billingIssue: !!ent.billingIssueDetectedAt, // grace period: payment failed
      trial: ent.periodType === "TRIAL",
      wasPro: true,
    };
  }
  // Not active now — remember if they had Pro before (win-back offer).
  return { active: false, wasPro: !!any || !!status?.wasPro, lapsedAt: any?.expirationDate || null };
};

/**
 * What the app should tell the user about their subscription, or null.
 *   { kind: "billing" }            → payment failed, update it in Play
 *   { kind: "ending", until }      → cancelled, Pro until `until`
 *   { kind: "lapsed" }             → had Pro, now expired (win-back)
 */
export function subscriptionNotice() {
  if (status.active && status.billingIssue) return { kind: "billing" };
  if (status.active && status.willRenew === false && status.expires) {
    return { kind: "ending", until: status.expires, trial: status.trial };
  }
  if (!status.active && status.wasPro) return { kind: "lapsed" };
  return null;
}

// ── Setup ──────────────────────────────────────────────────────────────────
let configured = false;

/** Whether purchases can work on this build (key + native module present). */
export const purchasesAvailable = () => !!(Purchases && API_KEY);

/**
 * Call once at start-up. The RevenueCat customer is the Firebase uid
 * (or the Pro ID, see proId.js), never the app's guessable user id. Without
 * either, RevenueCat uses an anonymous id and linkUid() merges it later. On a
 * fresh install, a quiet restore picks up a subscription already owned by this Google account.
 * Never throws.
 */
let initPromise = null;
export function initPurchases() {
  // One setup per app run, shared by everyone who calls it (start-up, the
  // paywall, a purchase); a failed setup can be retried by the next caller.
  if (!initPromise) {
    require("./proId").clearOldProForm();
    initPromise = doInit().then((ok) => {
      if (!ok) initPromise = null;
      return ok;
    });
  }
  return initPromise;
}

/** Waits for RevenueCat setup (starting it if needed); false if unavailable. */
const ready = async () => configured || (await initPurchases());

// Sign-in can hang with no network; RevenueCat then starts with the Pro ID
// (or anonymously) and the uid is linked on a later run.
const signedInUid = () =>
  Promise.race([
    require("./auth").ensureSignedIn().catch(() => null),
    new Promise((r) => setTimeout(() => r(null), 8000)),
  ]);

async function doInit() {
  if (!purchasesAvailable()) return false;
  try {
    // The customer is the verified Firebase uid (the Worker checks Pro for
    // the same uid). Falls back to the Pro ID, then to RevenueCat's own
    // anonymous id, if sign-in isn't available.
    const uid = await signedInUid();
    const proId = uid || require("./proId").getProId();
    if (!configured) {
      Purchases.configure({ apiKey: API_KEY, appUserID: proId || undefined });
      Purchases.addCustomerInfoUpdateListener((info) => setStatus(fromCustomerInfo(info)));
      configured = true;
    } else if (uid) {
      // Configured earlier without sign-in: move to the uid now.
      await linkUid(uid);
    }
    // Started without a uid (offline sign-in): link it once sign-in works.
    if (!uid) {
      require("./auth")
        .ensureSignedIn()
        .then((u) => u && linkUid(u))
        .catch(() => {});
    }
    await refreshPro();
    // Once per customer id: a reinstalled app (or a new phone) has a new id but
    // the Google Play subscription is still there, so restore moves it here.
    // Marked only after it worked: a failed try (offline) runs again next time.
    if (!status.active) {
      try {
        const me = await Purchases.getAppUserID();
        if (restoredFor() !== me) {
          const info = await Purchases.restorePurchases();
          setStatus(fromCustomerInfo(info));
          markRestored(me);
        }
      } catch (e) {
        Logger.log("[Pro] auto restore failed, will retry:", String(e));
      }
    }
    return true;
  } catch (e) {
    Logger.log("[Pro] init failed:", String(e));
    return false;
  }
}

const RESTORED_KEY = "pro_auto_restored_v1";
// The id, not just "done": Android backup can bring this value to a new phone,
// where the id is new and the restore is needed again.
const restoredFor = () => {
  try {
    return storage()?.getItemSync(RESTORED_KEY) || null;
  } catch {
    return null;
  }
};
const markRestored = (id) => {
  try {
    storage()?.setItemSync(RESTORED_KEY, String(id));
  } catch {}
};

/** Makes `id` the RevenueCat customer (an anonymous purchase moves with it). */
async function logInAs(id) {
  try {
    if ((await Purchases.getAppUserID()) === id) return;
    const { customerInfo } = await Purchases.logIn(id);
    setStatus(fromCustomerInfo(customerInfo));
    // A subscription bought under the previous id: sync this Google
    // account's purchases so it follows the user to the new id.
    if (!status.active) {
      const info = await Purchases.syncPurchases().then(() => Purchases.getCustomerInfo());
      setStatus(fromCustomerInfo(info));
    }
  } catch (e) {
    Logger.log("[Pro] logIn failed:", String(e));
  }
}

// The Worker checks Pro for the Firebase uid, so once there is one it is
// always the customer.
const linkUid = (uid) => (configured && uid ? logInAs(String(uid)) : Promise.resolve());

/** Opens the Pro plans. */
export const openPro = (router, source = "unknown") =>
  router.push({ pathname: "/pro/paywall", params: { source } });

/** Re-reads the entitlement from RevenueCat. Keeps the cache if offline. */
export async function refreshPro() {
  if (!configured) return status;
  try {
    const info = await Purchases.getCustomerInfo();
    lastRefresh = Date.now();
    setStatus(fromCustomerInfo(info));
  } catch (e) {
    Logger.log("[Pro] refresh failed (keeping cache):", String(e));
    // Offline past the expiry: Pro ends on this phone until a check succeeds.
    if (status.active && !stillValid(status)) setStatus({ ...status, active: false });
  }
  return status;
}

// ── When Pro is checked ─────────────────────────────────────────────────────
// Not on every screen: the status is cached on the phone and read
// synchronously. RevenueCat is asked once per app start, again when the app
// comes back to the foreground after REFRESH_EVERY_MS, and at the moment the
// plan expires (a renewal moves the date; otherwise Pro ends and ads return).
const REFRESH_EVERY_MS = 6 * 3600000;
let lastRefresh = 0;
let expiryTimer = null;
function watchExpiry(s) {
  if (expiryTimer) clearTimeout(expiryTimer);
  expiryTimer = null;
  if (!s?.active || !s.expires) return;
  // setTimeout holds at most ~24.8 days; a longer wait re-arms on the next start.
  const wait = s.expires - Date.now() + 5000;
  const check = () => (configured ? refreshPro() : stillValid(status) || setStatus({ ...status, active: false }));
  if (wait > 0 && wait < 2 ** 31 - 1) expiryTimer = setTimeout(check, wait);
}
watchExpiry(status);
try {
  require("react-native").AppState?.addEventListener?.("change", (s) => {
    if (s === "active" && configured && Date.now() - lastRefresh > REFRESH_EVERY_MS) refreshPro();
  });
} catch {}

// ── Plans ──────────────────────────────────────────────────────────────────

const monthsIn = (period) => {
  // ISO-8601 periods from the stores: P1M, P3M, P6M, P1Y, P1W
  const m = /^P(\d+)([WMY])$/.exec(String(period || ""));
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === "Y" ? n * 12 : m[2] === "M" ? n : n / 4.345;
};

/**
 * The current offering as plain plan objects, best value first:
 * { id, pkg, title, price, priceNumber, perMonth, months, trialDays, savePct }
 */
// ── Offers: which RevenueCat offering this user sees ───────────────────────
// Dashboard offerings (all optional except "default"):
//   welcome  — first paywall visit only, for WELCOME_MINUTES (a real price
//              that really ends: after the window the default price shows)
//   winback  — users whose Pro expired
//   current  — whatever is marked current in RevenueCat (e.g. a festive sale)
// Offering metadata (RevenueCat → Offering → Metadata, JSON), all optional:
//   { "banner": "Diwali Sale", "badge": "40% OFF", "ends_at": "2026-11-30T23:59:00+05:30" }
export const WELCOME_MINUTES = 60;
const FIRST_SEEN_KEY = "paywall_first_seen_v1";

const firstPaywallSeen = () => {
  try {
    let t = Number(storage()?.getItemSync(FIRST_SEEN_KEY));
    if (!Number.isFinite(t) || t <= 0) {
      t = Date.now();
      storage()?.setItemSync(FIRST_SEEN_KEY, String(t));
    }
    return t;
  } catch {
    return Date.now();
  }
};

// ── Coupons ────────────────────────────────────────────────────────────────
// A coupon is a RevenueCat offering whose metadata names it:
//   { "coupon": "LAUNCH40",          code users type (or applied for everyone
//     "auto": true,                   with "auto": true, no typing needed)
//     "play_offer": "launch40",       Google Play offer id on the base plan
//     "badge": "40% OFF", "banner": "Launch coupon", "theme": "newyear",
//     "ends_at": "2027-01-31T23:59:00+05:30" }
// The discount itself is a real Google Play offer (Play Console → base plan
// → Add offer, tagged rc-ignore-offer so only coupon holders get it). Play
// only returns offers this Google account is eligible for, so a coupon can
// never sell a price Play wouldn't charge.
const COUPON_KEY = "pro_coupon_v1";
const MAX_CODE = 24;
export const normalizeCoupon = (code) =>
  String(code || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .slice(0, MAX_CODE);

export const savedCoupon = () => {
  try {
    return normalizeCoupon(storage()?.getItemSync(COUPON_KEY)) || null;
  } catch {
    return null;
  }
};
const saveCoupon = (code) => {
  try {
    storage()?.setItemSync(COUPON_KEY, code);
  } catch {}
};
export const clearCoupon = () => {
  try {
    storage()?.setItemSync(COUPON_KEY, "");
  } catch {}
};

const metaEndsAt = (meta) => {
  const t = meta?.ends_at ? Date.parse(meta.ends_at) : NaN;
  return Number.isFinite(t) ? t : null;
};
const live = (o) => {
  const end = metaEndsAt(o?.metadata);
  return !!o && (end === null || end > Date.now());
};
/** Pure: the live coupon offering for `code` (or the auto one), or null. */
export const couponOffering = (all, code) => {
  const list = Object.values(all || {});
  if (code) return list.find((o) => live(o) && normalizeCoupon(o.metadata?.coupon) === code) || null;
  return list.find((o) => live(o) && o.metadata?.auto === true && normalizeCoupon(o.metadata?.coupon)) || null;
};

/**
 * Whether Google Play really has the offering's `play_offer` for this account.
 * It doesn't when the offer is inactive, or the account isn't eligible.
 */
const playOfferLive = (offering) => {
  const id = offering?.metadata?.play_offer;
  if (typeof id !== "string") return true;
  return (offering.availablePackages || []).some((pkg) =>
    (pkg.product?.subscriptionOptions || []).some((o) => String(o?.id || "").split(":")[1] === id),
  );
};

const chooseOffering = (offerings) => {
  const all = offerings?.all || {};
  if (status.wasPro && !status.active && all.winback) return { offering: all.winback, reason: "winback", endsAt: null };
  const typed = savedCoupon();
  const mine = typed ? couponOffering(all, typed) : null;
  if (typed && !mine) clearCoupon(); // expired or removed in the dashboard
  if (mine) return { offering: mine, reason: "coupon", endsAt: null, coupon: typed };
  const welcomeEnds = firstPaywallSeen() + WELCOME_MINUTES * 60000;
  if (all.welcome && Date.now() < welcomeEnds) return { offering: all.welcome, reason: "welcome", endsAt: welcomeEnds };
  const auto = couponOffering(all, null);
  // No festive look or countdown without a real discount behind it.
  if (auto && playOfferLive(auto)) return { offering: auto, reason: "coupon", endsAt: null, coupon: normalizeCoupon(auto.metadata.coupon) };
  return { offering: offerings?.current, reason: "default", endsAt: null };
};

/**
 * Pure: false when a package promises one length but Google Play bills
 * another (a "yearly" base plan created with a monthly billing period would
 * charge the yearly price every month). Such a plan is never sold.
 */
export function packagePeriodOk(pkg) {
  const months = monthsIn(pkg?.product?.subscriptionPeriod);
  if (!months) return true; // unknown period: nothing to compare
  const ok =
    pkg.packageType === "ANNUAL" ? months === 12 : pkg.packageType === "MONTHLY" ? months === 1 : true;
  if (!ok) {
    Logger.warn(
      `[Pro] ${pkg.product?.identifier} is hidden: package ${pkg.packageType}, but Google Play bills every ${pkg.product?.subscriptionPeriod}. Fix the base plan in Play Console.`,
    );
  }
  return ok;
}

/** Offer info for the paywall: { reason, banner, badge, endsAt (ms), coupon, theme } */
/**
 * How loudly to talk about an offer's end. Always the REAL end date (Play
 * policy and India's dark-pattern rules ban fake timers):
 *  - more than 3 days left: "Limited-time price", no date, no timer
 *    (a far-off date reads as "plenty of time, decide later");
 *  - last 3 days: "Only N days left" with a live countdown;
 *  - last 24 hours: "Last day" with an hours/minutes countdown.
 * @returns {{level:"none"|"soft"|"days"|"last", label:string, timer:boolean}}
 */
export const URGENT_WINDOW_MS = 3 * 86400000;
export function offerUrgency(endsAt, now = Date.now()) {
  const left = endsAt ? endsAt - now : 0;
  if (!endsAt || left <= 0) return { level: "none", label: "", timer: false };
  if (left > URGENT_WINDOW_MS) return { level: "soft", label: "Limited-time price", timer: false };
  if (left > 86400000) {
    const d = Math.ceil(left / 86400000);
    return { level: "days", label: `Only ${d} days left`, timer: true };
  }
  return { level: "last", label: "Last day", timer: true };
}

export let currentOffer = { reason: "default", banner: null, badge: null, endsAt: null, coupon: null, theme: null };

/**
 * How the last getPlans() went: "ok", "none" (RevenueCat answered but has no
 * products to sell, e.g. before the Play subscription is set up) or "error"
 * (offline, or RevenueCat/Play unreachable: worth a retry).
 */
export let plansStatus = "ok";

export async function getPlans() {
  if (!(await ready())) {
    plansStatus = "none";
    return [];
  }
  try {
    const offerings = await Purchases.getOfferings();
    const chosen = chooseOffering(offerings);
    const meta = chosen.offering?.metadata || {};
    const metaEnds = meta.ends_at ? Date.parse(meta.ends_at) : null;
    // A deadline is shown only if it's real and still in the future.
    const endsAt = chosen.endsAt || (Number.isFinite(metaEnds) && metaEnds > Date.now() ? metaEnds : null);
    currentOffer = {
      reason: chosen.reason,
      banner:
        typeof meta.banner === "string"
          ? meta.banner.slice(0, 40)
          : chosen.reason === "welcome"
            ? "Welcome offer"
            : chosen.reason === "winback"
              ? "Welcome back offer"
              : chosen.reason === "coupon"
                ? "Coupon applied"
                : null,
      badge: typeof meta.badge === "string" ? meta.badge.slice(0, 16) : null,
      endsAt,
      coupon: chosen.coupon || null,
      // Festive look for the dialog / paywall, e.g. "newyear" (metadata "theme").
      theme: typeof meta.theme === "string" ? meta.theme.slice(0, 20) : null,
    };
    const playOffer = typeof meta.play_offer === "string" ? meta.play_offer : null;
    const pkgs = (chosen.offering?.availablePackages || []).filter(packagePeriodOk);
    // Debug only: what the store really bills, to catch a wrong base plan.
    for (const { identifier, packageType, product: d } of chosen.offering?.availablePackages || []) {
      Logger.log("[Pro] plan", identifier, packageType, d?.identifier, d?.subscriptionPeriod, d?.priceString);
    }
    const plans = pkgs
      .map((pkg) => {
        const p = pkg.product || {};
        const months = monthsIn(p.subscriptionPeriod) || (pkg.packageType === "ANNUAL" ? 12 : 1);
        // The coupon's Google Play offer, if Play offers it to this account.
        const couponOpt = playOffer
          ? (p.subscriptionOptions || []).find((o) => String(o?.id || "").split(":")[1] === playOffer) || null
          : null;
        const opt = couponOpt || p.defaultOption;
        const free = opt?.freePhase || (p.introPrice?.price === 0 ? p.introPrice : null);
        const trialDays = free?.billingPeriod?.unit === "DAY"
          ? free.billingPeriod.value
          : free?.billingPeriod?.unit === "WEEK"
            ? free.billingPeriod.value * 7
            : free?.periodNumberOfUnits && free?.periodUnit === "DAY"
              ? free.periodNumberOfUnits
              : 0;
        // A discounted first period from a Play offer (welcome / festive /
        // win-back), e.g. "₹89 for the first month".
        const intro = opt?.introPhase;
        const introPrice = intro?.price?.formatted || null;
        const introCycles = intro?.billingCycleCount || 1;
        const introUnit = intro?.billingPeriod?.unit; // DAY | WEEK | MONTH | YEAR
        const introValue = (intro?.billingPeriod?.value || 1) * introCycles;
        const introNumber = intro?.price?.amountMicros ? intro.price.amountMicros / 1e6 : null;
        const introMonths = introUnit === "YEAR" ? introValue * 12 : introUnit === "MONTH" ? introValue : 0;
        return {
          id: pkg.identifier,
          pkg,
          title: months >= 12 ? "Yearly" : months >= 6 ? "6 months" : months >= 3 ? "3 months" : "Monthly",
          price: p.priceString,
          priceNumber: Number(p.price) || 0,
          currency: p.currencyCode,
          months,
          perMonthNumber: months ? (Number(p.price) || 0) / months : null,
          trialDays,
          introPrice,
          introNumber,
          introMonths,
          introLabel: introPrice
            ? `${introPrice} for the first ${introValue > 1 ? `${introValue} ` : ""}${String(introUnit || "MONTH").toLowerCase()}${introValue > 1 ? "s" : ""}`
            : null,
          // Bought with purchaseSubscriptionOption so Play charges the offer.
          option: couponOpt,
          couponApplied: chosen.reason === "coupon" && (!playOffer || !!couponOpt),
        };
      })
      .filter((x) => x.price);
    const monthly = plans.find((x) => x.months === 1);
    // An offer offering may hold only the yearly plan: compare against the
    // real monthly price from the regular offering instead (same store,
    // same country), so the crossed-out total is still a true one.
    let monthlyRef = monthly;
    if (!monthlyRef) {
      const mp = (offerings?.current?.availablePackages || []).find(
        (k) => monthsIn(k.product?.subscriptionPeriod) === 1 || k.packageType === "MONTHLY",
      );
      if (mp?.product?.price) monthlyRef = { priceNumber: Number(mp.product.price) || 0, price: mp.product.priceString };
    }
    for (const plan of plans) {
      plan.savePct =
        monthly && plan.months > 1 && monthly.priceNumber
          ? Math.round((1 - plan.perMonthNumber / monthly.priceNumber) * 100)
          : 0;
      // Money saved over the plan's length against paying monthly.
      plan.monthlyTotal = plan.savePct > 0 ? monthly.priceNumber * plan.months : 0;
      plan.saveAmount = plan.monthlyTotal ? plan.monthlyTotal - plan.priceNumber : 0;
      // The honest "was" price: what the same months cost on the monthly plan
      // (a real price, from this country's Play prices). Never an invented
      // list price. With an offer that covers the whole first period, the
      // saving is worked out on the offer price actually charged.
      const paid = plan.introNumber && plan.introMonths >= plan.months ? plan.introNumber : plan.priceNumber;
      const total = monthlyRef && plan.months > 1 ? monthlyRef.priceNumber * plan.months : 0;
      plan.anchorNumber = total > paid ? total : 0;
      plan.anchorPct = plan.anchorNumber ? Math.round((1 - paid / plan.anchorNumber) * 100) : 0;
      plan.anchorSave = plan.anchorNumber ? plan.anchorNumber - paid : 0;
      plan.monthlyPrice = plan.anchorNumber ? monthlyRef.price : null;
    }
    plansStatus = plans.length ? "ok" : "none";
    return plans.sort((a, b) => b.months - a.months);
  } catch (e) {
    Logger.log("[Pro] offerings failed:", String(e));
    // RevenueCat's "configuration" error means no products in the dashboard
    // or Play yet: nothing to sell, unlike a network failure.
    // (CONFIGURATION_ERROR is code "23" in react-native-purchases.)
    const why = `${e?.code ?? ""} ${e?.readableErrorCode ?? ""} ${e?.message ?? ""}`;
    plansStatus = String(e?.code) === "23" || /CONFIGURATION_ERROR|no products/i.test(why) ? "none" : "error";
    return [];
  }
}

/**
 * Buys a plan. Returns { ok: true } | { cancelled: true } | { error: string }.
 */
// react-native-purchases error codes (PURCHASES_ERROR_CODE).
const ERR_CANCELLED = "1";
const ERR_ALREADY_OWNED = "6";
const ERR_PENDING = "20";

/** What went wrong, in words the user can act on. Debug builds add the store's own reason. */
const purchaseErrorText = (code, e) => {
  const text =
    code === "10" || code === "35"
      ? "You seem to be offline. Check your connection and try again."
      : code === "3"
        ? "Purchases aren't allowed on this device or Google account."
        : code === "5"
          ? "This plan isn't available for your Google account right now. Please try again later."
          : "The purchase couldn't be completed.";
  const why = __DEV__ ? `\n\n[debug ${code}] ${e?.underlyingErrorMessage || e?.message || e}` : "";
  return `${text} You have not been charged.${why}`;
};

/** The same details on every purchase event, whichever screen it came from. */
export const planProps = (plan) => ({
  plan: plan?.id,
  plan_title: plan?.title,
  price: plan?.priceNumber,
  currency: plan?.currency,
  intro_price: plan?.introPrice || null,
  trial_days: plan?.trialDays || 0,
  offer: currentOffer.reason,
  coupon: currentOffer.coupon,
});

let buying = null;
export function purchasePlan(plan) {
  // A second tap while Google Play's sheet is opening must not start a
  // second purchase: both callers share the first one.
  if (!buying) buying = doPurchase(plan).finally(() => (buying = null));
  return buying;
}

async function doPurchase(plan) {
  if (!plan?.pkg || !(await ready())) return { error: "Purchases are not available right now." };
  try {
    const { customerInfo } = plan.option
      ? await Purchases.purchaseSubscriptionOption(plan.option)
      : await Purchases.purchasePackage(plan.pkg);
    setStatus(fromCustomerInfo(customerInfo));
    if (!status.active) {
      pendingPurchase = true;
      return { pending: true };
    }
    announceWelcome();
    return { ok: true };
  } catch (e) {
    const code = String(e?.code ?? "");
    if (e?.userCancelled || code === ERR_CANCELLED) return { cancelled: true };
    // Payment pending (e.g. UPI awaiting approval): Pro arrives via the listener.
    if (code === ERR_PENDING || code === "PAYMENT_PENDING_ERROR" || /pending/i.test(String(e?.message))) {
      pendingPurchase = true;
      return { pending: true };
    }
    // This Google account already pays (e.g. bought before a reinstall):
    // restore it instead of showing an error.
    if (code === ERR_ALREADY_OWNED || /already (owned|purchased)/i.test(String(e?.message))) {
      try {
        const info = await Purchases.restorePurchases();
        setStatus(fromCustomerInfo(info));
        if (status.active) {
          announceWelcome({ restored: true });
          return { ok: true, restored: true };
        }
      } catch {}
    }
    Logger.log("[Pro] purchase failed:", code, String(e?.message || e), String(e?.underlyingErrorMessage || ""));
    return { error: purchaseErrorText(code, e), code };
  }
}

/**
 * Applies a typed coupon code. Returns { ok, plans } or { error }.
 * The code must match a live coupon offering AND give this Google account a
 * real discount; otherwise nothing changes.
 */
export async function applyCoupon(code) {
  const c = normalizeCoupon(code);
  if (!c) return { error: "Enter a coupon code." };
  if (!(await ready())) return { error: "Coupons aren't available right now." };
  let offerings;
  try {
    offerings = await Purchases.getOfferings();
  } catch {
    return { error: "Couldn't check the coupon. Check your connection and try again." };
  }
  if (!couponOffering(offerings?.all, c)) return { error: "This coupon isn't valid or has expired." };
  const before = savedCoupon();
  saveCoupon(c);
  const plans = await getPlans();
  if (!plans.some((p) => p.couponApplied)) {
    if (before) saveCoupon(before);
    else clearCoupon();
    await getPlans(); // back to the previous prices
    return { error: "This coupon can't be used with your Google account. It may be for new subscribers only." };
  }
  return { ok: true, plans };
}

/** Removes a typed coupon (an automatic one stays). */
export async function removeCoupon() {
  clearCoupon();
  return getPlans();
}

/** Restores purchases made with this store account. */
export async function restorePro() {
  if (!(await ready())) return { error: "Purchases are not available right now." };
  try {
    const info = await Purchases.restorePurchases();
    setStatus(fromCustomerInfo(info));
    return { ok: true, active: status.active };
  } catch (e) {
    Logger.log("[Pro] restore failed:", String(e));
    const offline = ["10", "35"].includes(String(e?.code ?? ""));
    return {
      error: offline
        ? "You seem to be offline. Check your connection and try again."
        : "Couldn't restore right now. Make sure the Play Store is signed in with the Google account you bought Pro with, then try again.",
    };
  }
}

/** Store page where the user manages / cancels the subscription. */
export const manageSubscriptionUrl = () =>
  Platform.OS === "ios"
    ? "https://apps.apple.com/account/subscriptions"
    : `https://play.google.com/store/account/subscriptions?package=com.pushdaily.homeworkout.fit${
        status.product ? `&sku=${encodeURIComponent(String(status.product).split(":")[0])}` : ""
      }`;

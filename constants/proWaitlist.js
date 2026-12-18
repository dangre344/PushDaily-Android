import { callBackend } from "./api";
import { Logger } from "./Logger";

// ─── Pro pre-registration (before sales open) ───────────────────────────────
// While PRO_SALES_OPEN is false, the paywall shows the Pro benefits and a free
// "Pre-register" button instead of plans. The entry is saved on the phone at
// once (so the UI never waits on the network), then uploaded to the Worker,
// which stores it in Supabase (table pro_waitlist). A failed upload stays
// "pending" and is retried on the next app start or paywall visit.
//
// PRO_SALES_OPEN = true shows the real paywall (plans + purchase). Until the
// subscription products exist in Play / RevenueCat (or on a build without the
// RevenueCat key), the paywall falls back to pre-registration by itself, so
// turning this on early is safe. Set false to force pre-registration.
export const PRO_SALES_OPEN = true;

const KEY = "pro_waitlist_v1";
export const WAITLIST_PLANS = [
  { id: "yearly", title: "Yearly", sub: "Best value" },
  { id: "monthly", title: "Monthly", sub: "Flexible" },
];

const storage = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};

/** The saved entry, or null if the user never pre-registered. Never throws. */
export function waitlistEntry() {
  try {
    const v = JSON.parse(storage()?.getItemSync(KEY) || "null");
    return v && typeof v === "object" && v.joinedAt ? v : null;
  } catch {
    return null;
  }
}

export const isOnWaitlist = () => !!waitlistEntry();

const save = (entry) => {
  try {
    storage()?.setItemSync(KEY, JSON.stringify(entry));
  } catch {}
};

export const NOTE_MAX = 300;
const str = (v, n) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);

/**
 * What gets uploaded, and nothing more: the anonymous Pro ID, the plan they'd
 * pick, their first name and their optional note. No body, diet or contact data.
 */
const payloadOf = (entry) => {
  const { ensureProId } = require("./proProfile");
  return {
    id: entry.proId || ensureProId(),
    plan: entry.plan,
    name: str(entry.name, 60),
    note: str(entry.note, NOTE_MAX),
    joined_at: new Date(entry.joinedAt).toISOString(),
  };
};

let uploading = null;
/** Uploads a pending entry. Safe to call any time; one upload at a time. */
export function syncWaitlist() {
  const entry = waitlistEntry();
  if (!entry || entry.uploadedAt) return Promise.resolve(!!entry);
  if (uploading) return uploading;
  uploading = (async () => {
    try {
      const res = await callBackend("pro-waitlist", { entry: payloadOf(entry) });
      if (res?.ok) {
        const now = waitlistEntry();
        // Only mark the version we sent (an edit meanwhile stays pending).
        if (now && now.joinedAt === entry.joinedAt && now.updatedAt === entry.updatedAt) {
          save({ ...now, uploadedAt: Date.now() });
        }
        return true;
      }
      Logger.log("[Waitlist] upload failed:", res?.detail || "no response");
      return false;
    } catch (e) {
      Logger.log("[Waitlist] upload threw:", String(e));
      return false;
    } finally {
      uploading = null;
    }
  })();
  return uploading;
}

/**
 * Saves the pre-registration locally (instant) and uploads it in the
 * background. Re-joining updates the same row (keyed by the Pro ID).
 */
export function joinWaitlist({ plan, name, note }) {
  const { ensureProId } = require("./proProfile");
  const prev = waitlistEntry();
  const now = Date.now();
  const entry = {
    proId: ensureProId(),
    plan: WAITLIST_PLANS.some((p) => p.id === plan) ? plan : "yearly",
    name: str(name, 60),
    note: str(note, NOTE_MAX),
    joinedAt: prev?.joinedAt || now,
    updatedAt: now,
    uploadedAt: null,
  };
  save(entry);
  syncWaitlist();
  return entry;
}

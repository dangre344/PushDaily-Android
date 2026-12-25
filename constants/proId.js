// ─── Pro ID ─────────────────────────────────────────────────────────────────
// An anonymous id for Pro, separate from the app's user id (which is guessable
// and changes on profile edits). It is the Firebase uid when signed in, else a
// random UUID. Holds no personal details. Kept on the phone.

const ID_KEY = "pro_id_v1";
const OLD_FORM_KEY = "pro_profile_v1";

const storage = () => {
  try {
    return require("expo-sqlite/kv-store").default;
  } catch {
    return null;
  }
};

/** Deletes the answers saved by the food form that older versions had. */
export function clearOldProForm() {
  try {
    storage()?.removeItemSync(OLD_FORM_KEY);
  } catch {}
}

/** The user's Pro ID (null until one is needed). */
export function getProId() {
  try {
    const v = storage()?.getItemSync(ID_KEY);
    // A Firebase uid (28 chars) or a "pd_" + UUID fallback.
    return typeof v === "string" && /^(pd_[0-9a-f-]{36}|[A-Za-z0-9]{20,64})$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Returns the Pro ID, creating it the first time. It is the signed-in
 * Firebase uid when available (verifiable by the server); otherwise a random
 * UUID with the "pd_" prefix.
 */
export function ensureProId() {
  const uid = require("./auth").currentUid();
  if (uid) {
    try {
      storage()?.setItemSync(ID_KEY, uid);
    } catch {}
    return uid;
  }
  const existing = getProId();
  if (existing) return existing;
  let uuid;
  try {
    uuid = require("expo-crypto").randomUUID();
  } catch {
    uuid = null;
  }
  if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid)) {
    // Fallback (only if expo-crypto is missing): still 122 random bits.
    const h = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, "0");
    uuid = `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`;
  }
  const id = `pd_${uuid.toLowerCase()}`;
  try {
    storage()?.setItemSync(ID_KEY, id);
  } catch {}
  return id;
}

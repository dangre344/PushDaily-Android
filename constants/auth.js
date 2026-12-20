import { Logger } from "./Logger";

// ─── Account identity (Firebase anonymous sign-in) ──────────────────────────
// Every install gets a secure Firebase user id (uid) without any login screen.
// The uid is:
//   • the RevenueCat customer id (purchases belong to it), and
//   • proven to the Cloudflare Worker with a short-lived signed ID token, so
//     Pro-only AI features (more daily chats, diet guidance) can't be used by
//     copying someone's id or patching the app.
// If Firebase Auth isn't enabled yet (or the phone is offline) everything
// keeps working as before: getIdToken() just returns null.

let authMod = null;
try {
  authMod = require("@react-native-firebase/auth").default;
} catch {
  authMod = null;
}

let signingIn = null;

/** Signs in anonymously once (no UI). Resolves the uid, or null. Never throws. */
export function ensureSignedIn() {
  if (!authMod) return Promise.resolve(null);
  try {
    const current = authMod().currentUser;
    if (current) return Promise.resolve(current.uid);
  } catch {
    return Promise.resolve(null);
  }
  if (!signingIn) {
    signingIn = authMod()
      .signInAnonymously()
      .then((cred) => cred?.user?.uid || null)
      .catch((e) => {
        Logger.log("[Auth] anonymous sign-in failed:", String(e?.code || e));
        return null;
      })
      .finally(() => {
        signingIn = null;
      });
  }
  return signingIn;
}

/** The signed-in uid right now (sync), or null. */
export const currentUid = () => {
  try {
    return authMod ? authMod().currentUser?.uid || null : null;
  } catch {
    return null;
  }
};

/** A fresh ID token for the Worker (Firebase caches and refreshes it). */
export async function getIdToken() {
  try {
    if (!authMod) return null;
    const uid = currentUid() || (await ensureSignedIn());
    if (!uid) return null;
    return (await authMod().currentUser?.getIdToken()) || null;
  } catch (e) {
    Logger.log("[Auth] token failed:", String(e?.code || e));
    return null;
  }
}

/** Headers to add to Worker requests: the token when we have one. */
export async function authHeaders() {
  const token = await getIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

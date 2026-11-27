import { RewardedAdManager, RewardedInterstitialAdManager } from "../ads/Admobmanager";

// Plays a rewarded video for an unlock. Tries the rewarded ad first and the
// rewarded-interstitial second (two ad units, so one being empty doesn't
// block the user). If neither is loaded yet, asks both to load and waits a
// few seconds. Resolves { earned } | { earned:false, reason:"no_fill"|"closed" }.

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const managers = () => [RewardedAdManager.getInstance(), RewardedInterstitialAdManager.getInstance()];

/** Warm both units early (e.g. when the unlock sheet opens). */
export const preloadRewarded = () => {
  try {
    managers().forEach((m) => m.load());
  } catch {}
};

export async function showRewardedForUnlock({ timeoutMs = 8000 } = {}) {
  let list;
  try {
    list = managers();
  } catch {
    return { earned: false, reason: "no_fill" };
  }
  list.forEach((m) => m.load());
  const started = Date.now();
  let ready = list.find((m) => m.isLoaded());
  while (!ready && Date.now() - started < timeoutMs) {
    await wait(400);
    ready = list.find((m) => m.isLoaded());
  }
  if (!ready) return { earned: false, reason: "no_fill" };
  const res = await ready.show();
  return res?.earned ? { earned: true } : { earned: false, reason: "closed" };
}

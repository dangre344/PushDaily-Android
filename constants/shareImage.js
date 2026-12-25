import Share from "react-native-share";
import { captureRef } from "react-native-view-shot";

import { Logger } from "./Logger";

const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.pushdaily.homeworkout.fit";

/**
 * Turns a view into a PNG and opens the phone's share sheet with it and a
 * Play Store link. `campaign` lands in the install's utm_campaign. Resolves true
 * when it was shared, false when the user backed out or it failed. Never rejects.
 */
export const shareImage = async (ref, { title, message, campaign }) => {
  try {
    const uri = await captureRef(ref, { format: "png", quality: 1, result: "tmpfile" });
    const tags = encodeURIComponent(`utm_source=app_share&utm_medium=image&utm_campaign=${campaign}`);
    const res = await Share.open({
      title,
      message: `${message}\n${PLAY_STORE_URL}&referrer=${tags}`,
      url: uri.startsWith("file://") ? uri : `file://${uri}`,
      type: "image/png",
      failOnCancel: false,
    });
    return !res?.dismissedAction;
  } catch (e) {
    Logger.log("[Share] dismissed or failed:", String(e));
    return false;
  }
};

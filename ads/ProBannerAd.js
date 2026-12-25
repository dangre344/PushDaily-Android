import { useEffect, useState } from "react";
import { BannerAd as GoogleBannerAd, BannerAdSize } from "react-native-google-mobile-ads";

import { isProActive, onProChange } from "../constants/pro";

/**
 * Drop-in BannerAd that renders nothing for Push Daily Pro members (Pro is
 * ad-free). Same props as react-native-google-mobile-ads' BannerAd.
 */
export function BannerAd(props) {
  const [pro, setPro] = useState(isProActive);
  useEffect(() => onProChange((s) => setPro(!!s.active)), []);
  if (pro) return null;
  return <GoogleBannerAd {...props} />;
}

export { BannerAdSize };

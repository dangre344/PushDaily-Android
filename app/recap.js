import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import RecapStory from "../components/recap/RecapStory";
import { trackEvent } from "../constants/mixpanel";
import { loadRecap, markRecapSeen } from "../constants/recap";
import { switchToTab } from "../constants/tabNavigation";
import { useUser } from "../constants/UserContext";

/** "Your 2026": opened from the pop-up and the card on the Workouts tab. */
export default function RecapScreen() {
  const { user } = useUser() || {};
  const { source } = useLocalSearchParams();
  const [recap, setRecap] = useState(null);

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/home");
  }, []);

  useEffect(() => {
    let alive = true;
    loadRecap().then((r) => {
      if (!alive) return;
      if (!r) return close(); // out of season, or no workouts this year
      markRecapSeen(r.year); // opened from the card: no pop-up later
      setRecap(r);
      trackEvent("Recap Opened", { source: String(source || "unknown") });
    });
    return () => {
      alive = false;
    };
  }, [close, source]);

  return (
    <View style={{ flex: 1, backgroundColor: "#121318" }}>
      <StatusBar style="light" />
      {recap ? (
        <RecapStory
          recap={recap}
          name={user?.name}
          onClose={close}
          onStart={() => {
            close();
            switchToTab("Workouts");
          }}
        />
      ) : null}
    </View>
  );
}

import { useRoute } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { useEffect } from "react";

import EventScreen from "./EventScreen";

/**
 * The Event tab: the push-up challenge, shown straight away. The daily quiz
 * has its own screen (/quiz/play), reached from the quiz card on this screen;
 * notifications and links that ask for it with
 * navigate("Event", { segment: "quiz" }) are forwarded there, so Back lands
 * on the challenge.
 */
export default function EventHub() {
  const route = useRoute();
  const router = useRouter();
  const asked = route.params?.segment;
  const askedAt = route.params?.at;

  useEffect(() => {
    if (asked === "quiz") router.push("/quiz/play");
  }, [asked, askedAt, router]);

  return <EventScreen />;
}

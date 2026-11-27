import { useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors } from "../../constants/colors";
import { switchToTab } from "../../constants/tabNavigation";
import QuizScreen from "./QuizScreen";

/** The daily fitness quiz as its own screen, opened from the Event tab. */
export default function QuizPlayScreen() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right", "bottom"]}>
      <QuizScreen
        onBack={close}
        onAllDone={() => {
          close();
          switchToTab("Event", { segment: "pushup" });
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
});

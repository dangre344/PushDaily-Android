import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet } from "react-native";

import { colors } from "../../constants/colors";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);

/** Round back arrow for the quiz screen header. Renders nothing without onPress. */
export default function EventBack({ onPress, style }) {
  if (!onPress) return null;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => [styles.btn, pressed && { opacity: 0.7 }, style]}
      accessibilityRole="button"
      accessibilityLabel="Back"
    >
      <Ionicons name="arrow-back" size={ms(19)} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: ms(36),
    height: ms(36),
    borderRadius: ms(18),
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.hairline,
  },
});

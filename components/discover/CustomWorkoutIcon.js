import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import { DEFAULT_LOGO, iconMeta } from "../../constants/customWorkouts";

/** The icon of a custom workout: the app logo by default, or a coloured glyph. */
export default function CustomWorkoutIcon({ icon = "logo", size = 40 }) {
  const meta = iconMeta(icon);
  const radius = size * 0.28;
  if (meta.id === "logo") {
    return (
      <View style={[styles.box, { width: size, height: size, borderRadius: radius }]}>
        <Image source={DEFAULT_LOGO} style={StyleSheet.absoluteFill} contentFit="cover" />
      </View>
    );
  }
  return (
    <View
      style={[
        styles.box,
        { width: size, height: size, borderRadius: radius, backgroundColor: meta.color + "22" },
      ]}
    >
      <Ionicons name={meta.id} size={size * 0.52} color={meta.color} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden", alignItems: "center", justifyContent: "center" },
});

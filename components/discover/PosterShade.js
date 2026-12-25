import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet } from "react-native";

/**
 * A light shade over Discover poster photos: barely there at the top, a soft
 * darkening at the bottom, so bright white-room photos don't glare but the
 * picture still reads clearly.
 */
export default function PosterShade() {
  return (
    <LinearGradient
      pointerEvents="none"
      colors={["rgba(0,0,0,0.04)", "rgba(0,0,0,0.06)", "rgba(0,0,0,0.26)"]}
      locations={[0, 0.5, 1]}
      style={StyleSheet.absoluteFill}
    />
  );
}

/** Card shadow shared by the Discover rows and the "See all" grid. */
export const posterShadow = {
  shadowColor: "#000",
  shadowOpacity: 0.14,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 4 },
  elevation: 4,
};

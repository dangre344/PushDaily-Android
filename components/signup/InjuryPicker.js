import { useEffect, useRef } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../../constants/colors";
import { selectionHaptic } from "../../constants/haptics";
import { INJURIES } from "../../constants/injuries";
import { scaling } from "../../constants/useScaling";

const ms = (n) => scaling().moderateScale(n);

/**
 * Staggered chip cloud: chips size to their label and wrap, so rows don't line
 * up like a grid, and they pop in one after another. "No injuries" is
 * preselected; tapping it clears the rest, tapping any body part clears it.
 */
export default function InjuryPicker({ value, onChange }) {
  const selected = Array.isArray(value) && value.length ? value : ["none"];
  const anims = useRef(INJURIES.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.stagger(
      45,
      anims.map((a) => Animated.spring(a, { toValue: 1, friction: 6, useNativeDriver: true })),
    ).start();
  }, [anims]);

  const toggle = (id) => {
    selectionHaptic();
    if (id === "none") return onChange(["none"]);
    const real = selected.filter((x) => x !== "none");
    const next = real.includes(id) ? real.filter((x) => x !== id) : [...real, id];
    onChange(next.length ? next : ["none"]);
  };

  return (
    <View style={styles.wrap}>
      {INJURIES.map((item, i) => {
        const active = selected.includes(item.id);
        return (
          <Animated.View
            key={item.id}
            style={{
              opacity: anims[i],
              transform: [{ scale: anims[i].interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
            }}
          >
            <Pressable
              onPress={() => toggle(item.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active }}
              accessibilityLabel={item.label}
              style={[
                styles.chip,
                item.id === "none" && styles.chipWide,
                active && { backgroundColor: item.color, borderColor: item.color },
              ]}
            >
              {active ? <Ionicons name="checkmark-circle" size={ms(16)} color="#FFFFFF" /> : null}
              <Text style={[styles.label, active && styles.labelActive]}>{item.label}</Text>
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "center", marginTop: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
  },
  chipWide: { paddingHorizontal: 18 },
  logo: { width: ms(30), height: ms(30), borderRadius: ms(15), alignItems: "center", justifyContent: "center" },
  emoji: { fontSize: ms(16) },
  label: { fontFamily: "OpenSans_600SemiBold", fontSize: ms(13), color: colors.text },
  labelActive: { color: "#FFFFFF" },
});

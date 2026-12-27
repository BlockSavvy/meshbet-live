import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Colors } from "@/constants/Colors";

interface ScanRadarProps {
  scanning: boolean;
  size?: number;
  accent?: string;
}

export function ScanRadar({ scanning, size = 280, accent = Colors.primary }: ScanRadarProps) {
  const rotation = useSharedValue(0);
  const pulse = useSharedValue(0);
  const glow = useSharedValue(0.35);
  const center = size / 2;

  useEffect(() => {
    cancelAnimation(rotation);
    cancelAnimation(pulse);
    cancelAnimation(glow);

    if (!scanning) {
      rotation.value = 0;
      pulse.value = 0;
      glow.value = 0.2;
      return;
    }

    rotation.value = 0;
    pulse.value = 0;
    glow.value = 0.35;
    rotation.value = withRepeat(
      withTiming(360, { duration: 2200, easing: Easing.linear }),
      -1,
      false
    );
    pulse.value = withRepeat(
      withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }),
      -1,
      false
    );
    glow.value = withRepeat(
      withTiming(0.85, { duration: 1400, easing: Easing.inOut(Easing.quad) }),
      -1,
      true
    );

    return () => {
      cancelAnimation(rotation);
      cancelAnimation(pulse);
      cancelAnimation(glow);
    };
  }, [scanning, rotation, pulse, glow]);

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - pulse.value),
    transform: [{ scale: 0.35 + pulse.value * 0.65 }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: scanning ? glow.value : 0.18,
  }));

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: size * 0.92,
            height: size * 0.92,
            borderRadius: (size * 0.92) / 2,
            backgroundColor: `${accent}14`,
            shadowColor: accent,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.55,
            shadowRadius: 24,
          },
          glowStyle,
        ]}
      />

      {[1, 0.66, 0.33].map((scale) => (
        <View
          key={scale}
          style={{
            position: "absolute",
            width: size * scale,
            height: size * scale,
            borderRadius: (size * scale) / 2,
            borderWidth: 1,
            borderColor: `${accent}30`,
          }}
        />
      ))}

      {scanning && (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth: 2,
              borderColor: accent,
            },
            pulseStyle,
          ]}
        />
      )}

      {scanning && (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: size,
              height: size,
              alignItems: "center",
              justifyContent: "flex-start",
            },
            sweepStyle,
          ]}
        >
          <View
            style={{
              width: size * 0.42,
              height: center,
              backgroundColor: `${accent}22`,
              borderTopRightRadius: size,
              transform: [{ translateX: size * 0.12 }],
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 0,
              width: 2,
              height: center,
              backgroundColor: accent,
              opacity: 0.95,
            }}
          />
        </Animated.View>
      )}

      <View
        style={{
          width: 16,
          height: 16,
          borderRadius: 8,
          backgroundColor: scanning ? accent : Colors.mutedForeground,
          shadowColor: accent,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: scanning ? 0.9 : 0,
          shadowRadius: 10,
        }}
      />
    </View>
  );
}

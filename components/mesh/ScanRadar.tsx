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
  const center = size / 2;

  useEffect(() => {
    cancelAnimation(rotation);
    cancelAnimation(pulse);

    if (!scanning) {
      rotation.value = 0;
      pulse.value = 0;
      return;
    }

    rotation.value = 0;
    pulse.value = 0;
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

    return () => {
      cancelAnimation(rotation);
      cancelAnimation(pulse);
    };
  }, [scanning, rotation, pulse]);

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - pulse.value),
    transform: [{ scale: 0.35 + pulse.value * 0.65 }],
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
              width: 2,
              height: center,
              backgroundColor: accent,
              opacity: 0.9,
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
        }}
      />
    </View>
  );
}

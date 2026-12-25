import { View, Text } from "react-native";
import { getAvatarColor, getAvatarInitials } from "@/lib/avatar";

interface LocalAvatarProps {
  name: string;
  size?: number;
}

export function LocalAvatar({ name, size = 88 }: LocalAvatarProps) {
  const initials = getAvatarInitials(name);
  const backgroundColor = getAvatarColor(name);

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${name} avatar`}
      className="items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        backgroundColor,
      }}
    >
      <Text
        className="font-bold"
        style={{
          color: "#0a0a0a",
          fontSize: Math.round(size * 0.36),
        }}
      >
        {initials}
      </Text>
    </View>
  );
}

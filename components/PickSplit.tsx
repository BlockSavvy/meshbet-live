import { View, Text } from "react-native";
import { Colors } from "@/constants/Colors";
import type { PickSplit as PickSplitValue } from "@/lib/protocol/pickProtocol";

export function PickSplitBar({
  split,
  compact = false,
}: {
  split: PickSplitValue[];
  compact?: boolean;
}) {
  const total = split.reduce((sum, item) => sum + item.count, 0);

  if (total === 0) {
    return (
      <Text style={{ color: Colors.mutedForeground, fontSize: compact ? 10 : 12 }}>
        No fan picks yet
      </Text>
    );
  }

  return (
    <View style={{ gap: compact ? 4 : 6 }}>
      {split.map((item) => (
        <View key={item.selection} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text
              numberOfLines={1}
              style={{ color: Colors.foreground, fontSize: compact ? 11 : 12, fontWeight: "700", flex: 1 }}
            >
              {item.selection}
            </Text>
            <Text style={{ color: Colors.primary, fontSize: compact ? 11 : 12, fontWeight: "800" }}>
              {item.percent}%
            </Text>
          </View>
          <View
            style={{
              height: compact ? 4 : 6,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.08)",
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: `${item.percent}%`,
                height: "100%",
                backgroundColor: Colors.primary,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

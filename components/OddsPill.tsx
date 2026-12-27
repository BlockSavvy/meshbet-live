import { View, Text } from "react-native";
import { Colors } from "@/constants/Colors";
import { formatAmericanOdds, formatImpliedProbability, isUnderdogOdds } from "@/lib/odds";

interface OddsPillProps {
  price: number;
  compact?: boolean;
  showImplied?: boolean;
}

export function OddsPill({ price, compact = false, showImplied = false }: OddsPillProps) {
  const underdog = isUnderdogOdds(price);
  const label = formatAmericanOdds(price);
  const implied = showImplied ? formatImpliedProbability(price) : "";

  return (
    <View
      style={{
        minWidth: compact ? 52 : 60,
        paddingHorizontal: compact ? 8 : 10,
        paddingVertical: compact ? 4 : 6,
        borderRadius: 8,
        alignItems: "center",
        backgroundColor: underdog ? `${Colors.green}18` : "rgba(255,255,255,0.06)",
        borderWidth: 1,
        borderColor: underdog ? `${Colors.green}55` : "rgba(255,255,255,0.12)",
      }}
    >
      <Text
        style={{
          color: underdog ? Colors.green : Colors.foreground,
          fontSize: compact ? 12 : 13,
          fontWeight: "800",
          fontVariant: ["tabular-nums"],
        }}
      >
        {label}
      </Text>
      {implied ? (
        <Text style={{ color: Colors.mutedForeground, fontSize: 9, marginTop: 1 }}>{implied}</Text>
      ) : null}
    </View>
  );
}

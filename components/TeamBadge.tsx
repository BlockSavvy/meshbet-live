import { View, Text } from "react-native";
import { contrastText, withAlpha } from "@/lib/color";
import { lookupTeamBadge, type TeamBadgeSpec } from "@/lib/data/teamBadges";
import { normalizeSportLabel } from "@/lib/sportLabels";

interface TeamBadgeProps {
  name: string;
  sport?: string | null;
  size?: number;
}

export function resolveTeamBadge(name: string, sport?: string | null): TeamBadgeSpec {
  const league = sport ? normalizeSportLabel(sport) : undefined;
  return lookupTeamBadge(name, league === "EVENT" || league === "ALL" ? undefined : league);
}

export function TeamBadge({ name, sport, size = 36 }: TeamBadgeProps) {
  const spec = resolveTeamBadge(name, sport);
  const textColor = contrastText(spec.primary);
  const fontSize = spec.monogram.length >= 4 ? size * 0.26 : size * 0.32;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${spec.name} badge`}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: spec.primary,
        borderWidth: 1.5,
        borderColor: spec.secondary,
        shadowColor: spec.primary,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.55,
        shadowRadius: 6,
      }}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 1,
          left: 1,
          right: 1,
          height: Math.max(6, size * 0.28),
          borderTopLeftRadius: Math.round(size * 0.24),
          borderTopRightRadius: Math.round(size * 0.24),
          backgroundColor: withAlpha(spec.secondary, 0.35),
        }}
      />
      <Text
        style={{
          color: textColor,
          fontSize,
          fontWeight: "800",
          letterSpacing: 0.4,
        }}
      >
        {spec.monogram}
      </Text>
    </View>
  );
}

interface SportPillProps {
  sport?: string | null;
  title?: string | null;
}

export function SportPill({ sport, title }: SportPillProps) {
  const label = normalizeSportLabel(sport, title);
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        backgroundColor: "rgba(0,255,255,0.12)",
        borderWidth: 1,
        borderColor: "rgba(0,255,255,0.35)",
      }}
    >
      <Text
        style={{
          color: "#00FFFF",
          fontSize: 10,
          fontWeight: "800",
          letterSpacing: 1,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

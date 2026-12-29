import { View, Text } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "@/constants/Colors";
import { TeamBadge, SportPill, resolveTeamBadge } from "@/components/TeamBadge";
import { LivePulse } from "@/components/LivePulse";
import { PickSplitBar } from "@/components/PickSplit";
import { formatEventStart } from "@/lib/eventTime";
import { formatEventStatus } from "@/lib/eventStatus";
import { withAlpha } from "@/lib/color";
import type { SportEvent } from "@/lib/services/sportsData";
import type { PickSplit } from "@/lib/protocol/pickProtocol";

interface MatchupHeaderProps {
  event: SportEvent | null;
  peerCount: number;
  pickCount: number;
  split: PickSplit[];
}

export function MatchupHeader({ event, peerCount, pickCount, split }: MatchupHeaderProps) {
  const away = event?.awayTeam ?? "Away";
  const home = event?.homeTeam ?? "Home";
  const awayBadge = resolveTeamBadge(away, event?.sport);
  const homeBadge = resolveTeamBadge(home, event?.sport);
  const start = event ? formatEventStart(event.commenceTime) : null;

  return (
    <View
      style={{
        borderRadius: 20,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.08)",
      }}
    >
      <LinearGradient
        colors={[
          withAlpha(awayBadge.primary, 0.55),
          "#05070A",
          withAlpha(homeBadge.primary, 0.55),
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ padding: 16, gap: 14 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <SportPill sport={event?.sport} title={event?.sportTitle} />
            {event?.isSample ? (
              <Text style={{ color: Colors.yellow, fontSize: 10, fontWeight: "700" }}>SAMPLE</Text>
            ) : null}
          </View>
          {start && event ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: "rgba(0,0,0,0.35)",
              }}
            >
              {start.isLive ? <LivePulse /> : null}
              <Text
                style={{
                  color: start.isLive ? Colors.secondary : Colors.primary,
                  fontSize: 11,
                  fontWeight: "700",
                }}
              >
                {formatEventStatus(event)}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
          <View style={{ flex: 1, alignItems: "center", gap: 8 }}>
            <TeamBadge name={away} sport={event?.sport} size={56} />
            <Text
              style={{
                color: Colors.foreground,
                fontSize: 14,
                fontWeight: "800",
                textAlign: "center",
                minHeight: 36,
              }}
            >
              {away}
            </Text>
            {event?.awayScore != null ? (
              <Text style={{ color: Colors.primary, fontSize: 22, fontWeight: "800" }}>{event.awayScore}</Text>
            ) : null}
          </View>

          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(0,0,0,0.45)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.15)",
              marginTop: 10,
            }}
          >
            <Text style={{ color: Colors.foreground, fontSize: 11, fontWeight: "800" }}>VS</Text>
          </View>

          <View style={{ flex: 1, alignItems: "center", gap: 8 }}>
            <TeamBadge name={home} sport={event?.sport} size={56} />
            <Text
              style={{
                color: Colors.foreground,
                fontSize: 14,
                fontWeight: "800",
                textAlign: "center",
                minHeight: 36,
              }}
            >
              {home}
            </Text>
            {event?.homeScore != null ? (
              <Text style={{ color: Colors.primary, fontSize: 22, fontWeight: "800" }}>{event.homeScore}</Text>
            ) : null}
          </View>
        </View>

        <Text
          style={{
            color: "rgba(250,250,250,0.78)",
            fontSize: 12,
            textAlign: "center",
            lineHeight: 17,
          }}
        >
          Offline Bluetooth mesh room · Chat and free fan picks with nearby friends
        </Text>

        {split.length > 0 ? <PickSplitBar split={split} compact /> : null}

        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.green }} />
            <Text style={{ color: Colors.foreground, fontSize: 12, fontWeight: "700" }}>
              {peerCount} peers
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Ionicons name="flash" size={12} color={Colors.secondary} />
            <Text style={{ color: Colors.green, fontSize: 12, fontWeight: "800" }}>
              {pickCount} fan pick{pickCount === 1 ? "" : "s"}
            </Text>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

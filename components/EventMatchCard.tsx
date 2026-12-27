import { View, Text, Pressable } from "react-native";
import { router } from "expo-router";
import { Colors } from "@/constants/Colors";
import { TeamBadge, SportPill } from "@/components/TeamBadge";
import { OddsPill } from "@/components/OddsPill";
import { LivePulse } from "@/components/LivePulse";
import { formatEventStart } from "@/lib/eventTime";
import { oddsForTeam } from "@/lib/eventOdds";
import type { SportEvent } from "@/lib/services/sportsData";

interface EventMatchCardProps {
  event: SportEvent;
  compact?: boolean;
  showActions?: boolean;
}

function TeamRow({
  event,
  team,
}: {
  event: SportEvent;
  team: string;
}) {
  const price = oddsForTeam(event, team);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <TeamBadge name={team} sport={event.sport} size={34} />
      <Text
        numberOfLines={2}
        style={{
          flex: 1,
          color: Colors.foreground,
          fontSize: 15,
          fontWeight: "700",
          lineHeight: 19,
        }}
      >
        {team}
      </Text>
      {price !== null ? <OddsPill price={price} compact /> : null}
    </View>
  );
}

export function EventMatchCard({ event, compact = false, showActions = true }: EventMatchCardProps) {
  const start = formatEventStart(event.commenceTime);

  return (
    <Pressable
      onPress={() => router.push(`/event/${event.id}`)}
      style={{
        padding: compact ? 14 : 16,
        borderRadius: 16,
        backgroundColor: Colors.card,
        borderWidth: 1,
        borderColor: start.isLive ? `${Colors.secondary}55` : "rgba(255,255,255,0.08)",
        gap: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
          <SportPill sport={event.sport} title={event.sportTitle} />
          {event.isSample ? (
            <Text style={{ color: Colors.yellow, fontSize: 10, fontWeight: "700", letterSpacing: 0.6 }}>
              SAMPLE
            </Text>
          ) : null}
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 999,
            backgroundColor: start.isLive ? `${Colors.secondary}20` : `${Colors.primary}18`,
          }}
        >
          {start.isLive ? <LivePulse /> : null}
          <Text
            style={{
              color: start.isLive ? Colors.secondary : start.startsSoon ? Colors.yellow : Colors.primary,
              fontSize: 11,
              fontWeight: "700",
            }}
          >
            {start.label}
          </Text>
        </View>
      </View>

      <View style={{ gap: 10 }}>
        <TeamRow event={event} team={event.awayTeam} />
        <TeamRow event={event} team={event.homeTeam} />
      </View>

      {showActions ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable
            onPress={() => router.push({ pathname: "/create-bet", params: { eventId: event.id } })}
            style={{
              flex: 1,
              paddingVertical: 8,
              borderRadius: 10,
              alignItems: "center",
              backgroundColor: `${Colors.primary}20`,
            }}
          >
            <Text style={{ color: Colors.primary, fontSize: 11, fontWeight: "800" }}>CREATE BET</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push(`/event/${event.id}`)}
            style={{
              flex: 1,
              paddingVertical: 8,
              borderRadius: 10,
              alignItems: "center",
              backgroundColor: `${Colors.secondary}20`,
            }}
          >
            <Text style={{ color: Colors.secondary, fontSize: 11, fontWeight: "800" }}>JOIN ROOM</Text>
          </Pressable>
        </View>
      ) : null}
    </Pressable>
  );
}

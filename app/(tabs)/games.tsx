import { useCallback, useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Header } from "@/components/layout/Header";
import { Colors } from "@/constants/Colors";
import { GAME_PACK } from "@/lib/games/registry";
import type { Challenge, GameId } from "@/lib/games/types";
import { gamesMeshService } from "@/lib/services/gamesMesh";
import { bitchatService, type BitchatPeer } from "@/lib/services/bitchat";

export default function GamesHubScreen() {
  const [peers, setPeers] = useState<BitchatPeer[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [selectedGame, setSelectedGame] = useState<GameId>("trivia-showdown");

  const refresh = useCallback(async () => {
    await gamesMeshService.initialize();
    setPeers(await gamesMeshService.nearby());
    setChallenges(gamesMeshService.getEngine()?.snapshot().challenges ?? []);
  }, []);

  useEffect(() => {
    void refresh();
    const unsub = gamesMeshService.onChange(() => {
      void refresh();
    });
    const unsubPeer = bitchatService.onPeerConnected(() => {
      void refresh();
    });
    const unsubGone = bitchatService.onPeerDisconnected(() => {
      void refresh();
    });
    return () => {
      unsub();
      unsubPeer();
      unsubGone();
    };
  }, [refresh]);

  const incoming = challenges.filter(
    (challenge) => challenge.status === "pending" && challenge.toId === bitchatService.localPeerId
  );

  const startLocal = async (mode: "pass" | "solo") => {
    const session = await gamesMeshService.startLocal(selectedGame, mode);
    router.push(`/game/${session.id}`);
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <Header title="BETWEEN PLAYS" />
      <ScrollView className="flex-1 px-4 pt-4">
        {incoming.map((challenge) => (
          <View
            key={challenge.id}
            className="p-4 rounded-xl mb-3"
            style={{ backgroundColor: `${Colors.primary}15`, borderWidth: 1, borderColor: `${Colors.primary}40` }}
          >
            <Text className="text-white font-bold">Challenge from {challenge.fromNickname}</Text>
            <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
              {challenge.gameId} · Accept to start instantly
            </Text>
            <View className="flex-row gap-2 mt-3">
              <Pressable
                onPress={async () => {
                  const session = await gamesMeshService.acceptChallenge(challenge.id);
                  if (session) router.push(`/game/${session.id}`);
                }}
                className="flex-1 h-10 rounded-lg items-center justify-center"
                style={{ backgroundColor: Colors.primary }}
              >
                <Text className="font-bold" style={{ color: Colors.primaryForeground }}>Accept</Text>
              </Pressable>
              <Pressable
                onPress={() => void gamesMeshService.declineChallenge(challenge.id)}
                className="w-10 h-10 rounded-lg items-center justify-center"
                style={{ backgroundColor: "rgba(255,255,255,0.08)" }}
              >
                <Ionicons name="close" size={18} color={Colors.foreground} />
              </Pressable>
            </View>
          </View>
        ))}

        <Text className="text-xs mb-3" style={{ color: Colors.mutedForeground }}>
          Extra games for timeouts and halftime. The live event room is still the main loop: free picks, Prop Duel, and Pick'em Blitz.
        </Text>
        <Text className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: Colors.mutedForeground }}>
          More games
        </Text>
        {GAME_PACK.filter((game) => game.id === "trivia-showdown" || game.id === "side-games" || game.id === "chess").map((game) => (
          <Pressable
            key={game.id}
            onPress={() => setSelectedGame(game.id)}
            className="p-4 rounded-xl mb-3"
            style={{
              backgroundColor: Colors.card,
              borderWidth: 1,
              borderColor: selectedGame === game.id ? Colors.primary : "rgba(255,255,255,0.08)",
            }}
          >
            <Text className="text-white font-bold">{game.name}</Text>
            <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>{game.blurb}</Text>
          </Pressable>
        ))}

        <View className="flex-row gap-2 mb-6">
          <Pressable
            onPress={() => void startLocal("pass")}
            className="flex-1 h-12 rounded-xl items-center justify-center"
            style={{ backgroundColor: Colors.primary }}
          >
            <Text className="font-bold" style={{ color: Colors.primaryForeground }}>Pass & play</Text>
          </Pressable>
          <Pressable
            onPress={() => void startLocal("solo")}
            className="flex-1 h-12 rounded-xl items-center justify-center"
            style={{ backgroundColor: Colors.secondary }}
          >
            <Text className="font-bold" style={{ color: Colors.secondaryForeground }}>Solo / bot</Text>
          </Pressable>
        </View>

        <Text className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: Colors.mutedForeground }}>
          Nearby ({peers.length} connected)
        </Text>
        {peers.length === 0 ? (
          <View className="p-4 rounded-xl mb-6" style={{ backgroundColor: Colors.card }}>
            <Text style={{ color: Colors.mutedForeground }}>
              Nearby phones appear here automatically when Bluetooth Mesh is connected. Use Pass & play or Solo / bot on one device.
            </Text>
          </View>
        ) : (
          peers.map((peer) => (
            <Pressable
              key={peer.peerID}
              onPress={() => void gamesMeshService.challengePeer(selectedGame, peer)}
              className="p-4 rounded-xl mb-3 flex-row justify-between items-center"
              style={{ backgroundColor: Colors.card }}
            >
              <View>
                <Text className="text-white font-bold">{peer.nickname}</Text>
                <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Challenge nearby</Text>
              </View>
              <Ionicons name="flash" size={18} color={Colors.primary} />
            </Pressable>
          ))
        )}

        <Pressable onPress={() => router.push("/(tabs)/events")} className="mb-3">
          <Text style={{ color: Colors.primary }}>Back to live events →</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/(tabs)/picks")} className="mb-8">
          <Text style={{ color: Colors.primary }}>Open picks leaderboard →</Text>
        </Pressable>
        <View className="h-16" />
      </ScrollView>
    </SafeAreaView>
  );
}

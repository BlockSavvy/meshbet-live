import { useState, useEffect, useCallback } from "react";
import { View, Text, Pressable, ScrollView, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Header } from "@/components/layout/Header";
import { Colors } from "@/constants/Colors";
import { picksService, type FanPick, type LeaderboardRow } from "@/lib/services/picks";
import { POINTS_PER_CORRECT_PICK } from "@/lib/protocol/pickProtocol";

export default function PicksScreen() {
  const [stats, setStats] = useState({ points: 0, streak: 0, picks: 0, correct: 0 });
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [recent, setRecent] = useState<Array<FanPick & { correct: boolean; points: number }>>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    await picksService.initialize();
    setStats(picksService.getMyStats());
    setLeaderboard(picksService.getLeaderboard());
    setRecent(picksService.getRecentScored().slice().reverse().slice(0, 20));
  }, []);

  useEffect(() => {
    loadData();
    const unsub = picksService.onUpdate(() => {
      void loadData();
    });
    return () => unsub();
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <Header title="PICKS" />

      <ScrollView
        className="flex-1 px-4 pt-6"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
      >
        <View
          className="rounded-2xl p-5 overflow-hidden"
          style={{
            backgroundColor: Colors.card,
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.1)",
          }}
        >
          <Text className="text-xs uppercase tracking-widest mb-1" style={{ color: Colors.mutedForeground }}>
            Points
          </Text>
          <Text className="text-3xl font-bold font-mono text-white">{stats.points}</Text>
          <Text className="text-xs mt-2" style={{ color: Colors.mutedForeground }}>
            Free fan picks scored with points and streaks. Correct picks earn {POINTS_PER_CORRECT_PICK} points.
          </Text>

          <View className="flex-row gap-3 mt-4">
            <View className="flex-1 p-3 rounded-xl" style={{ backgroundColor: `${Colors.green}15` }}>
              <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Streak</Text>
              <Text className="text-xl font-bold" style={{ color: Colors.green }}>{stats.streak}</Text>
            </View>
            <View className="flex-1 p-3 rounded-xl" style={{ backgroundColor: `${Colors.primary}15` }}>
              <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Correct</Text>
              <Text className="text-xl font-bold" style={{ color: Colors.primary }}>{stats.correct}</Text>
            </View>
            <View className="flex-1 p-3 rounded-xl" style={{ backgroundColor: "rgba(255,255,255,0.05)" }}>
              <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Picks</Text>
              <Text className="text-xl font-bold text-white">{stats.picks}</Text>
            </View>
          </View>
        </View>

        <View className="mt-6">
          <Text className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: Colors.mutedForeground }}>
            Nearby leaderboard
          </Text>
          {leaderboard.length === 0 ? (
            <View className="p-6 rounded-xl items-center" style={{ backgroundColor: Colors.card }}>
              <Ionicons name="trophy-outline" size={32} color={Colors.mutedForeground} />
              <Text className="text-sm mt-2" style={{ color: Colors.mutedForeground }}>
                No scored picks yet
              </Text>
              <Text className="text-xs mt-1 text-center" style={{ color: Colors.mutedForeground }}>
                Make a free pick, then confirm the result with friends in the event room.
              </Text>
            </View>
          ) : (
            leaderboard.map((row, index) => (
              <View
                key={row.identity}
                className="flex-row justify-between items-center py-3"
                style={{ borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)" }}
              >
                <View className="flex-row items-center gap-3">
                  <Text className="font-mono font-bold" style={{ color: Colors.primary, width: 24 }}>
                    {index + 1}
                  </Text>
                  <View>
                    <Text className="text-sm text-white">{row.nickname}</Text>
                    <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
                      {row.correct}/{row.picks} correct · streak {row.streak}
                    </Text>
                  </View>
                </View>
                <Text className="font-mono font-bold" style={{ color: Colors.green }}>
                  {row.points} pts
                </Text>
              </View>
            ))
          )}
        </View>

        <View className="mt-6">
          <Text className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: Colors.mutedForeground }}>
            Recent scored picks
          </Text>
          {recent.length === 0 ? (
            <View className="p-6 rounded-xl items-center" style={{ backgroundColor: Colors.card }}>
              <Text className="text-sm" style={{ color: Colors.mutedForeground }}>
                Scored picks appear here after a result is confirmed
              </Text>
            </View>
          ) : (
            recent.map((pick) => (
              <View
                key={`${pick.id}-${pick.createdAt}`}
                className="flex-row justify-between items-center py-3"
                style={{ borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)" }}
              >
                <View>
                  <Text className="text-sm text-white">{pick.eventName}</Text>
                  <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
                    {pick.selection} · {formatDate(pick.createdAt)}
                  </Text>
                </View>
                <Text className="font-mono font-bold" style={{ color: pick.correct ? Colors.green : Colors.mutedForeground }}>
                  {pick.correct ? `+${pick.points}` : "0"} pts
                </Text>
              </View>
            ))
          )}
        </View>

        <Pressable
          onPress={() => router.push("/(tabs)/events")}
          className="h-14 rounded-xl items-center justify-center mt-6"
          style={{ backgroundColor: Colors.primary }}
        >
          <Text className="font-bold" style={{ color: Colors.primaryForeground }}>
            Pick a live event
          </Text>
        </Pressable>
        <Pressable onPress={() => router.push("/(tabs)/games")} className="mt-4 mb-2">
          <Text className="text-center text-xs" style={{ color: Colors.mutedForeground }}>
            Between plays: trivia, side games, and chess →
          </Text>
        </Pressable>

        <View className="h-24" />
      </ScrollView>
    </SafeAreaView>
  );
}

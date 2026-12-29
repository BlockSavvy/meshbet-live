import { useState, useEffect, useCallback } from "react";
import { View, Text, TextInput, ScrollView, Pressable, RefreshControl, Platform, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Colors } from "@/constants/Colors";
import { Header } from "@/components/layout/Header";
import { WebHero, WebFeatures, WebPricing } from "@/components/web";
import { picksService, FanPick } from "@/lib/services/picks";
import { bitchatService, BitchatPeer } from "@/lib/services/bitchat";
import { sportsDataService, SportEvent } from "@/lib/services/sportsData";
import { EventMatchCard } from "@/components/EventMatchCard";

export default function HomeScreen() {
  const [myPicks, setMyPicks] = useState<FanPick[]>([]);
  const [meshPeers, setMeshPeers] = useState<BitchatPeer[]>([]);
  const [liveEvents, setLiveEvents] = useState<SportEvent[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const loadData = useCallback(async () => {
    await picksService.initialize();
    setMyPicks(picksService.getMyPicks());

    const peers = await bitchatService.getConnectedPeers();
    setMeshPeers(peers);

    const events = await sportsDataService.getUpcomingEvents("upcoming");
    const ranked = [...events].sort((a, b) => {
      const aLive = new Date(a.commenceTime).getTime() <= Date.now() ? 0 : 1;
      const bLive = new Date(b.commenceTime).getTime() <= Date.now() ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      return new Date(a.commenceTime).getTime() - new Date(b.commenceTime).getTime();
    });
    setLiveEvents(ranked.slice(0, 6));
  }, []);

  useEffect(() => {
    loadData();

    const unsubPicks = picksService.onUpdate(() => {
      setMyPicks(picksService.getMyPicks());
    });

    const unsubPeer = bitchatService.onPeerConnected((peer) => {
      setMeshPeers((prev) => [...prev.filter((p) => p.peerID !== peer.peerID), peer]);
    });

    const unsubPeerDisconnect = bitchatService.onPeerDisconnected((peer) => {
      setMeshPeers((prev) => prev.filter((p) => p.peerID !== peer.peerID));
    });

    return () => {
      unsubPicks();
      unsubPeer();
      unsubPeerDisconnect();
    };
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const { width } = useWindowDimensions();
  const isWeb = Platform.OS === "web";
  const isDesktop = isWeb && width >= 1024;
  const query = searchQuery.trim().toLowerCase();
  const visibleEvents = query
    ? liveEvents.filter((event) =>
        `${event.homeTeam} ${event.awayTeam} ${event.sportTitle}`.toLowerCase().includes(query)
      )
    : liveEvents;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={isDesktop ? [] : ["top"]}>
      {!isDesktop && <Header title="LOBBY" />}

      <ScrollView
        className="flex-1"
        style={{ paddingHorizontal: isDesktop ? 0 : 16 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
      >
        {isDesktop && <WebHero />}
        {isDesktop && <WebFeatures />}
        {isDesktop && <WebPricing />}

        <View style={{ paddingHorizontal: isDesktop ? 48 : 0, maxWidth: isDesktop ? 1400 : undefined, marginHorizontal: isDesktop ? "auto" : 0 }}>
          <View
            className="flex-row items-center h-12 rounded-xl px-3 mb-6"
            style={{
              backgroundColor: "rgba(255,255,255,0.05)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.1)",
              marginTop: isDesktop ? 48 : 16,
            }}
          >
            <Ionicons name="search" size={18} color={Colors.mutedForeground} />
            <TextInput
              placeholder="Find events, teams, fighters..."
              placeholderTextColor={Colors.mutedForeground}
              value={searchQuery}
              onChangeText={setSearchQuery}
              className="flex-1 ml-3 text-sm"
              style={{ color: Colors.foreground }}
            />
          </View>

          <View className="mb-6">
            <View className="flex-row justify-between items-center mb-3">
              <Text className="text-xs font-bold uppercase tracking-widest" style={{ color: Colors.mutedForeground }}>
                {liveEvents.some((event) => new Date(event.commenceTime).getTime() <= Date.now())
                  ? "Live now"
                  : liveEvents.some((event) => event.isSample)
                    ? "Sample Events"
                    : "Upcoming Events"}
              </Text>
              <Pressable onPress={() => router.push("/(tabs)/events")}>
                <Text className="text-xs" style={{ color: Colors.primary }}>
                  See All →
                </Text>
              </Pressable>
            </View>

            {visibleEvents.map((event) => (
              <View key={event.id} className="mb-3">
                <EventMatchCard event={event} />
              </View>
            ))}

            {visibleEvents.length === 0 && (
              <View className="rounded-xl p-6 items-center" style={{ backgroundColor: Colors.card }}>
                <Ionicons name="calendar-outline" size={32} color={Colors.mutedForeground} />
                <Text className="text-sm mt-2" style={{ color: Colors.mutedForeground }}>
                  No upcoming events
                </Text>
              </View>
            )}
          </View>

          {myPicks.length > 0 && (
            <View className="mb-6">
              <View className="flex-row justify-between items-center mb-3">
                <Text className="text-xs font-bold uppercase tracking-widest" style={{ color: Colors.mutedForeground }}>
                  Your Picks ({myPicks.length})
                </Text>
                <Pressable onPress={() => router.push("/(tabs)/picks")}>
                  <Text className="text-xs" style={{ color: Colors.primary }}>
                    Leaderboard →
                  </Text>
                </Pressable>
              </View>

              {myPicks.slice(0, 3).map((pick) => (
                <Pressable
                  key={pick.id}
                  onPress={() => router.push(`/event/${pick.eventId}`)}
                  className="rounded-xl p-4 mb-3"
                  style={{
                    backgroundColor: Colors.card,
                    borderWidth: 1,
                    borderColor: `${Colors.secondary}30`,
                  }}
                >
                  <Text className="text-sm font-bold text-white">{pick.eventName}</Text>
                  <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
                    You picked {pick.selection}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <View className="mb-6">
            <View className="flex-row justify-between items-center mb-3">
              <Text className="text-xs font-bold uppercase tracking-widest" style={{ color: Colors.mutedForeground }}>
                Nearby friends
              </Text>
              <Pressable onPress={() => router.push("/(tabs)/mesh")}>
                <Text className="text-xs" style={{ color: Colors.primary }}>
                  Scan →
                </Text>
              </Pressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="gap-3">
              <Pressable
                onPress={() => router.push("/(tabs)/mesh")}
                className="w-36 h-24 rounded-xl items-center justify-center mr-3"
                style={{
                  backgroundColor: `${Colors.primary}15`,
                  borderWidth: 1,
                  borderColor: `${Colors.primary}50`,
                }}
              >
                <Ionicons name="radio" size={24} color={Colors.primary} />
                <Text className="text-xs font-bold mt-2" style={{ color: Colors.primary }}>
                  Find Peers
                </Text>
              </Pressable>

              {meshPeers.length === 0 ? (
                <View
                  className="w-36 h-24 rounded-xl p-3 justify-center items-center mr-3"
                  style={{
                    backgroundColor: Colors.card,
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.05)",
                  }}
                >
                  <Text className="text-xs text-center" style={{ color: Colors.mutedForeground }}>
                    No peers found.{"\n"}Start scanning!
                  </Text>
                </View>
              ) : (
                meshPeers.map((peer) => (
                  <Pressable
                    key={peer.peerID}
                    className="w-36 h-24 rounded-xl p-3 justify-between mr-3"
                    style={{
                      backgroundColor: Colors.card,
                      borderWidth: 1,
                      borderColor: "rgba(255,255,255,0.05)",
                    }}
                  >
                    <View className="flex-row justify-between">
                      <Text className="text-xs font-bold text-white" numberOfLines={1}>
                        {peer.nickname}
                      </Text>
                      <View className="w-2 h-2 rounded-full" style={{ backgroundColor: Colors.green }} />
                    </View>
                    <View className="flex-row items-center gap-1">
                      <Ionicons name="bluetooth" size={12} color={Colors.mutedForeground} />
                      <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
                        {peer.peerID.slice(-6)}
                      </Text>
                    </View>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>

          <Pressable onPress={() => router.push("/(tabs)/games")} className="mb-4">
            <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
              Between plays: trivia, side games, and chess →
            </Text>
          </Pressable>

          <View className="h-24" />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

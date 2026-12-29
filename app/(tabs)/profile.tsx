import { useEffect, useState, useCallback } from "react";
import { View, Text, Pressable, ScrollView, RefreshControl } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Header } from "@/components/layout/Header";
import { LocalAvatar } from "@/components/LocalAvatar";
import { ProBadge } from "@/components/ProBadge";
import { Colors } from "@/constants/Colors";
import { picksService } from "@/lib/services/picks";
import { bitchatService } from "@/lib/services/bitchat";
import { subscriptionService } from "@/lib/services/subscription";

export default function ProfileScreen() {
  const [username, setUsername] = useState("Anonymous");
  const [meshEnabled, setMeshEnabled] = useState(false);
  const [meshPeerCount, setMeshPeerCount] = useState(0);
  const [stats, setStats] = useState({ points: 0, streak: 0, picks: 0, correct: 0 });
  const [refreshing, setRefreshing] = useState(false);
  const [isPro, setIsPro] = useState(false);

  const loadUserData = useCallback(async () => {
    try {
      const storedUsername = await AsyncStorage.getItem("username");
      const storedMesh = await AsyncStorage.getItem("mesh_enabled");

      if (storedUsername) setUsername(storedUsername);
      if (storedMesh === "true") setMeshEnabled(true);

      const peers = await bitchatService.getConnectedPeers();
      setMeshPeerCount(peers.length);

      await picksService.initialize();
      setStats(picksService.getMyStats());
      setIsPro(subscriptionService.isPro());
    } catch (error) {
      console.log("Error loading user data");
    }
  }, []);

  useEffect(() => {
    loadUserData();

    const unsubPeer = bitchatService.onPeerConnected(() => {
      bitchatService.getConnectedPeers().then((peers) => setMeshPeerCount(peers.length));
    });

    const unsubDisconnect = bitchatService.onPeerDisconnected(() => {
      bitchatService.getConnectedPeers().then((peers) => setMeshPeerCount(peers.length));
    });

    const unsubPicks = picksService.onUpdate(() => {
      setStats(picksService.getMyStats());
    });

    return () => {
      unsubPeer();
      unsubDisconnect();
      unsubPicks();
    };
  }, [loadUserData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadUserData();
    setRefreshing(false);
  }, [loadUserData]);

  const displayStats = [
    { label: "Points", value: stats.points.toString(), icon: "trophy" },
    { label: "Streak", value: stats.streak.toString(), icon: "flame" },
    { label: "Correct", value: stats.picks > 0 ? `${stats.correct}/${stats.picks}` : "—", icon: "checkmark-circle" },
  ];

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <Header title="PROFILE" />

      <ScrollView
        className="flex-1 px-4"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
      >
        <View className="items-center py-6">
          <View
            className="w-24 h-24 rounded-full p-1"
            style={{
              backgroundColor: Colors.primary,
              shadowColor: Colors.primary,
              shadowOffset: { width: 0, height: 0 },
              shadowOpacity: 0.5,
              shadowRadius: 15,
            }}
          >
            <LocalAvatar name={username} size={88} />
            <View
              className="absolute bottom-0 right-0 w-6 h-6 rounded-full items-center justify-center"
              style={{
                backgroundColor: meshPeerCount > 0 ? Colors.green : meshEnabled ? Colors.yellow : Colors.mutedForeground,
                borderWidth: 4,
                borderColor: Colors.background,
              }}
            >
              <Ionicons name="radio" size={10} color="#fff" />
            </View>
          </View>
          <View className="flex-row items-center gap-2 mt-4">
            <Text className="text-2xl font-bold text-white">{username}</Text>
            {isPro && <ProBadge size="medium" />}
          </View>

          <View
            className="flex-row items-center gap-2 mt-3 px-3 py-1.5 rounded-full"
            style={{
              backgroundColor: meshPeerCount > 0
                ? `${Colors.green}15`
                : meshEnabled
                  ? `${Colors.yellow}15`
                  : `${Colors.mutedForeground}15`,
              borderWidth: 1,
              borderColor: meshPeerCount > 0
                ? `${Colors.green}30`
                : meshEnabled
                  ? `${Colors.yellow}30`
                  : `${Colors.mutedForeground}30`,
            }}
          >
            <View
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor: meshPeerCount > 0
                  ? Colors.green
                  : meshEnabled
                    ? Colors.yellow
                    : Colors.mutedForeground,
              }}
            />
            <Text
              className="text-xs font-medium"
              style={{
                color: meshPeerCount > 0
                  ? Colors.green
                  : meshEnabled
                    ? Colors.yellow
                    : Colors.mutedForeground,
              }}
            >
              {meshPeerCount > 0
                ? `${meshPeerCount} Peer${meshPeerCount > 1 ? "s" : ""} Connected`
                : meshEnabled
                  ? "Mesh Enabled"
                  : "Mesh Offline"}
            </Text>
          </View>
        </View>

        <View className="flex-row gap-3 mb-6">
          {displayStats.map((stat, index) => (
            <View
              key={index}
              className="flex-1 p-4 rounded-xl items-center"
              style={{
                backgroundColor: Colors.card,
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.1)",
              }}
            >
              <Ionicons name={stat.icon as any} size={20} color={Colors.primary} />
              <Text className="text-lg font-bold text-white mt-2">{stat.value}</Text>
              <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
                {stat.label}
              </Text>
            </View>
          ))}
        </View>

        <View
          className="mb-4 p-4 rounded-xl"
          style={{
            backgroundColor: `${Colors.primary}10`,
            borderWidth: 1,
            borderColor: `${Colors.primary}30`,
          }}
        >
          <Text className="text-sm font-semibold" style={{ color: Colors.primary }}>
            Free fan picks
          </Text>
          <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
            MeshBet Live is free. Picks are scored with points and streaks only.
          </Text>
        </View>

        <View className="mb-6">
          {[
            { icon: "trophy", label: "Picks & Leaderboard", route: "/(tabs)/picks" },
            { icon: "game-controller", label: "Between plays", route: "/(tabs)/games" },
            { icon: "settings", label: "Settings", route: "/settings" },
            { icon: "shield-checkmark", label: "Safety", route: "/settings" },
            { icon: "help-circle", label: "Help & Support", route: "/settings" },
          ].map((item, i) => (
            <Pressable
              key={i}
              onPress={() => router.push(item.route as any)}
              className="flex-row items-center justify-between py-4"
              style={{
                borderBottomWidth: 1,
                borderBottomColor: "rgba(255,255,255,0.05)",
              }}
            >
              <View className="flex-row items-center gap-3">
                <View
                  className="w-10 h-10 rounded-full items-center justify-center"
                  style={{ backgroundColor: "rgba(255,255,255,0.05)" }}
                >
                  <Ionicons name={item.icon as any} size={20} color={Colors.foreground} />
                </View>
                <Text className="text-base font-medium text-white">{item.label}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={Colors.mutedForeground} />
            </Pressable>
          ))}
        </View>

        <Text className="text-center text-xs mb-8" style={{ color: Colors.mutedForeground }}>
          MeshBet Live v{Constants.expoConfig?.version ?? "1.0.0"}
        </Text>

        <View className="h-24" />
      </ScrollView>
    </SafeAreaView>
  );
}

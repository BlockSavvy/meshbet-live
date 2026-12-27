import { View, Text, Pressable, Platform } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Header } from "@/components/layout/Header";
import { Colors } from "@/constants/Colors";
import { ScanRadar } from "@/components/mesh/ScanRadar";
import { usePeerScan } from "@/lib/hooks/usePeerScan";

export default function MeshScanScreen() {
  const { scanning, peers, title, subtitle, stop, rescan } = usePeerScan({ autoStart: true });

  const convertRssiToStrength = (rssi?: number): number => {
    if (!rssi) return 70;
    const minRssi = -100;
    const maxRssi = -30;
    const strength = ((rssi - minRssi) / (maxRssi - minRssi)) * 100;
    return Math.min(100, Math.max(0, Math.round(strength)));
  };

  const getStrengthColor = (strength: number) => {
    if (strength > 70) return Colors.green;
    if (strength > 40) return Colors.yellow;
    return "#ef4444";
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <Header title="MESH SCANNER" showBack />

      <View className="flex-1 px-6">
        {Platform.OS === 'web' && (
          <View className="mx-4 mb-4 px-4 py-2 rounded-lg" style={{ backgroundColor: `${Colors.yellow}20` }}>
            <Text className="text-xs text-center" style={{ color: Colors.yellow }}>
              Web Preview Mode - Real Bluetooth requires native build
            </Text>
          </View>
        )}

        <View className="items-center py-10">
          <ScanRadar scanning={scanning} size={256} />
        </View>

        <View className="items-center mb-8">
          <Text className="text-xl font-bold text-white">{title}</Text>
          <Text className="text-sm mt-1 text-center" style={{ color: Colors.mutedForeground }}>
            {subtitle}
          </Text>
          {scanning ? (
            <Text className="text-xs mt-2 text-center" style={{ color: Colors.primary }}>
              Keep MeshBet open on both phones within 30 ft
            </Text>
          ) : null}
        </View>

        <View className="flex-1">
          {peers.map((peer) => {
            const strength = convertRssiToStrength(peer.rssi);
            return (
              <Pressable
                key={peer.peerID}
                onPress={() => router.push(`/event/${peer.peerID}`)}
                className="flex-row items-center p-4 rounded-xl mb-3"
                style={{
                  backgroundColor: Colors.card,
                  borderWidth: 1,
                  borderColor: `${getStrengthColor(strength)}30`,
                }}
              >
                <View
                  className="w-10 h-10 rounded-full items-center justify-center mr-3"
                  style={{
                    backgroundColor: `${getStrengthColor(strength)}20`,
                  }}
                >
                  <Ionicons
                    name="radio"
                    size={20}
                    color={getStrengthColor(strength)}
                  />
                </View>
                <View className="flex-1">
                  <Text className="font-bold text-white">{peer.nickname}</Text>
                  <View className="flex-row items-center gap-2 mt-1">
                    <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
                      {peer.peerID.slice(0, 12)}...
                    </Text>
                    <Text style={{ color: Colors.mutedForeground }}>•</Text>
                    <Text
                      className="text-xs"
                      style={{ color: getStrengthColor(strength) }}
                    >
                      {strength}% signal
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={20} color={Colors.mutedForeground} />
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => {
            if (scanning) {
              stop();
              return;
            }
            void rescan();
          }}
          className="h-14 rounded-xl items-center justify-center mb-6"
          style={{
            backgroundColor: scanning ? Colors.card : Colors.primary,
            borderWidth: scanning ? 1 : 0,
            borderColor: Colors.primary,
            shadowColor: Colors.primary,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: scanning ? 0 : 0.4,
            shadowRadius: 15,
          }}
        >
          <Text
            className="font-bold text-lg"
            style={{ color: scanning ? Colors.primary : Colors.primaryForeground }}
          >
            {scanning ? "Stop" : "Scan Again"}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

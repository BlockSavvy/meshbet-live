import { View, Text, Pressable, ScrollView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "@/constants/Colors";
import { Header } from "@/components/layout/Header";
import { ScanRadar } from "@/components/mesh/ScanRadar";
import { usePeerScan } from "@/lib/hooks/usePeerScan";

const RADAR_SIZE = 280;

export default function MeshTab() {
  const { scanning, peers, title, subtitle, start, stop, rescan, snapshot } = usePeerScan();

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

  const actionLabel = scanning ? "Stop" : snapshot.phase === "idle" ? "Start Scan" : "Scan Again";

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <Header title="MESH NETWORK" />

      <ScrollView className="flex-1 px-6">
        <View className="items-center py-6">
          {Platform.OS === 'web' && (
            <View className="mb-4 px-4 py-2 rounded-lg" style={{ backgroundColor: `${Colors.yellow}20` }}>
              <Text className="text-xs text-center" style={{ color: Colors.yellow }}>
                Web Preview Mode - Real Bluetooth requires native build
              </Text>
            </View>
          )}

          <ScanRadar scanning={scanning} size={RADAR_SIZE} />

          <Text className="text-lg font-bold mt-4" style={{ color: Colors.foreground }}>
            {snapshot.phase === "idle" && !scanning ? "Mesh Scanner" : title}
          </Text>
          <Text className="text-sm mt-1 text-center" style={{ color: Colors.mutedForeground }}>
            {snapshot.phase === "idle" && !scanning ? "Discover nearby mesh networks" : subtitle}
          </Text>
          {scanning ? (
            <Text className="text-xs mt-2 text-center" style={{ color: Colors.primary }}>
              Keep MeshBet open on both phones within 30 ft
            </Text>
          ) : null}

          <Pressable
            onPress={() => {
              if (scanning) {
                stop();
                return;
              }
              if (snapshot.phase === "idle") {
                void start();
                return;
              }
              void rescan();
            }}
            className="mt-6 px-8 py-3 rounded-xl"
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
              className="font-bold"
              style={{ color: scanning ? Colors.primary : Colors.primaryForeground }}
            >
              {actionLabel}
            </Text>
          </Pressable>
        </View>

        {peers.length > 0 && (
          <View className="mt-4">
            <Text className="text-sm font-bold mb-3" style={{ color: Colors.foreground }}>
              NEARBY NODES ({peers.length})
            </Text>
            {peers.map((peer) => {
              const strength = convertRssiToStrength(peer.rssi);
              return (
                <Pressable
                  key={peer.peerID}
                  className="p-4 rounded-xl mb-3"
                  style={{
                    backgroundColor: Colors.card,
                    borderWidth: 1,
                    borderColor: `${getStrengthColor(strength)}30`,
                  }}
                >
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-3">
                      <View
                        className="w-10 h-10 rounded-full items-center justify-center"
                        style={{ backgroundColor: `${getStrengthColor(strength)}20` }}
                      >
                        <Ionicons name="radio" size={20} color={getStrengthColor(strength)} />
                      </View>
                      <View>
                        <Text className="font-bold" style={{ color: Colors.foreground }}>
                          {peer.nickname}
                        </Text>
                        <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
                          {peer.peerID.slice(0, 12)}...
                        </Text>
                      </View>
                    </View>
                    <View className="items-end">
                      <Text className="text-sm font-bold" style={{ color: getStrengthColor(strength) }}>
                        {strength}%
                      </Text>
                      <Text className="text-xs" style={{ color: Colors.mutedForeground }}>signal</Text>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        <View className="h-20" />
      </ScrollView>
    </SafeAreaView>
  );
}

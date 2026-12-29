import { useEffect, useState } from "react";
import { View, Text } from "react-native";
import { Colors } from "@/constants/Colors";
import { bitchatService } from "@/lib/services/bitchat";

export function MeshStatusPill() {
  const [peers, setPeers] = useState(bitchatService.connectedPeers.length);
  const [running, setRunning] = useState(bitchatService.running);

  useEffect(() => {
    const refresh = () => {
      setPeers(bitchatService.connectedPeers.length);
      setRunning(bitchatService.running);
    };
    const unsubPeer = bitchatService.onPeerConnected(refresh);
    const unsubGone = bitchatService.onPeerDisconnected(refresh);
    const unsubStatus = bitchatService.onStatusChange(refresh);
    refresh();
    return () => {
      unsubPeer();
      unsubGone();
      unsubStatus();
    };
  }, []);

  const connected = running && peers > 0;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: connected ? `${Colors.green}20` : "rgba(255,255,255,0.06)",
        borderWidth: 1,
        borderColor: connected ? `${Colors.green}55` : "rgba(255,255,255,0.12)",
      }}
    >
      <View
        style={{
          width: 7,
          height: 7,
          borderRadius: 4,
          backgroundColor: connected ? Colors.green : Colors.mutedForeground,
        }}
      />
      <Text style={{ color: connected ? Colors.green : Colors.mutedForeground, fontSize: 10, fontWeight: "800" }}>
        Bluetooth Mesh{connected ? ` · ${peers}` : ""}
      </Text>
    </View>
  );
}

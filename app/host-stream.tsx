import { View, Text, Pressable } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Header } from "@/components/layout/Header";
import { Colors } from "@/constants/Colors";

export default function HostStreamScreen() {
  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <Header title="STREAMING" showBack />
      <View className="flex-1 items-center justify-center px-8">
        <View
          className="w-20 h-20 rounded-full items-center justify-center mb-6"
          style={{ backgroundColor: `${Colors.secondary}20` }}
        >
          <Ionicons name="videocam-off" size={36} color={Colors.secondary} />
        </View>
        <Text className="text-2xl font-bold text-white text-center mb-3">
          Streaming is not in this beta
        </Text>
        <Text className="text-center leading-6 mb-8" style={{ color: Colors.mutedForeground }}>
          MeshBet Live v1 is an offline viewing-party app for mesh chat and play-chip predictions.
          Peer-to-peer video is not available yet, so this screen does not start a broadcast.
        </Text>
        <Pressable
          onPress={() => router.back()}
          className="h-14 px-8 rounded-xl items-center justify-center"
          style={{ backgroundColor: Colors.primary }}
        >
          <Text className="font-bold" style={{ color: Colors.primaryForeground }}>
            Back
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

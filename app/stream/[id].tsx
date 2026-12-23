import { View, Text, Pressable } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "@/constants/Colors";

export default function StreamPlayerScreen() {
  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <View className="flex-1 items-center justify-center px-8">
        <Ionicons name="videocam-off" size={48} color={Colors.mutedForeground} />
        <Text className="text-2xl font-bold text-white text-center mt-4 mb-3">
          No video stream
        </Text>
        <Text className="text-center leading-6 mb-8" style={{ color: Colors.mutedForeground }}>
          This beta does not send or receive live video. Use the event room for mesh chat and play-chip predictions.
        </Text>
        <Pressable
          onPress={() => router.back()}
          className="h-14 px-8 rounded-xl items-center justify-center"
          style={{ backgroundColor: Colors.primary }}
        >
          <Text className="font-bold" style={{ color: Colors.primaryForeground }}>
            Back to room
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

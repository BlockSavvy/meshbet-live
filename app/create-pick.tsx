import { useState, useEffect } from "react";
import { View, Text, Pressable, ActivityIndicator, ScrollView, Platform } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Header } from "@/components/layout/Header";
import { Colors } from "@/constants/Colors";
import { picksService } from "@/lib/services/picks";
import { sportsDataService, SportEvent } from "@/lib/services/sportsData";
import { formatEventStart } from "@/lib/eventTime";
import { normalizeSportLabel } from "@/lib/sportLabels";
import { TeamBadge } from "@/components/TeamBadge";

export default function CreatePickScreen() {
  const params = useLocalSearchParams<{ eventId?: string }>();
  const [events, setEvents] = useState<SportEvent[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<SportEvent | null>(null);
  const [selection, setSelection] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const loadEvents = async () => {
      const data = await sportsDataService.getUpcomingEvents("upcoming");
      setEvents(data);
      if (params.eventId) {
        const event = data.find((item) => item.id === params.eventId);
        if (event) {
          setSelectedEvent(event);
          setSelection(event.homeTeam);
        }
      }
    };
    void loadEvents();
  }, [params.eventId]);

  const handleCreate = async () => {
    if (!selectedEvent || !selection) return;
    setSaving(true);
    await picksService.initialize();
    const pick = await picksService.castPick({
      eventId: selectedEvent.id,
      eventName: `${selectedEvent.awayTeam} vs ${selectedEvent.homeTeam}`,
      sport: selectedEvent.sport,
      selection,
    });
    setSaving(false);
    if (pick) setDone(true);
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <Header title="NEW PICK" showBack />

      <ScrollView className="flex-1 px-6 py-4">
        {done ? (
          <View className="flex-1 items-center justify-center py-20">
            <Ionicons name="checkmark-circle" size={64} color={Colors.green} />
            <Text className="text-2xl font-bold text-white mt-4 mb-2">Pick saved</Text>
            <Text className="text-center mb-8 max-w-xs" style={{ color: Colors.mutedForeground }}>
              Your free pick is on the nearby leaderboard. After the event, confirm the result with friends to score points.
            </Text>
            <Pressable
              onPress={() => router.back()}
              className="h-14 px-8 rounded-xl items-center justify-center"
              style={{ backgroundColor: Colors.primary }}
            >
              <Text className="font-bold text-lg" style={{ color: Colors.primaryForeground }}>
                Back to Lobby
              </Text>
            </Pressable>
          </View>
        ) : !selectedEvent ? (
          <View className="mb-6">
            <Text className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: Colors.mutedForeground }}>
              Select Event
            </Text>
            {events.slice(0, 8).map((event) => (
              <Pressable
                key={event.id}
                onPress={() => {
                  setSelectedEvent(event);
                  setSelection(event.homeTeam);
                }}
                className="p-4 rounded-xl mb-3"
                style={{ backgroundColor: Colors.card, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" }}
              >
                <View className="flex-row items-center gap-2 mb-2">
                  <TeamBadge name={event.awayTeam} sport={event.sport} size={28} />
                  <TeamBadge name={event.homeTeam} sport={event.sport} size={28} />
                  <Text className="font-bold text-white flex-1">
                    {event.awayTeam} vs {event.homeTeam}
                  </Text>
                </View>
                <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
                  {normalizeSportLabel(event.sport, event.sportTitle)} • {formatEventStart(event.commenceTime).label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <>
            <View
              className="p-4 rounded-xl mb-6"
              style={{ backgroundColor: `${Colors.primary}15`, borderWidth: 1, borderColor: `${Colors.primary}30` }}
            >
              <Text className="font-bold text-white">
                {selectedEvent.awayTeam} vs {selectedEvent.homeTeam}
              </Text>
              <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
                {normalizeSportLabel(selectedEvent.sport, selectedEvent.sportTitle)} • {formatEventStart(selectedEvent.commenceTime).label}
              </Text>
            </View>

            <Text className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: Colors.mutedForeground }}>
              Your Pick
            </Text>
            <View className="flex-row gap-3 mb-6">
              {[selectedEvent.awayTeam, selectedEvent.homeTeam].map((team) => (
                <Pressable
                  key={team}
                  onPress={() => setSelection(team)}
                  className="flex-1 h-14 rounded-xl items-center justify-center"
                  style={{
                    backgroundColor: selection === team ? Colors.primary : Colors.card,
                    borderWidth: 1,
                    borderColor: selection === team ? Colors.primary : "rgba(255,255,255,0.1)",
                  }}
                >
                  <Text
                    className="font-bold text-sm"
                    style={{ color: selection === team ? Colors.primaryForeground : Colors.foreground }}
                    numberOfLines={2}
                  >
                    {team}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text className="text-xs mb-6" style={{ color: Colors.mutedForeground }}>
              Free pick'em. No entry, no balance, and no prize. Correct picks earn points on the room leaderboard.
            </Text>

            {Platform.OS === "web" && (
              <View className="p-3 rounded-xl mb-4" style={{ backgroundColor: `${Colors.yellow}15` }}>
                <Text className="text-xs text-center" style={{ color: Colors.yellow }}>
                  Web Preview: Pick will be saved locally. Nearby sync requires a native build.
                </Text>
              </View>
            )}

            <Pressable
              onPress={handleCreate}
              disabled={saving || !selection}
              className="h-14 rounded-xl items-center justify-center flex-row"
              style={{ backgroundColor: saving || !selection ? Colors.muted : Colors.primary }}
            >
              {saving ? (
                <ActivityIndicator color={Colors.foreground} />
              ) : (
                <Text className="font-bold text-lg" style={{ color: Colors.primaryForeground }}>
                  Save Pick
                </Text>
              )}
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

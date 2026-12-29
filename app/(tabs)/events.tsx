import { useState, useEffect, useCallback } from "react";
import { View, Text, ScrollView, Pressable, RefreshControl, Platform, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Header } from "@/components/layout/Header";
import { Colors } from "@/constants/Colors";
import { EventMatchCard } from "@/components/EventMatchCard";
import { sportsDataService, SportEvent } from "@/lib/services/sportsData";
import { normalizeSportLabel, sportFilterSortValue } from "@/lib/sportLabels";

export default function EventsScreen() {
  const [events, setEvents] = useState<SportEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedSport, setSelectedSport] = useState<string>('all');

  const fetchEvents = useCallback(async () => {
    try {
      const data = await sportsDataService.getUpcomingEvents('upcoming');
      setEvents(data);
    } catch (error) {
      console.error('Failed to fetch events:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchEvents();
  }, [fetchEvents]);

  const filteredEvents = (selectedSport === 'all'
    ? events
    : events.filter(e => e.sport === selectedSport)
  ).slice().sort((a, b) => {
    const aLive = new Date(a.commenceTime).getTime() <= Date.now() ? 0 : 1;
    const bLive = new Date(b.commenceTime).getTime() <= Date.now() ? 0 : 1;
    if (aLive !== bLive) return aLive - bLive;
    return new Date(a.commenceTime).getTime() - new Date(b.commenceTime).getTime();
  });

  const { width } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const isDesktop = isWeb && width >= 1024;
  const isWide = isWeb && width >= 1440;
  const gridColumns = isWide ? 3 : isDesktop ? 2 : 1;

  const sports = ['all', ...Array.from(new Set(events.map(e => e.sport)))].sort(
    (a, b) => sportFilterSortValue(a) - sportFilterSortValue(b)
  );

  return (
    <SafeAreaView className="flex-1 bg-background" edges={isDesktop ? [] : ["top"]}>
      {!isDesktop && <Header title="LIVE EVENTS" />}
      {sportsDataService.usingSampleData() && (
        <View className="mx-4 mb-2 p-3 rounded-xl" style={{ backgroundColor: `${Colors.yellow}15` }}>
          <Text className="text-xs text-center" style={{ color: Colors.yellow }}>
            Showing sample events. Live schedules appear when EXPO_PUBLIC_ODDS_API_KEY is set.
          </Text>
        </View>
      )}

      {isDesktop && (
        <View style={{ paddingHorizontal: 48, paddingTop: 32, paddingBottom: 16 }}>
          <Text style={{ fontSize: 32, fontWeight: 'bold', color: Colors.foreground, marginBottom: 8 }}>
            Live Events
          </Text>
          <Text style={{ fontSize: 16, color: Colors.mutedForeground }}>
            {sportsDataService.usingSampleData()
              ? 'Sample events — live schedules appear when an event API key is configured'
              : 'Live schedules, scores, and event rooms'}
          </Text>
        </View>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="max-h-12 mb-2"
        style={{ paddingHorizontal: isDesktop ? 48 : 16 }}
        contentContainerStyle={{ alignItems: 'center', gap: 8, paddingVertical: 4 }}
      >
        {sports.map((sport) => {
          const active = selectedSport === sport;
          return (
            <Pressable
              key={sport}
              onPress={() => setSelectedSport(sport)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 20,
                backgroundColor: active ? Colors.primary : Colors.card,
                borderWidth: 1,
                borderColor: active ? Colors.primary : 'rgba(255,255,255,0.14)',
                shadowColor: active ? Colors.primary : 'transparent',
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: active ? 0.45 : 0,
                shadowRadius: 8,
              }}
            >
              <Text
                style={{
                  color: active ? Colors.primaryForeground : '#D4D4D8',
                  fontSize: 12,
                  fontWeight: '800',
                  letterSpacing: 0.8,
                }}
              >
                {normalizeSportLabel(sport)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView
        className="flex-1"
        style={{ paddingHorizontal: isDesktop ? 48 : 16 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primary}
          />
        }
      >
        {loading ? (
          <View className="flex-1 items-center justify-center py-20">
            <Text style={{ color: Colors.mutedForeground }}>Loading events...</Text>
          </View>
        ) : filteredEvents.length === 0 ? (
          <View className="flex-1 items-center justify-center py-20">
            <Ionicons name="calendar-outline" size={48} color={Colors.mutedForeground} />
            <Text className="text-xl font-bold text-white text-center mt-4 mb-2">
              No Events Found
            </Text>
            <Text className="text-center" style={{ color: Colors.mutedForeground }}>
              Pull down to refresh or check back later
            </Text>
          </View>
        ) : (
          <View
            style={{
              flexDirection: isDesktop ? 'row' : 'column',
              flexWrap: isDesktop ? 'wrap' : 'nowrap',
              gap: 16,
              paddingBottom: 80,
              maxWidth: isDesktop ? 1400 : undefined,
            }}
          >
            {filteredEvents.map((event) => (
              <View
                key={event.id}
                style={{
                  width: isDesktop ? (`calc(${100 / gridColumns}% - ${(16 * (gridColumns - 1)) / gridColumns}px)` as any) : '100%',
                }}
              >
                <EventMatchCard event={event} />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

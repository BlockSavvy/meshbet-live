import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "@/constants/Colors";
import { bitchatService, BitchatMessage } from "@/lib/services/bitchat";
import { picksService, type FanPick, type EventResult } from "@/lib/services/picks";
import { sportsDataService, SportEvent } from "@/lib/services/sportsData";
import { moderationService, SAFETY_CONTACT_EMAIL } from "@/lib/services/moderation";
import { MatchupHeader } from "@/components/MatchupHeader";
import { formatEventStart } from "@/lib/eventTime";
import { normalizeSportLabel } from "@/lib/sportLabels";
import { deviceKeyService } from "@/lib/services/deviceKey";
import { gamesMeshService } from "@/lib/services/gamesMesh";
import type { GameId } from "@/lib/games/types";

interface ChatMessage {
  id: string;
  user: string;
  text: string;
  time: string;
  isSelf: boolean;
  peerId?: string;
}

export default function EventRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [activeTab, setActiveTab] = useState<"chat" | "picks" | "stats">("picks");
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [picks, setPicks] = useState<FanPick[]>([]);
  const [result, setResult] = useState<EventResult | undefined>();
  const [event, setEvent] = useState<SportEvent | null>(null);
  const [peerCount, setPeerCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const formatTimeAgo = (timestamp: number): string => {
    const now = Date.now();
    const diff = now - timestamp;
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (seconds < 60) return `${seconds}s ago`;
    if (minutes < 60) return `${minutes}m ago`;
    return `${hours}h ago`;
  };

  const loadEventData = useCallback(async () => {
    try {
      const events = await sportsDataService.getUpcomingEvents("upcoming");
      const matchedEvent = events.find((item) => item.id === id);
      if (matchedEvent) {
        setEvent(matchedEvent);
      }
    } catch (error) {
      console.error("Failed to load event:", error);
    }
  }, [id]);

  const loadPicks = useCallback(() => {
    if (!id) return;
    setPicks(picksService.getEventPicks(id));
    setResult(picksService.getResult(id));
  }, [id]);

  useEffect(() => {
    const initialize = async () => {
      setLoading(true);
      await moderationService.initialize();
      await picksService.initialize();
      await loadEventData();
      loadPicks();

      await bitchatService.ensureStarted();
      await bitchatService.hydratePeers();
      setPeerCount(bitchatService.connectedPeers.length);
      setLoading(false);
    };

    initialize();

    const unsubMessage = bitchatService.onMessage((msg: BitchatMessage) => {
      const peerId = msg.senderPeerID || msg.sender;
      if (!msg.sender || msg.sender === "self" ? false : moderationService.shouldHide(peerId)) {
        return;
      }

      const chatMsg: ChatMessage = {
        id: msg.id,
        user: msg.senderNickname || msg.sender.slice(0, 8),
        text: msg.content,
        time: formatTimeAgo(msg.timestamp),
        isSelf: msg.sender === "self",
        peerId,
      };
      setMessages((prev) => [...prev, chatMsg]);
    });

    const unsubPicks = picksService.onUpdate(() => {
      loadPicks();
    });

    const unsubPeerConnect = bitchatService.onPeerConnected(() => {
      setPeerCount(bitchatService.connectedPeers.length);
    });

    const unsubPeerDisconnect = bitchatService.onPeerDisconnected(() => {
      setPeerCount(bitchatService.connectedPeers.length);
    });

    return () => {
      unsubMessage();
      unsubPicks();
      unsubPeerConnect();
      unsubPeerDisconnect();
    };
  }, [id, loadEventData, loadPicks]);

  const sendMessage = async () => {
    if (!message.trim()) return;
    const success = await bitchatService.sendMessage(message.trim(), "#general");
    if (success) {
      setMessage("");
    }
  };

  const makePick = async (selection: string) => {
    if (!event) return;
    await picksService.castPick({
      eventId: event.id,
      eventName: `${event.awayTeam} vs ${event.homeTeam}`,
      sport: event.sport,
      selection,
    });
  };

  const proposeWinner = (winnerSelection: string) => {
    if (!event) return;
    void picksService.proposeResult(event.id, `${event.awayTeam} vs ${event.homeTeam}`, winnerSelection);
  };

  const confirmWinner = () => {
    if (!event) return;
    void picksService.confirmResult(event.id);
  };

  const startEventGame = async (gameId: GameId) => {
    if (!event) return;
    const session = await gamesMeshService.startLocal(gameId, "solo", {
      prompt: `${event.awayTeam} vs ${event.homeTeam}`,
      options: [event.awayTeam, event.homeTeam],
    });
    router.push(`/game/${session.id}`);
  };

  const openSafetyMenu = (msg: ChatMessage) => {
    if (msg.isSelf || !msg.peerId) return;

    const applyAndRefresh = async (action: "mute" | "block" | "report") => {
      if (action === "mute") await moderationService.mutePeer(msg.peerId!);
      if (action === "block") await moderationService.blockPeer(msg.peerId!);
      if (action === "report") {
        await moderationService.reportPeer({
          peerId: msg.peerId!,
          nickname: msg.user,
          messageId: msg.id,
          reason: "Reported from event room chat",
        });
        Alert.alert("Report saved", `Thanks. You can also email ${SAFETY_CONTACT_EMAIL}.`);
      }
      setMessages((prev) => prev.filter((item) => item.peerId !== msg.peerId));
    };

    if (Platform.OS === "web") {
      const choice = prompt(`Safety actions for ${msg.user}: mute, block, or report`);
      if (choice === "mute" || choice === "block" || choice === "report") {
        void applyAndRefresh(choice);
      }
      return;
    }

    Alert.alert(msg.user, "Choose a safety action", [
      { text: "Mute", onPress: () => void applyAndRefresh("mute") },
      { text: "Block", style: "destructive", onPress: () => void applyAndRefresh("block") },
      { text: "Report", onPress: () => void applyAndRefresh("report") },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const myIdentity = deviceKeyService.getIdentity();
  const myPick = id ? picksService.getMyPick(id) : undefined;
  const split = event ? picksService.getFanSplit(event.id, [event.awayTeam, event.homeTeam]) : [];

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <View className="flex-row items-center justify-between px-4 h-14">
        <Pressable
          onPress={() => router.back()}
          className="w-10 h-10 rounded-full items-center justify-center"
          style={{ backgroundColor: "rgba(255,255,255,0.1)" }}
        >
          <Ionicons name="arrow-back" size={20} color={Colors.foreground} />
        </Pressable>
        <Text className="text-lg font-bold text-white">
          {event ? normalizeSportLabel(event.sport, event.sportTitle) : "Event Room"}
        </Text>
        <View className="w-10 h-10" />
      </View>

      <View className="px-4 pb-3">
        <MatchupHeader event={event} peerCount={peerCount} pickCount={picks.length} split={split} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
        keyboardVerticalOffset={100}
      >
        <View
          className="flex-1 rounded-t-3xl overflow-hidden"
          style={{
            backgroundColor: Colors.card,
            borderTopWidth: 1,
            borderTopColor: "rgba(255,255,255,0.1)",
          }}
        >
          <View className="flex-row p-3 gap-2">
            {(["chat", "picks", "stats"] as const).map((tab) => (
              <Pressable
                key={tab}
                onPress={() => setActiveTab(tab)}
                className="flex-1 h-10 rounded-lg items-center justify-center flex-row gap-2"
                style={{
                  backgroundColor: activeTab === tab ? `${Colors.primary}20` : "rgba(0,0,0,0.2)",
                }}
              >
                <Ionicons
                  name={tab === "chat" ? "chatbubbles" : tab === "picks" ? "trophy" : "stats-chart"}
                  size={16}
                  color={activeTab === tab ? Colors.primary : Colors.mutedForeground}
                />
                <Text
                  className="text-sm font-bold uppercase"
                  style={{ color: activeTab === tab ? Colors.primary : Colors.mutedForeground }}
                >
                  {tab}
                </Text>
              </Pressable>
            ))}
          </View>

          {activeTab === "chat" && (
            <View className="flex-1">
              <ScrollView className="flex-1 px-4" showsVerticalScrollIndicator={false}>
                {messages.length === 0 ? (
                  <View className="flex-1 items-center justify-center py-10">
                    <Ionicons name="chatbubbles-outline" size={48} color={Colors.mutedForeground} />
                    <Text className="text-white font-bold mt-4">No Messages Yet</Text>
                    <Text className="text-center mt-2" style={{ color: Colors.mutedForeground }}>
                      Start chatting with peers in this event room. Long-press a message to mute, block, or report.
                    </Text>
                  </View>
                ) : (
                  messages.map((msg) => (
                    <Pressable key={msg.id} className="mb-3" onLongPress={() => openSafetyMenu(msg)}>
                      <View className="flex-row items-center gap-2 mb-1">
                        <Text
                          className="font-bold text-sm"
                          style={{ color: msg.isSelf ? Colors.secondary : Colors.primary }}
                        >
                          {msg.isSelf ? "You" : msg.user}
                        </Text>
                        <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
                          {msg.time}
                        </Text>
                      </View>
                      <Text className="text-white">{msg.text}</Text>
                    </Pressable>
                  ))
                )}
              </ScrollView>

              <View className="flex-row items-center px-4 py-3 gap-2">
                <TextInput
                  value={message}
                  onChangeText={setMessage}
                  placeholder="Type a message..."
                  placeholderTextColor={Colors.mutedForeground}
                  className="flex-1 h-12 rounded-xl px-4"
                  style={{
                    backgroundColor: "rgba(0,0,0,0.3)",
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.1)",
                    color: Colors.foreground,
                  }}
                  onSubmitEditing={sendMessage}
                  returnKeyType="send"
                />
                <Pressable
                  onPress={() => setActiveTab("picks")}
                  className="h-12 px-3 rounded-xl items-center justify-center"
                  style={{ backgroundColor: `${Colors.secondary}30` }}
                >
                  <Text className="text-xs font-bold" style={{ color: Colors.secondary }}>+ Challenge</Text>
                </Pressable>
                <Pressable
                  onPress={sendMessage}
                  className="w-12 h-12 rounded-xl items-center justify-center"
                  style={{ backgroundColor: Colors.primary }}
                >
                  <Ionicons name="send" size={20} color={Colors.primaryForeground} />
                </Pressable>
              </View>
            </View>
          )}

          {activeTab === "picks" && (
            <View className="flex-1 px-4">
              <ScrollView showsVerticalScrollIndicator={false}>
                {event && (
                  <View className="mb-4">
                    <Text className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: Colors.mutedForeground }}>
                      Your free pick
                    </Text>
                    <View className="flex-row gap-2">
                      {[event.awayTeam, event.homeTeam].map((team) => (
                        <Pressable
                          key={team}
                          onPress={() => void makePick(team)}
                          className="flex-1 py-3 rounded-xl items-center"
                          style={{
                            backgroundColor: myPick?.selection === team ? Colors.primary : "rgba(0,0,0,0.3)",
                          }}
                        >
                          <Text
                            className="font-bold text-xs"
                            style={{ color: myPick?.selection === team ? Colors.primaryForeground : Colors.foreground }}
                            numberOfLines={2}
                          >
                            {team}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )}

                {picks.length === 0 ? (
                  <View className="items-center justify-center py-8">
                    <Ionicons name="trophy-outline" size={48} color={Colors.mutedForeground} />
                    <Text className="text-white font-bold mt-4">No Picks Yet</Text>
                    <Text className="text-center mt-2" style={{ color: Colors.mutedForeground }}>
                      Make the first free pick for this event
                    </Text>
                  </View>
                ) : (
                  picks.map((pick) => (
                    <View
                      key={pick.id}
                      className="p-4 rounded-xl mb-3"
                      style={{ backgroundColor: "rgba(0,0,0,0.3)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" }}
                    >
                      <Text className="font-bold text-white">{pick.nickname}</Text>
                      <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
                        Picked {pick.selection}
                      </Text>
                    </View>
                  ))
                )}

                {event && (
                  <View className="mb-4">
                    <Text className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: Colors.mutedForeground }}>
                      Room challenges
                    </Text>
                    <Pressable
                      onPress={() => void startEventGame("prop-duel")}
                      className="p-4 rounded-xl mb-2"
                      style={{ backgroundColor: `${Colors.primary}18` }}
                    >
                      <Text className="text-white font-bold">Prop Duel</Text>
                      <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
                        Call the next play with friends in this room. Both confirm the result.
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void startEventGame("pickem-blitz")}
                      className="p-4 rounded-xl mb-2"
                      style={{ backgroundColor: `${Colors.secondary}18` }}
                    >
                      <Text className="text-white font-bold">Pick'em Blitz</Text>
                      <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
                        Whole-room quick picks on {event.awayTeam} vs {event.homeTeam}.
                      </Text>
                    </Pressable>
                  </View>
                )}

                <View className="mb-4">
                  <Text className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: Colors.mutedForeground }}>
                    Room leaderboard
                  </Text>
                  {picksService.getLeaderboard().length === 0 ? (
                    <Text className="text-xs mb-3" style={{ color: Colors.mutedForeground }}>
                      Points appear after a confirmed result.
                    </Text>
                  ) : (
                    picksService.getLeaderboard().slice(0, 5).map((row, index) => (
                      <View key={row.identity} className="flex-row justify-between py-2">
                        <Text className="text-white text-sm">{index + 1}. {row.nickname}</Text>
                        <Text className="text-xs" style={{ color: Colors.green }}>{row.points} pts</Text>
                      </View>
                    ))
                  )}
                </View>

                <View className="mb-4">
                  <Text className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: Colors.mutedForeground }}>
                    Between plays
                  </Text>
                  {([
                    ["trivia-showdown", "Trivia Showdown"],
                    ["side-games", "Side Games"],
                    ["chess", "Chess"],
                  ] as Array<[GameId, string]>).map(([gameId, label]) => (
                    <Pressable
                      key={gameId}
                      onPress={() => void startEventGame(gameId)}
                      className="p-3 rounded-xl mb-2"
                      style={{ backgroundColor: "rgba(0,0,0,0.3)" }}
                    >
                      <Text className="text-white font-bold">{label}</Text>
                    </Pressable>
                  ))}
                  <Pressable onPress={() => router.push("/(tabs)/games")}>
                    <Text className="text-xs mt-1" style={{ color: Colors.primary }}>More games →</Text>
                  </Pressable>
                </View>

                {event && (
                  <View className="mt-2 mb-4 p-4 rounded-xl" style={{ backgroundColor: "rgba(0,0,0,0.3)" }}>
                    <Text className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: Colors.mutedForeground }}>
                      Confirm result
                    </Text>
                    <Text className="text-xs mb-3" style={{ color: Colors.mutedForeground }}>
                      {result?.status === "confirmed"
                        ? `Confirmed winner: ${result.winnerSelection}`
                        : result?.proposedBy
                          ? `Proposed winner: ${result.winnerSelection}. A second nearby fan must confirm.`
                          : "After the event, propose the winner. Points are scored only after confirmation."}
                    </Text>
                    {result?.status !== "confirmed" && (
                      <View className="flex-row gap-2 mb-2">
                        {[event.awayTeam, event.homeTeam].map((team) => (
                          <Pressable
                            key={team}
                            onPress={() => proposeWinner(team)}
                            className="flex-1 py-2 rounded-lg items-center"
                            style={{ backgroundColor: `${Colors.primary}20` }}
                          >
                            <Text className="text-xs font-bold" style={{ color: Colors.primary }} numberOfLines={1}>
                              {team} won
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                    {result?.status === "pending" && result.proposedBy.toLowerCase() !== myIdentity?.toLowerCase() && (
                      <Pressable
                        onPress={confirmWinner}
                        className="py-2 rounded-lg items-center"
                        style={{ backgroundColor: Colors.green }}
                      >
                        <Text className="font-bold text-black">Confirm {result.winnerSelection}</Text>
                      </Pressable>
                    )}
                    {result?.status === "disputed" && (
                      <Text className="text-xs" style={{ color: Colors.yellow }}>
                        Fans proposed different winners. Agree on one result to score points.
                      </Text>
                    )}
                  </View>
                )}
              </ScrollView>
            </View>
          )}

          {activeTab === "stats" && (
            <View className="flex-1 px-4 py-6">
              <View className="flex-row gap-3 mb-4">
                <View className="flex-1 p-4 rounded-xl" style={{ backgroundColor: `${Colors.primary}10` }}>
                  <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Fan picks</Text>
                  <Text className="text-2xl font-bold" style={{ color: Colors.primary }}>
                    {picks.length}
                  </Text>
                </View>
                <View className="flex-1 p-4 rounded-xl" style={{ backgroundColor: `${Colors.secondary}10` }}>
                  <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Peers</Text>
                  <Text className="text-2xl font-bold" style={{ color: Colors.secondary }}>
                    {peerCount}
                  </Text>
                </View>
              </View>

              <View className="flex-row gap-3 mb-4">
                <View className="flex-1 p-4 rounded-xl" style={{ backgroundColor: `${Colors.green}10` }}>
                  <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Result</Text>
                  <Text className="text-lg font-bold" style={{ color: Colors.green }}>
                    {result?.status === "confirmed" ? result.winnerSelection : "Open"}
                  </Text>
                </View>
                <View className="flex-1 p-4 rounded-xl" style={{ backgroundColor: "rgba(255,255,255,0.05)" }}>
                  <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Messages</Text>
                  <Text className="text-2xl font-bold text-white">{messages.length}</Text>
                </View>
              </View>

              {event && (
                <View className="p-4 rounded-xl" style={{ backgroundColor: Colors.card }}>
                  <Text className="font-bold text-white mb-2">Event Details</Text>
                  <View className="gap-2">
                    <View className="flex-row justify-between">
                      <Text style={{ color: Colors.mutedForeground }}>Sport</Text>
                      <Text className="text-white">{normalizeSportLabel(event.sport, event.sportTitle)}</Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text style={{ color: Colors.mutedForeground }}>Start Time</Text>
                      <Text className="text-white">{formatEventStart(event.commenceTime).label}</Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text style={{ color: Colors.mutedForeground }}>Source</Text>
                      <Text style={{ color: Colors.green }}>{event.isSample ? "Sample event" : "Live schedule"}</Text>
                    </View>
                  </View>
                </View>
              )}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

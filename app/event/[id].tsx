import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  Image,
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
import { bettingService, Bet } from "@/lib/services/betting";
import { sportsDataService, SportEvent } from "@/lib/services/sportsData";
import { walletService } from "@/lib/services/wallet";
import { moderationService, SAFETY_CONTACT_EMAIL } from "@/lib/services/moderation";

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
  const [activeTab, setActiveTab] = useState<"chat" | "bets" | "stats">("chat");
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [bets, setBets] = useState<Bet[]>([]);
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
      const events = await sportsDataService.getUpcomingEvents('upcoming');
      const matchedEvent = events.find(e => e.id === id);
      if (matchedEvent) {
        setEvent(matchedEvent);
      }
    } catch (error) {
      console.error('Failed to load event:', error);
    }
  }, [id]);

  const loadBets = useCallback(() => {
    const allBets = bettingService.getAllBets();
    const eventBets = id ? allBets.filter(b => b.eventId === id) : allBets.slice(0, 10);
    setBets(eventBets);
  }, [id]);

  useEffect(() => {
    const initialize = async () => {
      setLoading(true);
      await moderationService.initialize();
      await loadEventData();
      loadBets();
      
      await bitchatService.ensureStarted();
      await bitchatService.hydratePeers();
      setPeerCount(bitchatService.connectedPeers.length);
      setLoading(false);
    };

    initialize();

    const unsubMessage = bitchatService.onMessage((msg: BitchatMessage) => {
      const peerId = msg.senderPeerID || msg.sender;
      if (!msg.sender || msg.sender === 'self' ? false : moderationService.shouldHide(peerId)) {
        return;
      }

      const chatMsg: ChatMessage = {
        id: msg.id,
        user: msg.senderNickname || msg.sender.slice(0, 8),
        text: msg.content,
        time: formatTimeAgo(msg.timestamp),
        isSelf: msg.sender === 'self',
        peerId,
      };
      setMessages((prev) => [...prev, chatMsg]);
    });

    const unsubBet = bettingService.onBetUpdate((bet) => {
      if (!id || bet.eventId === id) {
        setBets((prev) => {
          const existing = prev.findIndex(b => b.id === bet.id);
          if (existing >= 0) {
            const updated = [...prev];
            updated[existing] = bet;
            return updated;
          }
          return [...prev, bet];
        });
      }
    });

    const unsubPeerConnect = bitchatService.onPeerConnected(() => {
      setPeerCount(bitchatService.connectedPeers.length);
    });

    const unsubPeerDisconnect = bitchatService.onPeerDisconnected(() => {
      setPeerCount(bitchatService.connectedPeers.length);
    });

    return () => {
      unsubMessage();
      unsubBet();
      unsubPeerConnect();
      unsubPeerDisconnect();
    };
  }, [id, loadEventData, loadBets]);

  const sendMessage = async () => {
    if (!message.trim()) return;
    
    const success = await bitchatService.sendMessage(message.trim(), '#general');
    
    if (success) {
      setMessage("");
    }
  };

  const acceptBet = async (bet: Bet) => {
    try {
      await bettingService.acceptBet(bet.id);
    } catch (error) {
      console.error('Failed to accept bet:', error);
    }
  };

  const proposeWinner = (bet: Bet, winnerSelection: string) => {
    void bettingService.proposeSettlement(bet.id, winnerSelection);
  };

  const confirmWinner = (bet: Bet) => {
    void bettingService.confirmSettlement(bet.id);
  };

  const openSafetyMenu = (msg: ChatMessage) => {
    if (msg.isSelf || !msg.peerId) return;

    const applyAndRefresh = async (action: 'mute' | 'block' | 'report') => {
      if (action === 'mute') await moderationService.mutePeer(msg.peerId!);
      if (action === 'block') await moderationService.blockPeer(msg.peerId!);
      if (action === 'report') {
        await moderationService.reportPeer({
          peerId: msg.peerId!,
          nickname: msg.user,
          messageId: msg.id,
          reason: 'Reported from event room chat',
        });
        Alert.alert('Report saved', `Thanks. You can also email ${SAFETY_CONTACT_EMAIL}.`);
      }
      setMessages((prev) => prev.filter((item) => item.peerId !== msg.peerId));
    };

    if (Platform.OS === 'web') {
      const choice = prompt(`Safety actions for ${msg.user}: mute, block, or report`);
      if (choice === 'mute' || choice === 'block' || choice === 'report') {
        void applyAndRefresh(choice);
      }
      return;
    }

    Alert.alert(msg.user, 'Choose a safety action', [
      { text: 'Mute', onPress: () => void applyAndRefresh('mute') },
      { text: 'Block', style: 'destructive', onPress: () => void applyAndRefresh('block') },
      { text: 'Report', onPress: () => void applyAndRefresh('report') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const getEventTitle = () => {
    if (event) {
      return `${event.homeTeam} vs ${event.awayTeam}`;
    }
    return "Event Room";
  };

  const getEventSubtitle = () => {
    if (event) {
      return event.isSample ? `${event.sportTitle} • Sample event` : event.sportTitle;
    }
    return "Live Event";
  };

  const getTotalPool = () => {
    const total = bets.reduce((sum, bet) => sum + bet.amount, 0);
    return `${total.toLocaleString()} chips`;
  };

  const getOddsDisplay = (bet: Bet) => {
    return `${bet.odds.toFixed(2)}x`;
  };

  const myWallet = walletService.getAddress();
  const isParticipant = (bet: Bet) =>
    !!myWallet &&
    (bet.creator.walletAddress.toLowerCase() === myWallet.toLowerCase() ||
      bet.opponent?.walletAddress.toLowerCase() === myWallet.toLowerCase());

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
        <Text className="text-lg font-bold text-white" numberOfLines={1}>
          {event?.sportTitle || "Event Room"}
        </Text>
        <View className="w-10 h-10" />
      </View>

      <View className="px-4 pb-3">
        <View
          className="w-full aspect-video rounded-2xl overflow-hidden items-center justify-center"
          style={{ backgroundColor: Colors.card }}
        >
          <Image
            source={require("../../assets/images/cyberpunk-bg.png")}
            className="absolute inset-0 w-full h-full"
            resizeMode="cover"
          />
          <View className="absolute inset-0 bg-black/50" />
          
          <View className="items-center px-6">
            <Ionicons name="people-outline" size={48} color="rgba(255,255,255,0.6)" />
            <Text className="text-white font-bold mt-2">Viewing Party Room</Text>
            <Text className="text-xs mt-2 text-center" style={{ color: Colors.mutedForeground }}>
              Mesh chat and play-chip predictions. Live video streaming is not available in this beta.
            </Text>
          </View>

          <View
            className="absolute bottom-3 right-3 flex-row items-center px-2 py-1 rounded"
            style={{ backgroundColor: "rgba(0,0,0,0.7)" }}
          >
            <View className="w-2 h-2 rounded-full bg-green-500 mr-2" />
            <Text className="text-xs text-white font-mono">{peerCount} peers connected</Text>
          </View>
        </View>
      </View>

      <View className="px-4 mb-2 flex-row justify-between items-center">
        <View className="flex-1 mr-4">
          <Text className="text-xl font-bold text-white" numberOfLines={1}>
            {getEventTitle()}
          </Text>
          <View className="flex-row items-center gap-2 mt-1">
            <Text className="text-xs font-mono" style={{ color: Colors.primary }}>
              {getEventSubtitle()}
            </Text>
            {event && (
              <>
                <Text style={{ color: Colors.mutedForeground }}>•</Text>
                <Text className="text-xs" style={{ color: Colors.green }}>
                  {sportsDataService.formatTime(event.commenceTime)}
                </Text>
              </>
            )}
            <Text style={{ color: Colors.mutedForeground }}>•</Text>
            <View className="flex-row items-center">
              <Ionicons name="flash" size={10} color={Colors.secondary} />
              <Text className="text-xs ml-1" style={{ color: Colors.secondary }}>
                P2P MESH
              </Text>
            </View>
          </View>
        </View>
        <View className="items-end">
          <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
            Play-chip pool
          </Text>
          <Text className="font-mono font-bold text-lg" style={{ color: Colors.green }}>
            {getTotalPool()}
          </Text>
        </View>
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
            {(["chat", "bets", "stats"] as const).map((tab) => (
              <Pressable
                key={tab}
                onPress={() => setActiveTab(tab)}
                className="flex-1 h-10 rounded-lg items-center justify-center flex-row gap-2"
                style={{
                  backgroundColor:
                    activeTab === tab ? `${Colors.primary}20` : "rgba(0,0,0,0.2)",
                }}
              >
                <Ionicons
                  name={
                    tab === "chat"
                      ? "chatbubbles"
                      : tab === "bets"
                      ? "trophy"
                      : "stats-chart"
                  }
                  size={16}
                  color={activeTab === tab ? Colors.primary : Colors.mutedForeground}
                />
                <Text
                  className="text-sm font-bold uppercase"
                  style={{
                    color: activeTab === tab ? Colors.primary : Colors.mutedForeground,
                  }}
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
                          {msg.isSelf ? 'You' : msg.user}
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
                  onPress={sendMessage}
                  className="w-12 h-12 rounded-xl items-center justify-center"
                  style={{ backgroundColor: Colors.primary }}
                >
                  <Ionicons name="send" size={20} color={Colors.primaryForeground} />
                </Pressable>
              </View>
            </View>
          )}

          {activeTab === "bets" && (
            <View className="flex-1 px-4">
              <ScrollView showsVerticalScrollIndicator={false}>
                {bets.length === 0 ? (
                  <View className="flex-1 items-center justify-center py-10">
                    <Ionicons name="trophy-outline" size={48} color={Colors.mutedForeground} />
                    <Text className="text-white font-bold mt-4">No Predictions Yet</Text>
                    <Text className="text-center mt-2" style={{ color: Colors.mutedForeground }}>
                      Create the first play-chip prediction for this event
                    </Text>
                  </View>
                ) : (
                  bets.map((bet) => (
                    <View
                      key={bet.id}
                      className="p-4 rounded-xl mb-3"
                      style={{
                        backgroundColor: "rgba(0,0,0,0.3)",
                        borderWidth: 1,
                        borderColor: bet.status === 'open' ? `${Colors.primary}30` : "rgba(255,255,255,0.1)",
                      }}
                    >
                      <View className="flex-row items-center justify-between mb-2">
                        <View className="flex-1">
                          <Text className="font-bold text-white">
                            {bet.creatorSelection} vs {bet.opponentSelection}
                          </Text>
                          <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
                            {bet.eventName}
                          </Text>
                          <Text className="text-xs mt-1" style={{ color: Colors.mutedForeground }}>
                            by {bet.creator.nickname} • {bet.amount} play chips
                          </Text>
                        </View>
                        <View 
                          className="px-2 py-1 rounded"
                          style={{ backgroundColor: bet.status === 'open' ? `${Colors.green}20` : `${Colors.mutedForeground}20` }}
                        >
                          <Text className="text-xs font-bold uppercase" style={{ 
                            color: bet.status === 'open' ? Colors.green : Colors.mutedForeground 
                          }}>
                            {bet.status}
                          </Text>
                        </View>
                      </View>
                      
                      {bet.status === 'open' && bet.creator.walletAddress.toLowerCase() !== myWallet?.toLowerCase() && (
                        <Pressable
                          onPress={() => acceptBet(bet)}
                          className="py-2 rounded-lg items-center mt-2"
                          style={{ backgroundColor: Colors.primary }}
                        >
                          <Text className="font-bold" style={{ color: Colors.primaryForeground }}>
                            Accept @ {getOddsDisplay(bet)}
                          </Text>
                        </Pressable>
                      )}
                      
                      {bet.status === 'open' && bet.creator.walletAddress.toLowerCase() === myWallet?.toLowerCase() && (
                        <View className="py-2 rounded-lg items-center mt-2" style={{ backgroundColor: `${Colors.secondary}20` }}>
                          <Text className="font-bold" style={{ color: Colors.secondary }}>
                            Your prediction @ {getOddsDisplay(bet)}
                          </Text>
                        </View>
                      )}

                      {(bet.status === 'accepted' || bet.status === 'pending' || bet.status === 'disputed') && isParticipant(bet) && (
                        <View className="mt-3 gap-2">
                          <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
                            {bet.proposedWinner
                              ? `Proposed winner: ${bet.proposedWinner}. Both parties must confirm.`
                              : 'Propose the winner. Settlement requires both parties to confirm.'}
                          </Text>
                          <View className="flex-row gap-2">
                            {[bet.creatorSelection, bet.opponentSelection].map((selection) => (
                              <Pressable
                                key={selection}
                                onPress={() => proposeWinner(bet, selection)}
                                className="flex-1 py-2 rounded-lg items-center"
                                style={{ backgroundColor: `${Colors.primary}20` }}
                              >
                                <Text className="text-xs font-bold" style={{ color: Colors.primary }} numberOfLines={1}>
                                  {selection} wins
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                          {bet.proposedWinner && bet.proposedBy?.toLowerCase() !== myWallet?.toLowerCase() && (
                            <Pressable
                              onPress={() => confirmWinner(bet)}
                              className="py-2 rounded-lg items-center"
                              style={{ backgroundColor: Colors.green }}
                            >
                              <Text className="font-bold text-black">Confirm {bet.proposedWinner}</Text>
                            </Pressable>
                          )}
                          {bet.status === 'disputed' && (
                            <Text className="text-xs" style={{ color: Colors.yellow }}>
                              The parties proposed different winners. Agree on one result to settle.
                            </Text>
                          )}
                        </View>
                      )}

                      {bet.status === 'settled' && (
                        <Text className="text-xs mt-2" style={{ color: Colors.green }}>
                          Settled: {bet.winnerSelection || bet.proposedWinner} wins
                        </Text>
                      )}
                    </View>
                  ))
                )}
              </ScrollView>

              <Pressable
                onPress={() => router.push("/create-bet")}
                className="flex-row items-center justify-center h-14 rounded-xl mb-4"
                style={{
                  backgroundColor: Colors.secondary,
                }}
              >
                <Ionicons name="add" size={24} color={Colors.secondaryForeground} />
                <Text
                  className="font-bold ml-2"
                  style={{ color: Colors.secondaryForeground }}
                >
                  Create Play-Chip Prediction
                </Text>
              </Pressable>
            </View>
          )}

          {activeTab === "stats" && (
            <View className="flex-1 px-4 py-6">
              <View className="flex-row gap-3 mb-4">
                <View className="flex-1 p-4 rounded-xl" style={{ backgroundColor: `${Colors.primary}10` }}>
                  <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Active Bets</Text>
                  <Text className="text-2xl font-bold" style={{ color: Colors.primary }}>
                    {bets.filter(b => b.status === 'open' || b.status === 'accepted' || b.status === 'pending').length}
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
                  <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Play-chip pool</Text>
                  <Text className="text-2xl font-bold" style={{ color: Colors.green }}>
                    {getTotalPool()}
                  </Text>
                </View>
                <View className="flex-1 p-4 rounded-xl" style={{ backgroundColor: "rgba(255,255,255,0.05)" }}>
                  <Text className="text-xs" style={{ color: Colors.mutedForeground }}>Messages</Text>
                  <Text className="text-2xl font-bold text-white">
                    {messages.length}
                  </Text>
                </View>
              </View>

              {event && (
                <View className="p-4 rounded-xl" style={{ backgroundColor: Colors.card }}>
                  <Text className="font-bold text-white mb-2">Event Details</Text>
                  <View className="gap-2">
                    <View className="flex-row justify-between">
                      <Text style={{ color: Colors.mutedForeground }}>Sport</Text>
                      <Text className="text-white">{event.sportTitle}</Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text style={{ color: Colors.mutedForeground }}>Start Time</Text>
                      <Text className="text-white">{sportsDataService.formatTime(event.commenceTime)}</Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text style={{ color: Colors.mutedForeground }}>Source</Text>
                      <Text style={{ color: Colors.green }}>{event.isSample ? 'Sample event' : 'Live odds'}</Text>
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

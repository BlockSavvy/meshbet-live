import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Colors } from "@/constants/Colors";
import { gamesMeshService } from "@/lib/services/gamesMesh";
import { getGame } from "@/lib/games/registry";
import type { GameSession } from "@/lib/games/types";
import { legalMoves, squareName, type ChessState } from "@/lib/games/packs/chess";
import { PROP_OPTIONS, type PropDuelState } from "@/lib/games/packs/propDuel";
import type { PickemBlitzState } from "@/lib/games/packs/pickemBlitz";
import type { TriviaState } from "@/lib/games/packs/trivia";
import type { SideGamesState } from "@/lib/games/packs/sideGames";
import { bitchatService } from "@/lib/services/bitchat";

export default function GameSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [session, setSession] = useState<GameSession | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<number | null>(null);

  const refresh = () => {
    const next = gamesMeshService.getEngine()?.snapshot().sessions.find((item) => item.id === id) ?? null;
    setSession(next);
  };

  useEffect(() => {
    void gamesMeshService.initialize().then(refresh);
    return gamesMeshService.onChange(refresh);
  }, [id]);

  const localId = bitchatService.localPeerId || "local";
  const actorId = useMemo(() => {
    if (!session) return localId;
    if (session.mode === "pass") {
      return getGame(session.gameId).currentPlayerId(session.state) ?? localId;
    }
    return localId;
  }, [session, localId]);

  if (!session) {
    return (
      <SafeAreaView className="flex-1 bg-background items-center justify-center">
        <Text className="text-white">Loading game…</Text>
      </SafeAreaView>
    );
  }

  const game = getGame(session.gameId);

  const play = (type: string, payload: Record<string, unknown>) => {
    void gamesMeshService.playMove(session.id, { playerId: actorId, type, payload });
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <View className="flex-row items-center justify-between px-4 h-14">
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: Colors.primary }}>Back</Text>
        </Pressable>
        <Text className="text-white font-bold">{game.name}</Text>
        <Pressable onPress={() => void gamesMeshService.forfeit(session.id)}>
          <Text style={{ color: Colors.mutedForeground }}>Forfeit</Text>
        </Pressable>
      </View>

      <ScrollView className="flex-1 px-4">
        <Text className="text-xs mb-3" style={{ color: Colors.mutedForeground }}>
          {session.mode === "solo" ? "Solo / bot" : session.mode === "pass" ? "Pass & play" : "Nearby mesh"} · {session.status}
        </Text>

        {session.gameId === "chess" && (
          <ChessBoard
            state={session.state as ChessState}
            selected={selectedSquare}
            onSelect={(square) => {
              if (selectedSquare == null) {
                setSelectedSquare(square);
                return;
              }
              const moves = legalMoves(session.state as ChessState, selectedSquare);
              const match = moves.find((move) => move.to === square);
              if (match) {
                play("chess.move", { from: match.from, to: match.to, promotion: match.promotion ?? "q" });
              }
              setSelectedSquare(null);
            }}
          />
        )}

        {session.gameId === "prop-duel" && (
          <PropDuelBoard state={session.state as PropDuelState} onPick={(choice) => play("prop.pick", { choice })} onConfirm={(result) => play("prop.confirm", { result })} />
        )}

        {session.gameId === "pickem-blitz" && (
          <BlitzBoard
            state={session.state as PickemBlitzState}
            onPick={(choice) => play("blitz.pick", { choice })}
            onResult={(result) => play("blitz.result", { result })}
          />
        )}

        {session.gameId === "trivia-showdown" && (
          <TriviaBoard state={session.state as TriviaState} onAnswer={(choice) => play("trivia.answer", { choice })} />
        )}

        {session.gameId === "side-games" && (
          <SideGamesBoard
            state={session.state as SideGamesState}
            onGolf={() => play("golf.score", { strokes: 4 })}
            onDarts={() => play("darts.throw", { targetId: actorId, scored: 60 })}
            onPool={() => play("pool.rack", { winnerId: actorId })}
          />
        )}

        {session.status !== "active" && (
          <View className="mt-6 mb-10">
            <Text className="text-white font-bold mb-2">
              {session.winnerIds.length ? `Winner: ${session.winnerIds.join(", ")}` : "Draw"}
            </Text>
            <Pressable
              onPress={async () => {
                const next = await gamesMeshService.rematch(session.id);
                if (next) router.replace(`/game/${next.id}`);
              }}
              className="h-12 rounded-xl items-center justify-center"
              style={{ backgroundColor: Colors.primary }}
            >
              <Text className="font-bold" style={{ color: Colors.primaryForeground }}>Rematch</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ChessBoard({
  state,
  selected,
  onSelect,
}: {
  state: ChessState;
  selected: number | null;
  onSelect: (square: number) => void;
}) {
  return (
    <View>
      {Array.from({ length: 8 }).map((_, rankFromTop) => {
        const rank = 7 - rankFromTop;
        return (
          <View key={rank} style={{ flexDirection: "row" }}>
            {Array.from({ length: 8 }).map((__, file) => {
              const square = rank * 8 + file;
              const piece = state.board[square];
              const dark = (rank + file) % 2 === 1;
              return (
                <Pressable
                  key={square}
                  onPress={() => onSelect(square)}
                  style={{
                    width: "12.5%",
                    aspectRatio: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: selected === square ? Colors.primary : dark ? "#1f2933" : "#334155",
                  }}
                >
                  <Text style={{ color: piece?.color === "w" ? "#fff" : "#93c5fd", fontWeight: "800" }}>
                    {piece ? piece.type.toUpperCase() : ""}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        );
      })}
      <Text className="text-xs mt-2" style={{ color: Colors.mutedForeground }}>
        {state.turn === "w" ? "White" : "Black"} to move · tap a piece, then a square
      </Text>
      <Text className="text-xs" style={{ color: Colors.mutedForeground }}>
        {selected != null ? `Selected ${squareName(selected)}` : " "}
      </Text>
    </View>
  );
}

function PropDuelBoard({
  state,
  onPick,
  onConfirm,
}: {
  state: PropDuelState;
  onPick: (choice: string) => void;
  onConfirm: (result: string) => void;
}) {
  return (
    <View className="gap-2">
      <Text className="text-white font-bold">{state.prompt}</Text>
      {PROP_OPTIONS.map((option) => (
        <Pressable key={option.id} onPress={() => onPick(option.id)} className="p-3 rounded-xl" style={{ backgroundColor: Colors.card }}>
          <Text className="text-white">{option.label}</Text>
        </Pressable>
      ))}
      {Object.keys(state.picks).length === state.players.length && !state.result && (
        <>
          <Text className="text-white font-bold mt-3">Confirm the result</Text>
          {PROP_OPTIONS.map((option) => (
            <Pressable key={`c-${option.id}`} onPress={() => onConfirm(option.id)} className="p-3 rounded-xl" style={{ backgroundColor: `${Colors.green}20` }}>
              <Text className="text-white">{option.label}</Text>
            </Pressable>
          ))}
        </>
      )}
    </View>
  );
}

function BlitzBoard({
  state,
  onPick,
  onResult,
}: {
  state: PickemBlitzState;
  onPick: (choice: string) => void;
  onResult: (result: string) => void;
}) {
  return (
    <View className="gap-2">
      <Text className="text-white font-bold">{state.prompt}</Text>
      {state.options.map((option) => (
        <Pressable key={option} onPress={() => onPick(option)} className="p-3 rounded-xl" style={{ backgroundColor: Colors.card }}>
          <Text className="text-white">{option}</Text>
        </Pressable>
      ))}
      <Text className="text-white font-bold mt-3">Confirm result</Text>
      {state.options.map((option) => (
        <Pressable key={`r-${option}`} onPress={() => onResult(option)} className="p-3 rounded-xl" style={{ backgroundColor: `${Colors.green}20` }}>
          <Text className="text-white">{option} won</Text>
        </Pressable>
      ))}
    </View>
  );
}

function TriviaBoard({ state, onAnswer }: { state: TriviaState; onAnswer: (choice: string) => void }) {
  const question = state.questions[state.index];
  if (!question) {
    return <Text className="text-white">Trivia complete</Text>;
  }
  return (
    <View className="gap-2">
      <Text className="text-white font-bold">{question.prompt}</Text>
      {question.choices.map((choice) => (
        <Pressable key={choice} onPress={() => onAnswer(choice)} className="p-3 rounded-xl" style={{ backgroundColor: Colors.card }}>
          <Text className="text-white">{choice}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function SideGamesBoard({
  state,
  onGolf,
  onDarts,
  onPool,
}: {
  state: SideGamesState;
  onGolf: () => void;
  onDarts: () => void;
  onPool: () => void;
}) {
  return (
    <View className="gap-3">
      <Text className="text-white font-bold">Mode: {state.kind}</Text>
      {(state.kind === "skins" || state.kind === "nassau" || state.kind === "wolf") && (
        <>
          <Text style={{ color: Colors.mutedForeground }}>Hole {Math.min(state.hole, 18)} · tap to enter a sample par score</Text>
          <Pressable onPress={onGolf} className="h-12 rounded-xl items-center justify-center" style={{ backgroundColor: Colors.primary }}>
            <Text className="font-bold" style={{ color: Colors.primaryForeground }}>Record 4 strokes</Text>
          </Pressable>
        </>
      )}
      {state.kind === "darts" && (
        <Pressable onPress={onDarts} className="h-12 rounded-xl items-center justify-center" style={{ backgroundColor: Colors.primary }}>
          <Text className="font-bold" style={{ color: Colors.primaryForeground }}>Score 60</Text>
        </Pressable>
      )}
      {state.kind === "pool" && (
        <Pressable onPress={onPool} className="h-12 rounded-xl items-center justify-center" style={{ backgroundColor: Colors.primary }}>
          <Text className="font-bold" style={{ color: Colors.primaryForeground }}>Win rack</Text>
        </Pressable>
      )}
    </View>
  );
}

import type { GameDefinition, GamePlayer } from '../types';

export type SideGameKind = 'skins' | 'nassau' | 'wolf' | 'darts' | 'pool';

export interface SideGamesState {
  kind: SideGameKind;
  players: string[];
  hole: number;
  scores: Record<string, number[]>;
  points: Record<string, number>;
  dartsLeft: Record<string, number>;
  poolRace: number;
  poolWins: Record<string, number>;
  done: boolean;
}

function emptyScores(players: string[]): Record<string, number[]> {
  const scores: Record<string, number[]> = {};
  players.forEach((id) => {
    scores[id] = [];
  });
  return scores;
}

function lowestIds(holeScores: Record<string, number>): string[] {
  const values = Object.values(holeScores);
  const best = Math.min(...values);
  return Object.keys(holeScores).filter((id) => holeScores[id] === best);
}

export const sideGames: GameDefinition<SideGamesState> = {
  id: 'side-games',
  name: 'Side Games',
  blurb: 'Golf Skins, Nassau, Wolf, plus darts and pool scorecards. Points only.',
  minPlayers: 1,
  maxPlayers: 4,
  createState(players: GamePlayer[], options) {
    const ids = players.map((player) => player.id);
    const points: Record<string, number> = {};
    const dartsLeft: Record<string, number> = {};
    const poolWins: Record<string, number> = {};
    ids.forEach((id) => {
      points[id] = 0;
      dartsLeft[id] = 501;
      poolWins[id] = 0;
    });
    return {
      kind: (options?.kind as SideGameKind) ?? 'skins',
      players: ids,
      hole: 1,
      scores: emptyScores(ids),
      points,
      dartsLeft,
      poolRace: Number(options?.race ?? 3),
      poolWins,
      done: false,
    };
  },
  currentPlayerId(state) {
    if (state.done) return null;
    if (state.kind === 'darts' || state.kind === 'pool') {
      return state.players[0];
    }
    const entered = state.players.filter((id) => (state.scores[id]?.length ?? 0) >= state.hole);
    return state.players.find((id) => !entered.includes(id)) ?? state.players[0];
  },
  isLegalMove(state, move) {
    if (state.done) return false;
    if (move.type === 'golf.score') {
      const strokes = Number(move.payload.strokes);
      return Number.isInteger(strokes) && strokes >= 1 && strokes <= 15;
    }
    if (move.type === 'darts.throw') {
      const scored = Number(move.payload.scored);
      return Number.isInteger(scored) && scored >= 0 && scored <= 180;
    }
    if (move.type === 'pool.rack') {
      return state.players.includes(String(move.payload.winnerId));
    }
    return false;
  },
  applyMove(state, move) {
    const next: SideGamesState = {
      ...state,
      scores: Object.fromEntries(Object.entries(state.scores).map(([id, holes]) => [id, [...holes]])),
      points: { ...state.points },
      dartsLeft: { ...state.dartsLeft },
      poolWins: { ...state.poolWins },
    };

    if (move.type === 'golf.score') {
      next.scores[move.playerId].push(Number(move.payload.strokes));
      const ready = next.players.every((id) => next.scores[id].length >= next.hole);
      if (ready) {
        const holeScores: Record<string, number> = {};
        next.players.forEach((id) => {
          holeScores[id] = next.scores[id][next.hole - 1];
        });
        const winners = lowestIds(holeScores);
        if (next.kind === 'skins' && winners.length === 1) {
          next.points[winners[0]] += 1;
        }
        if (next.kind === 'wolf') {
          winners.forEach((id) => {
            next.points[id] += winners.length === 1 ? 2 : 1;
          });
        }
        if (next.kind === 'nassau') {
          winners.forEach((id) => {
            next.points[id] += winners.length === 1 ? 1 : 0;
          });
        }
        next.hole += 1;
        if (next.hole > 18) next.done = true;
      }
    }

    if (move.type === 'darts.throw') {
      const target = String(move.payload.targetId ?? move.playerId);
      const remaining = next.dartsLeft[target] - Number(move.payload.scored);
      next.dartsLeft[target] = remaining < 0 ? next.dartsLeft[target] : remaining;
      if (next.dartsLeft[target] === 0) {
        next.points[target] += 10;
        next.done = true;
      }
    }

    if (move.type === 'pool.rack') {
      const winnerId = String(move.payload.winnerId);
      next.poolWins[winnerId] += 1;
      next.points[winnerId] += 5;
      if (next.poolWins[winnerId] >= next.poolRace) next.done = true;
    }

    return next;
  },
  isTerminal(state) {
    return state.done;
  },
  winnerIds(state) {
    if (!state.done) return [];
    const best = Math.max(...Object.values(state.points));
    return state.players.filter((id) => state.points[id] === best);
  },
  botMove(state, botId) {
    if (state.kind === 'darts') {
      return { playerId: botId, type: 'darts.throw', payload: { targetId: botId, scored: 60 } };
    }
    if (state.kind === 'pool') {
      return { playerId: botId, type: 'pool.rack', payload: { winnerId: botId } };
    }
    return { playerId: botId, type: 'golf.score', payload: { strokes: 4 } };
  },
};

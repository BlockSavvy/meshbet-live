import type { GameDefinition, GamePlayer } from '../types';

export interface PickemBlitzState {
  prompt: string;
  options: string[];
  picks: Record<string, string>;
  result: string | null;
  players: string[];
}

export const pickemBlitzGame: GameDefinition<PickemBlitzState> = {
  id: 'pickem-blitz',
  name: "Pick'em Blitz",
  blurb: 'Whole-room quick picks on the event you are watching.',
  minPlayers: 1,
  maxPlayers: 12,
  createState(players: GamePlayer[], options) {
    const choices = Array.isArray(options?.options) ? (options?.options as string[]) : ['Home', 'Away'];
    return {
      prompt: String(options?.prompt ?? 'Who wins this event?'),
      options: choices,
      picks: {},
      result: null,
      players: players.map((player) => player.id),
    };
  },
  currentPlayerId(state) {
    if (state.result) return null;
    return state.players.find((id) => !state.picks[id]) ?? state.players[0] ?? null;
  },
  isLegalMove(state, move) {
    if (move.type === 'blitz.pick') {
      return !state.result && state.options.includes(String(move.payload.choice));
    }
    if (move.type === 'blitz.result') {
      return !state.result && state.options.includes(String(move.payload.result));
    }
    return false;
  },
  applyMove(state, move) {
    const next = { ...state, picks: { ...state.picks } };
    if (move.type === 'blitz.pick') {
      next.picks[move.playerId] = String(move.payload.choice);
    }
    if (move.type === 'blitz.result') {
      next.result = String(move.payload.result);
    }
    return next;
  },
  isTerminal(state) {
    return !!state.result;
  },
  winnerIds(state) {
    if (!state.result) return [];
    return state.players.filter((id) => state.picks[id] === state.result);
  },
  botMove(state, botId) {
    if (!state.picks[botId]) {
      return { playerId: botId, type: 'blitz.pick', payload: { choice: state.options[0] } };
    }
    return null;
  },
};

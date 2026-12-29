import type { GameDefinition, GamePlayer } from '../types';

export const PROP_OPTIONS = [
  { id: 'run', label: 'Next play is a run' },
  { id: 'pass', label: 'Next play is a pass' },
  { id: 'score', label: 'This drive scores' },
  { id: 'stop', label: 'This drive does not score' },
] as const;

export interface PropDuelState {
  prompt: string;
  picks: Record<string, string>;
  confirms: Record<string, string>;
  result: string | null;
  players: string[];
}

export const propDuelGame: GameDefinition<PropDuelState> = {
  id: 'prop-duel',
  name: 'Prop Duel',
  blurb: 'Head-to-head call on the next play or drive. Both players confirm the result.',
  minPlayers: 2,
  maxPlayers: 2,
  createState(players: GamePlayer[], options) {
    return {
      prompt: String(options?.prompt ?? 'Call the next play or drive.'),
      picks: {},
      confirms: {},
      result: null,
      players: players.map((player) => player.id),
    };
  },
  currentPlayerId(state) {
    if (state.result) return null;
    const waitingPick = state.players.find((id) => !state.picks[id]);
    if (waitingPick) return waitingPick;
    const waitingConfirm = state.players.find((id) => !state.confirms[id]);
    return waitingConfirm ?? null;
  },
  isLegalMove(state, move) {
    if (state.result) return false;
    if (move.type === 'prop.pick') {
      return !state.picks[move.playerId] && PROP_OPTIONS.some((option) => option.id === move.payload.choice);
    }
    if (move.type === 'prop.confirm') {
      return (
        Object.keys(state.picks).length === state.players.length &&
        PROP_OPTIONS.some((option) => option.id === move.payload.result)
      );
    }
    return false;
  },
  applyMove(state, move) {
    const next: PropDuelState = {
      ...state,
      picks: { ...state.picks },
      confirms: { ...state.confirms },
    };
    if (move.type === 'prop.pick') {
      next.picks[move.playerId] = String(move.payload.choice);
    }
    if (move.type === 'prop.confirm') {
      next.confirms[move.playerId] = String(move.payload.result);
      const values = Object.values(next.confirms);
      if (values.length === next.players.length && values.every((value) => value === values[0])) {
        next.result = values[0];
      }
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
      return { playerId: botId, type: 'prop.pick', payload: { choice: 'pass' } };
    }
    if (Object.keys(state.picks).length === state.players.length && !state.confirms[botId]) {
      const human = state.players.find((id) => id !== botId);
      return {
        playerId: botId,
        type: 'prop.confirm',
        payload: { result: human ? state.picks[human] : 'pass' },
      };
    }
    return null;
  },
};

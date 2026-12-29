import type { GameDefinition, GamePlayer } from '../types';
import { triviaRound, type TriviaQuestion } from './triviaBank';

export interface TriviaState {
  questions: TriviaQuestion[];
  index: number;
  answers: Record<string, string>;
  scores: Record<string, number>;
  players: string[];
}

export const triviaGame: GameDefinition<TriviaState> = {
  id: 'trivia-showdown',
  name: 'Trivia Showdown',
  blurb: 'Sports trivia between plays. Original local questions only.',
  minPlayers: 1,
  maxPlayers: 8,
  createState(players: GamePlayer[]) {
    const scores: Record<string, number> = {};
    players.forEach((player) => {
      scores[player.id] = 0;
    });
    return {
      questions: triviaRound(5),
      index: 0,
      answers: {},
      scores,
      players: players.map((player) => player.id),
    };
  },
  currentPlayerId(state) {
    if (state.index >= state.questions.length) return null;
    return state.players.find((id) => !state.answers[id]) ?? null;
  },
  isLegalMove(state, move) {
    if (move.type !== 'trivia.answer') return false;
    const question = state.questions[state.index];
    return !!question && !state.answers[move.playerId] && question.choices.includes(String(move.payload.choice));
  },
  applyMove(state, move) {
    const question = state.questions[state.index];
    const next: TriviaState = {
      ...state,
      answers: { ...state.answers, [move.playerId]: String(move.payload.choice) },
      scores: { ...state.scores },
    };
    if (String(move.payload.choice) === question.answer) {
      next.scores[move.playerId] = (next.scores[move.playerId] ?? 0) + 10;
    }
    if (next.players.every((id) => next.answers[id])) {
      next.index += 1;
      next.answers = {};
    }
    return next;
  },
  isTerminal(state) {
    return state.index >= state.questions.length;
  },
  winnerIds(state) {
    if (!this.isTerminal(state)) return [];
    const best = Math.max(...Object.values(state.scores));
    return state.players.filter((id) => state.scores[id] === best);
  },
  botMove(state, botId) {
    const question = state.questions[state.index];
    if (!question || state.answers[botId]) return null;
    return { playerId: botId, type: 'trivia.answer', payload: { choice: question.answer } };
  },
};

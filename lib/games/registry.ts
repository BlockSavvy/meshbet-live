import { chessGame } from './packs/chess';
import { pickemBlitzGame } from './packs/pickemBlitz';
import { propDuelGame } from './packs/propDuel';
import { sideGames } from './packs/sideGames';
import { triviaGame } from './packs/trivia';
import type { GameDefinition, GameId } from './types';

export const GAME_PACK: Array<GameDefinition<any>> = [
  propDuelGame,
  pickemBlitzGame,
  triviaGame,
  sideGames,
  chessGame,
];

export function getGame(id: GameId): GameDefinition<any> {
  const game = GAME_PACK.find((item) => item.id === id);
  if (!game) {
    throw new Error(`Unknown game: ${id}`);
  }
  return game;
}

export type GameId =
  | 'prop-duel'
  | 'pickem-blitz'
  | 'trivia-showdown'
  | 'side-games'
  | 'chess';

export type PlayMode = 'mesh' | 'pass' | 'solo';

export interface GamePlayer {
  id: string;
  nickname: string;
  isBot?: boolean;
}

export interface GameMove {
  playerId: string;
  type: string;
  payload: Record<string, unknown>;
}

export interface GameDefinition<S = unknown> {
  id: GameId;
  name: string;
  blurb: string;
  minPlayers: number;
  maxPlayers: number;
  createState: (players: GamePlayer[], options?: Record<string, unknown>) => S;
  currentPlayerId: (state: S) => string | null;
  applyMove: (state: S, move: GameMove) => S;
  isLegalMove: (state: S, move: GameMove) => boolean;
  isTerminal: (state: S) => boolean;
  winnerIds: (state: S) => string[];
  botMove?: (state: S, botId: string) => GameMove | null;
}

export type ChallengeStatus = 'pending' | 'accepted' | 'declined' | 'expired';

export interface Challenge {
  id: string;
  gameId: GameId;
  fromId: string;
  fromNickname: string;
  toId: string;
  toNickname: string;
  status: ChallengeStatus;
  createdAt: number;
  expiresAt: number;
  sessionId?: string;
}

export type SessionStatus = 'active' | 'completed' | 'forfeit' | 'timeout';

export interface GameSession<S = unknown> {
  id: string;
  gameId: GameId;
  mode: PlayMode;
  players: GamePlayer[];
  state: S;
  status: SessionStatus;
  turnDeadline: number;
  winnerIds: string[];
  rematchOf?: string;
  createdAt: number;
  updatedAt: number;
}

export const TURN_TIMEOUT_MS = 90_000;
export const CHALLENGE_TIMEOUT_MS = 45_000;

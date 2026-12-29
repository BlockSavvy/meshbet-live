import { EventLog, replayEvents, type SyncEvent } from '../sync/eventLog';
import { getGame } from './registry';
import {
  CHALLENGE_TIMEOUT_MS,
  TURN_TIMEOUT_MS,
  type Challenge,
  type GameId,
  type GameMove,
  type GamePlayer,
  type GameSession,
  type PlayMode,
} from './types';

export interface EngineSnapshot {
  challenges: Challenge[];
  sessions: GameSession[];
}

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export class GamesEngine {
  private challenges = new Map<string, Challenge>();
  private sessions = new Map<string, GameSession>();
  private log: EventLog<Record<string, unknown>>;
  private listeners: Array<() => void> = [];

  constructor(private readonly localPeerId: string) {
    this.log = new EventLog(localPeerId);
  }

  onChange(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((item) => item !== listener);
    };
  }

  snapshot(): EngineSnapshot {
    this.expireChallenges();
    this.timeoutSessions();
    return {
      challenges: Array.from(this.challenges.values()),
      sessions: Array.from(this.sessions.values()),
    };
  }

  createChallenge(params: {
    gameId: GameId;
    from: GamePlayer;
    to: GamePlayer;
    now?: number;
  }): Challenge {
    const now = params.now ?? Date.now();
    const challenge: Challenge = {
      id: createId('chal'),
      gameId: params.gameId,
      fromId: params.from.id,
      fromNickname: params.from.nickname,
      toId: params.to.id,
      toNickname: params.to.nickname,
      status: 'pending',
      createdAt: now,
      expiresAt: now + CHALLENGE_TIMEOUT_MS,
    };
    this.challenges.set(challenge.id, challenge);
    this.emit();
    return challenge;
  }

  ingestChallenge(challenge: Challenge): void {
    const existing = this.challenges.get(challenge.id);
    if (existing && existing.status !== 'pending') return;
    this.challenges.set(challenge.id, challenge);
    this.emit();
  }

  declineChallenge(challengeId: string): Challenge | null {
    const challenge = this.challenges.get(challengeId);
    if (!challenge || challenge.status !== 'pending') return null;
    challenge.status = 'declined';
    this.emit();
    return challenge;
  }

  acceptChallenge(challengeId: string, now: number = Date.now()): GameSession | null {
    const challenge = this.challenges.get(challengeId);
    if (!challenge || challenge.status !== 'pending') return null;
    if (now > challenge.expiresAt) {
      challenge.status = 'expired';
      this.emit();
      return null;
    }
    challenge.status = 'accepted';
    const session = this.startSession({
      gameId: challenge.gameId,
      mode: 'mesh',
      players: [
        { id: challenge.fromId, nickname: challenge.fromNickname },
        { id: challenge.toId, nickname: challenge.toNickname },
      ],
      now,
    });
    challenge.sessionId = session.id;
    this.emit();
    return session;
  }

  ingestSession(session: GameSession): void {
    this.sessions.set(session.id, session);
    this.emit();
  }

  startSession(params: {
    gameId: GameId;
    mode: PlayMode;
    players: GamePlayer[];
    options?: Record<string, unknown>;
    rematchOf?: string;
    now?: number;
  }): GameSession {
    const game = getGame(params.gameId);
    const now = params.now ?? Date.now();
    const session: GameSession = {
      id: createId('game'),
      gameId: params.gameId,
      mode: params.mode,
      players: params.players,
      state: game.createState(params.players, params.options),
      status: 'active',
      turnDeadline: now + TURN_TIMEOUT_MS,
      winnerIds: [],
      rematchOf: params.rematchOf,
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(session.id, session);
    this.emit();
    return session;
  }

  applyLocalMove(sessionId: string, move: GameMove, now: number = Date.now()): SyncEvent<Record<string, unknown>> | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.status !== 'active') return null;
    const game = getGame(session.gameId);
    if (game.currentPlayerId(session.state) && game.currentPlayerId(session.state) !== move.playerId) {
      return null;
    }
    if (!game.isLegalMove(session.state, move)) return null;

    const event = this.log.append({
      eventId: createId('evt'),
      gameId: sessionId,
      type: 'MOVE',
      actorId: move.playerId,
      payload: move as unknown as Record<string, unknown>,
      now,
    });
    if (!event) return null;
    this.rebuildSession(sessionId, now);
    return event;
  }

  ingestEvent(event: SyncEvent<Record<string, unknown>>, now: number = Date.now()): boolean {
    const added = this.log.merge(event);
    if (!added) return false;
    if (this.sessions.has(event.gameId)) {
      this.rebuildSession(event.gameId, now);
    }
    this.emit();
    return true;
  }

  playBotTurn(sessionId: string, now: number = Date.now()): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.status !== 'active') return;
    const game = getGame(session.gameId);
    const current = game.currentPlayerId(session.state);
    const bot = session.players.find((player) => player.id === current && player.isBot);
    if (!bot || !game.botMove) return;
    const move = game.botMove(session.state, bot.id);
    if (move) this.applyLocalMove(sessionId, move, now);
  }

  forfeit(sessionId: string, playerId: string, now: number = Date.now()): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.status !== 'active') return;
    session.status = 'forfeit';
    session.winnerIds = session.players.filter((player) => player.id !== playerId).map((player) => player.id);
    session.updatedAt = now;
    this.emit();
  }

  rematch(sessionId: string, now: number = Date.now()): GameSession | null {
    const previous = this.sessions.get(sessionId);
    if (!previous) return null;
    return this.startSession({
      gameId: previous.gameId,
      mode: previous.mode,
      players: previous.players,
      rematchOf: previous.id,
      now,
    });
  }

  eventsFor(sessionId: string): SyncEvent<Record<string, unknown>>[] {
    return this.log.list(sessionId);
  }

  private rebuildSession(sessionId: string, now: number): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    const game = getGame(session.gameId);
    const events = this.log.list(sessionId).filter((event) => event.type === 'MOVE');
    const state = replayEvents(game.createState(session.players), events, (current, event) => {
      const move = event.payload as unknown as GameMove;
      if (!game.isLegalMove(current, move)) return current;
      return game.applyMove(current, move);
    });
    session.state = state;
    session.updatedAt = now;
    session.turnDeadline = now + TURN_TIMEOUT_MS;
    if (game.isTerminal(state)) {
      session.status = 'completed';
      session.winnerIds = game.winnerIds(state);
    }
    this.emit();
  }

  private expireChallenges(now: number = Date.now()): void {
    for (const challenge of this.challenges.values()) {
      if (challenge.status === 'pending' && now > challenge.expiresAt) {
        challenge.status = 'expired';
      }
    }
  }

  private timeoutSessions(now: number = Date.now()): void {
    for (const session of this.sessions.values()) {
      if (session.status !== 'active' || now <= session.turnDeadline) continue;
      const game = getGame(session.gameId);
      const current = game.currentPlayerId(session.state);
      session.status = 'timeout';
      session.winnerIds = session.players.filter((player) => player.id !== current).map((player) => player.id);
      session.updatedAt = now;
    }
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }
}

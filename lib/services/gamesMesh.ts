import { bitchatService } from './bitchat';
import { deviceKeyService } from './deviceKey';
import { getMeshNickname } from './identity';
import { GamesEngine } from '../games/engine';
import type { Challenge, GameId, GameMove, GameSession, PlayMode } from '../games/types';
import type { SyncEvent } from '../sync/eventLog';

type Listener = () => void;

class GamesMeshService {
  private engine: GamesEngine | null = null;
  private listeners: Listener[] = [];
  private unsubMessage: (() => void) | null = null;
  private started = false;

  async initialize(): Promise<GamesEngine> {
    await deviceKeyService.ensureKey();
    await bitchatService.ensureStarted();
    if (!this.engine) {
      this.engine = new GamesEngine(bitchatService.localPeerId || 'local');
      this.engine.onChange(() => this.emit());
    }
    if (!this.started) {
      this.unsubMessage = bitchatService.onMessage((message) => {
        this.handleRaw(message.content);
      });
      bitchatService.registerProtocolHandler('game', (data) => {
        this.handleRaw(data);
      });
      this.started = true;
    }
    return this.engine;
  }

  getEngine(): GamesEngine | null {
    return this.engine;
  }

  onChange(listener: Listener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((item) => item !== listener);
    };
  }

  async nearby() {
    await this.initialize();
    return bitchatService.getConnectedPeers();
  }

  async challengePeer(gameId: GameId, peer: { peerID: string; nickname: string }): Promise<Challenge | null> {
    const engine = await this.initialize();
    const nickname = await getMeshNickname();
    const challenge = engine.createChallenge({
      gameId,
      from: { id: bitchatService.localPeerId, nickname },
      to: { id: peer.peerID, nickname: peer.nickname },
    });
    await bitchatService.sendProtocol('GAME_CHALLENGE', challenge, peer.peerID);
    return challenge;
  }

  async acceptChallenge(challengeId: string): Promise<GameSession | null> {
    const engine = await this.initialize();
    const session = engine.acceptChallenge(challengeId);
    const challenge = engine.snapshot().challenges.find((item) => item.id === challengeId);
    if (challenge) {
      await bitchatService.sendProtocol('GAME_ACCEPT', { challengeId, session }, challenge.fromId);
    }
    return session;
  }

  async declineChallenge(challengeId: string): Promise<void> {
    const engine = await this.initialize();
    const challenge = engine.declineChallenge(challengeId);
    if (challenge) {
      await bitchatService.sendProtocol('GAME_DECLINE', { challengeId }, challenge.fromId);
    }
  }

  async startLocal(gameId: GameId, mode: PlayMode, options?: Record<string, unknown>): Promise<GameSession> {
    const engine = await this.initialize();
    const nickname = await getMeshNickname();
    const local = { id: bitchatService.localPeerId || 'local', nickname };
    const players =
      mode === 'solo'
        ? [local, { id: 'bot', nickname: 'Practice Bot', isBot: true }]
        : [local, { id: 'guest', nickname: 'Player 2' }];
    return engine.startSession({ gameId, mode, players, options });
  }

  async playMove(sessionId: string, move: GameMove): Promise<void> {
    const engine = await this.initialize();
    const event = engine.applyLocalMove(sessionId, move);
    engine.playBotTurn(sessionId);
    if (event) {
      await bitchatService.sendProtocol('GAME_EVENT', event);
    }
  }

  async forfeit(sessionId: string): Promise<void> {
    const engine = await this.initialize();
    engine.forfeit(sessionId, bitchatService.localPeerId);
    await bitchatService.sendProtocol('GAME_FORFEIT', { sessionId, playerId: bitchatService.localPeerId });
  }

  async rematch(sessionId: string): Promise<GameSession | null> {
    const engine = await this.initialize();
    const session = engine.rematch(sessionId);
    if (session) {
      await bitchatService.sendProtocol('GAME_REMATCH', session);
    }
    return session;
  }

  private handleRaw(raw: string): void {
    if (!this.engine || !raw) return;
    try {
      const parsed = JSON.parse(raw);
      const topic = parsed.topic || parsed.type;
      const payload = parsed.payload ?? parsed;
      if (topic === 'GAME_CHALLENGE' || payload?.fromId) {
        if (payload?.toId && payload.toId !== bitchatService.localPeerId && payload.fromId !== bitchatService.localPeerId) {
          return;
        }
        if (payload?.id && payload?.gameId) {
          this.engine.ingestChallenge(payload as Challenge);
        }
      }
      if (topic === 'GAME_ACCEPT' && payload?.session) {
        const session = payload.session as GameSession;
        this.engine.ingestChallenge({
          ...(this.engine.snapshot().challenges.find((item) => item.id === payload.challengeId) as Challenge),
          status: 'accepted',
          sessionId: session.id,
        });
        this.engine.ingestSession(session);
      }
      if (topic === 'GAME_DECLINE' && payload?.challengeId) {
        this.engine.declineChallenge(payload.challengeId);
      }
      if (topic === 'GAME_EVENT' && payload?.eventId) {
        this.engine.ingestEvent(payload as SyncEvent<Record<string, unknown>>);
      }
      if (topic === 'GAME_FORFEIT' && payload?.sessionId) {
        this.engine.forfeit(payload.sessionId, payload.playerId);
      }
      this.emit();
    } catch {
      // Not a games payload
    }
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }
}

export const gamesMeshService = new GamesMeshService();

import AsyncStorage from '@react-native-async-storage/async-storage';
import { bitchatService } from './bitchat';
import { deviceKeyService } from './deviceKey';
import { notificationService } from './notifications';
import { getMeshNickname } from './identity';
import { identitiesMatch } from '../crypto/deviceKeys';
import {
  createMessageId,
  createNonce,
  computeFanPickSplit,
  parsePickMessage,
  resultHasQuorum,
  scoreConfirmedPicks,
  signingPayload,
  type EventResult,
  type FanPick,
  type LeaderboardRow,
  type PickMessageType,
  type PickSplit,
} from '../protocol/pickProtocol';
import { ReplayGuard } from '../protocol/replayGuard';

export type { EventResult, FanPick, LeaderboardRow, PickSplit };

export interface PickMessage {
  v: number;
  type: PickMessageType;
  pickId: string;
  payload: any;
  timestamp: number;
  nonce: string;
  messageId: string;
  senderPeerId: string;
  senderIdentity: string;
  signature: string;
}

const STORAGE_KEYS = {
  PICKS: 'meshbet_picks',
  RESULTS: 'meshbet_pick_results',
};

class PicksService {
  private picks: Map<string, FanPick> = new Map();
  private results: Map<string, EventResult> = new Map();
  private updateListeners: Array<() => void> = [];
  private unsubPeerConnected: (() => void) | null = null;
  private unsubPickHandler: (() => void) | null = null;
  private initialized = false;
  private replayGuard = new ReplayGuard();

  async initialize(): Promise<void> {
    await this.load();
    await deviceKeyService.ensureKey();

    if (this.initialized) {
      return;
    }

    this.unsubPickHandler = bitchatService.registerPickHandler((data: string) => {
      void this.handleIncomingMessage(data);
    });

    this.unsubPeerConnected = bitchatService.onPeerConnected(() => {
      void this.broadcastLocalPicks();
    });

    this.initialized = true;
  }

  private pickKey(pick: Pick<FanPick, 'eventId' | 'identity'>): string {
    return `${pick.eventId}::${pick.identity.toLowerCase()}`;
  }

  private async load(): Promise<void> {
    try {
      const storedPicks = await AsyncStorage.getItem(STORAGE_KEYS.PICKS);
      if (storedPicks) {
        const picks: FanPick[] = JSON.parse(storedPicks);
        picks.forEach((pick) => this.picks.set(this.pickKey(pick), pick));
      }
      const storedResults = await AsyncStorage.getItem(STORAGE_KEYS.RESULTS);
      if (storedResults) {
        const results: EventResult[] = JSON.parse(storedResults);
        results.forEach((result) => this.results.set(result.eventId, result));
      }
    } catch (error) {
      console.error('[Picks] Failed to load:', error);
    }
  }

  private async save(): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.PICKS, JSON.stringify(Array.from(this.picks.values())));
      await AsyncStorage.setItem(STORAGE_KEYS.RESULTS, JSON.stringify(Array.from(this.results.values())));
    } catch (error) {
      console.error('[Picks] Failed to save:', error);
    }
  }

  private async broadcastSignedMessage(params: {
    type: PickMessageType;
    pickId: string;
    payload: any;
    senderPeerId: string;
    senderIdentity: string;
  }): Promise<PickMessage | null> {
    const timestamp = Date.now();
    const nonce = createNonce();
    const messageId = createMessageId();
    const signature = await deviceKeyService.signMessage(
      signingPayload({
        type: params.type,
        pickId: params.pickId,
        timestamp,
        nonce,
        senderIdentity: params.senderIdentity,
        payload: params.payload,
      })
    );

    if (!signature) {
      return null;
    }

    const message: PickMessage = {
      v: 1,
      type: params.type,
      pickId: params.pickId,
      payload: params.payload,
      timestamp,
      nonce,
      messageId,
      senderPeerId: params.senderPeerId,
      senderIdentity: params.senderIdentity,
      signature,
    };

    this.replayGuard.remember({
      messageId,
      nonce,
      senderKey: params.senderIdentity.toLowerCase(),
    });

    await bitchatService.sendProtocol(params.type, message);
    return message;
  }

  private async broadcastLocalPicks(): Promise<void> {
    const identity = deviceKeyService.getIdentity();
    if (!identity) return;
    for (const pick of this.picks.values()) {
      if (identitiesMatch(pick.identity, identity)) {
        await this.broadcastSignedMessage({
          type: 'PICK_CAST',
          pickId: pick.id,
          payload: pick,
          senderPeerId: pick.peerId,
          senderIdentity: identity,
        });
      }
    }
  }

  async castPick(params: {
    eventId: string;
    eventName: string;
    sport: string;
    selection: string;
  }): Promise<FanPick | null> {
    const identity = await deviceKeyService.ensureKey();
    if (!identity) return null;

    const nickname = await getMeshNickname();
    const pick: FanPick = {
      id: `pick_${params.eventId}_${identity.slice(0, 12)}`,
      eventId: params.eventId,
      eventName: params.eventName,
      sport: params.sport,
      identity,
      nickname,
      peerId: bitchatService.localPeerId || 'local',
      selection: params.selection,
      createdAt: Date.now(),
    };

    this.picks.set(this.pickKey(pick), pick);
    await this.save();

    const signed = await this.broadcastSignedMessage({
      type: 'PICK_CAST',
      pickId: pick.id,
      payload: pick,
      senderPeerId: pick.peerId,
      senderIdentity: identity,
    });
    if (signed) {
      pick.signature = signed.signature;
      this.picks.set(this.pickKey(pick), pick);
      await this.save();
    }

    this.notify();
    return pick;
  }

  async proposeResult(eventId: string, eventName: string, winnerSelection: string): Promise<boolean> {
    const identity = await deviceKeyService.ensureKey();
    if (!identity || !winnerSelection) return false;

    const existing = this.results.get(eventId);
    if (existing?.status === 'confirmed') {
      return false;
    }

    if (
      existing &&
      existing.status !== 'disputed' &&
      existing.winnerSelection !== winnerSelection &&
      !identitiesMatch(existing.proposedBy, identity)
    ) {
      existing.status = 'disputed';
      await this.save();
      await this.broadcastSignedMessage({
        type: 'PICK_RESULT_PROPOSE',
        pickId: eventId,
        payload: { eventId, winnerSelection, disputed: true },
        senderPeerId: bitchatService.localPeerId || 'local',
        senderIdentity: identity,
      });
      this.notify();
      return false;
    }

    const result: EventResult = {
      eventId,
      eventName,
      winnerSelection,
      proposedBy: identity,
      confirmations: Array.from(new Set([...(existing?.confirmations ?? []), identity.toLowerCase()])),
      status: 'pending',
    };

    const participants = this.getEventPicks(eventId).length;
    if (resultHasQuorum(result, Math.max(participants, 1))) {
      result.status = 'confirmed';
      result.confirmedAt = Date.now();
    }

    this.results.set(eventId, result);
    await this.save();
    await this.broadcastSignedMessage({
      type: 'PICK_RESULT_PROPOSE',
      pickId: eventId,
      payload: result,
      senderPeerId: bitchatService.localPeerId || 'local',
      senderIdentity: identity,
    });
    this.notify();

    if (result.status === 'confirmed') {
      await this.notifyLocalScore(eventId, winnerSelection);
    }
    return true;
  }

  async confirmResult(eventId: string): Promise<boolean> {
    const identity = await deviceKeyService.ensureKey();
    const result = this.results.get(eventId);
    if (!identity || !result || result.status === 'confirmed') {
      return false;
    }

    result.confirmations = Array.from(new Set([...result.confirmations, identity.toLowerCase()]));
    const participants = this.getEventPicks(eventId).length;
    if (resultHasQuorum(result, Math.max(participants, 1))) {
      result.status = 'confirmed';
      result.confirmedAt = Date.now();
    }

    this.results.set(eventId, result);
    await this.save();
    await this.broadcastSignedMessage({
      type: 'PICK_RESULT_CONFIRM',
      pickId: eventId,
      payload: { eventId, winnerSelection: result.winnerSelection, confirmedBy: identity },
      senderPeerId: bitchatService.localPeerId || 'local',
      senderIdentity: identity,
    });
    this.notify();

    if (result.status === 'confirmed') {
      await this.notifyLocalScore(eventId, result.winnerSelection);
    }
    return true;
  }

  private async notifyLocalScore(eventId: string, winnerSelection: string): Promise<void> {
    const identity = deviceKeyService.getIdentity();
    const mine = this.getMyPicks().find((pick) => pick.eventId === eventId);
    if (!mine || !identity) return;
    await notificationService.notifyPickScored(mine.selection === winnerSelection, mine.eventName);
  }

  async handleIncomingMessage(data: string): Promise<void> {
    try {
      const parsed = typeof data === 'string' ? parsePickMessage(data) ?? safeParsePick(data) : null;
      if (!parsed) return;
      const message = parsed as PickMessage;
      const verified = await this.verifyIncomingMessage(message);
      if (!verified) return;

      switch (message.type) {
        case 'PICK_CAST':
          await this.handlePickCast(message);
          break;
        case 'PICK_RESULT_PROPOSE':
          await this.handleResultPropose(message);
          break;
        case 'PICK_RESULT_CONFIRM':
          await this.handleResultConfirm(message);
          break;
      }
    } catch {
      // Not a pick message
    }
  }

  private async verifyIncomingMessage(message: PickMessage): Promise<boolean> {
    if (!message.signature || !message.senderIdentity || !message.pickId || !message.type) {
      return false;
    }

    const replay = this.replayGuard.accept({
      messageId: message.messageId || `${message.pickId}:${message.type}:${message.timestamp}`,
      nonce: message.nonce,
      senderKey: message.senderIdentity.toLowerCase(),
      timestamp: message.timestamp,
    });
    if (!replay.ok) return false;

    const payload = signingPayload({
      type: message.type,
      pickId: message.pickId,
      timestamp: message.timestamp,
      nonce: message.nonce || '',
      senderIdentity: message.senderIdentity,
      payload: message.payload || {},
    });

    return deviceKeyService.verifyMessage(payload, message.signature, message.senderIdentity);
  }

  private async handlePickCast(message: PickMessage): Promise<void> {
    const pick = message.payload as FanPick;
    if (!pick?.eventId || !identitiesMatch(pick.identity, message.senderIdentity)) {
      return;
    }

    const key = this.pickKey(pick);
    const existing = this.picks.get(key);
    if (existing && existing.createdAt > pick.createdAt) {
      return;
    }

    this.picks.set(key, pick);
    await this.save();
    this.notify();

    const myIdentity = deviceKeyService.getIdentity();
    if (!identitiesMatch(myIdentity, pick.identity)) {
      await notificationService.notifyPickReceived(pick.nickname, pick.eventName, pick.selection);
    }
  }

  private async handleResultPropose(message: PickMessage): Promise<void> {
    const payload = message.payload as EventResult & { disputed?: boolean; winnerSelection?: string };
    if (!payload?.eventId) return;

    if (payload.disputed) {
      const existing = this.results.get(payload.eventId);
      if (existing && existing.status !== 'confirmed') {
        existing.status = 'disputed';
        await this.save();
        this.notify();
      }
      return;
    }

    const existing = this.results.get(payload.eventId);
    if (existing?.status === 'confirmed') return;

    if (
      existing &&
      existing.winnerSelection !== payload.winnerSelection &&
      !identitiesMatch(existing.proposedBy, message.senderIdentity)
    ) {
      existing.status = 'disputed';
      await this.save();
      this.notify();
      return;
    }

    const result: EventResult = {
      eventId: payload.eventId,
      eventName: payload.eventName || existing?.eventName || payload.eventId,
      winnerSelection: payload.winnerSelection,
      proposedBy: message.senderIdentity,
      confirmations: Array.from(
        new Set([...(existing?.confirmations ?? []), ...(payload.confirmations ?? []), message.senderIdentity.toLowerCase()])
      ),
      status: 'pending',
    };

    const participants = this.getEventPicks(result.eventId).length;
    if (resultHasQuorum(result, Math.max(participants, 1))) {
      result.status = 'confirmed';
      result.confirmedAt = Date.now();
    }

    this.results.set(result.eventId, result);
    await this.save();
    this.notify();
  }

  private async handleResultConfirm(message: PickMessage): Promise<void> {
    const eventId = message.payload?.eventId as string | undefined;
    const winnerSelection = message.payload?.winnerSelection as string | undefined;
    if (!eventId) return;
    const result = this.results.get(eventId);
    if (!result || result.status === 'confirmed') return;
    if (winnerSelection && winnerSelection !== result.winnerSelection) {
      result.status = 'disputed';
      await this.save();
      this.notify();
      return;
    }

    result.confirmations = Array.from(new Set([...result.confirmations, message.senderIdentity.toLowerCase()]));
    const participants = this.getEventPicks(eventId).length;
    if (resultHasQuorum(result, Math.max(participants, 1))) {
      result.status = 'confirmed';
      result.confirmedAt = Date.now();
    }
    this.results.set(eventId, result);
    await this.save();
    this.notify();
  }

  private notify(): void {
    this.updateListeners.forEach((listener) => listener());
  }

  onUpdate(callback: () => void): () => void {
    this.updateListeners.push(callback);
    return () => {
      const index = this.updateListeners.indexOf(callback);
      if (index > -1) this.updateListeners.splice(index, 1);
    };
  }

  getAllPicks(): FanPick[] {
    return Array.from(this.picks.values());
  }

  getEventPicks(eventId: string): FanPick[] {
    return this.getAllPicks().filter((pick) => pick.eventId === eventId);
  }

  getMyPicks(): FanPick[] {
    const identity = deviceKeyService.getIdentity();
    if (!identity) return [];
    return this.getAllPicks().filter((pick) => identitiesMatch(pick.identity, identity));
  }

  getMyPick(eventId: string): FanPick | undefined {
    return this.getMyPicks().find((pick) => pick.eventId === eventId);
  }

  getResult(eventId: string): EventResult | undefined {
    return this.results.get(eventId);
  }

  getAllResults(): EventResult[] {
    return Array.from(this.results.values());
  }

  getFanSplit(eventId: string, options: string[]): PickSplit[] {
    return computeFanPickSplit(this.getAllPicks(), eventId, options);
  }

  getLeaderboard(): LeaderboardRow[] {
    return scoreConfirmedPicks(this.getAllPicks(), this.getAllResults()).leaderboard;
  }

  getMyStats(): { points: number; streak: number; picks: number; correct: number } {
    const identity = deviceKeyService.getIdentity();
    const row = this.getLeaderboard().find((item) => identitiesMatch(item.identity, identity));
    return {
      points: row?.points ?? 0,
      streak: row?.streak ?? 0,
      picks: this.getMyPicks().length,
      correct: row?.correct ?? 0,
    };
  }

  getRecentScored() {
    const identity = deviceKeyService.getIdentity();
    return scoreConfirmedPicks(this.getAllPicks(), this.getAllResults()).scored.filter((pick) =>
      identitiesMatch(pick.identity, identity)
    );
  }
}

function safeParsePick(data: string): Record<string, any> | null {
  try {
    const parsed = JSON.parse(data);
    if (parsed && typeof parsed.pickId === 'string' && typeof parsed.type === 'string') {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export const picksService = new PicksService();

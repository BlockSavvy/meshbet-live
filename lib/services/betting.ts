import AsyncStorage from '@react-native-async-storage/async-storage';
import { bitchatService } from './bitchat';
import { walletService } from './wallet';
import { notificationService } from './notifications';
import { feeService, FeeBreakdown } from './fees';
import { getMeshNickname } from './identity';
import {
  addressesMatch,
  createMessageId,
  createNonce,
  parseBetMessage,
  reconcileSettlement,
  serializeBetMessage,
  signingPayload,
} from '../protocol/betProtocol';
import { ReplayGuard } from '../protocol/replayGuard';
import { computePlayChipBalance, ChipBalance } from '../protocol/chips';

export type BetStatus = 'open' | 'pending' | 'accepted' | 'settled' | 'cancelled' | 'disputed';
export type BetOutcome = 'pending' | 'win' | 'loss' | 'push' | 'cancelled';

export interface BetParticipant {
  peerId: string;
  nickname: string;
  walletAddress: string;
  selection: string;
  signature?: string;
}

export interface Bet {
  id: string;
  createdAt: number;
  expiresAt: number;
  eventId: string;
  eventName: string;
  sport: string;

  creator: BetParticipant;
  opponent?: BetParticipant;

  amount: number;
  currency: 'SAT' | 'ETH' | 'USDC';

  creatorSelection: string;
  opponentSelection: string;
  odds: number;

  status: BetStatus;
  outcome?: BetOutcome;
  settledAt?: number;
  winnerSelection?: string;
  proposedWinner?: string;
  proposedBy?: string;
  settlementConfirmations?: string[];

  meshRoomId?: string;
  transactionHash?: string;

  feeBreakdown?: FeeBreakdown;
  winnerPayout?: number;
}

export type BetMessageType =
  | 'BET_PROPOSAL'
  | 'BET_ACCEPT'
  | 'BET_REJECT'
  | 'BET_CANCEL'
  | 'BET_SETTLE'
  | 'BET_SETTLE_PROPOSE'
  | 'BET_SETTLE_CONFIRM'
  | 'BET_DISPUTE'
  | 'BET_SYNC';

export interface BetMessage {
  v: number;
  type: BetMessageType;
  betId: string;
  payload: any;
  timestamp: number;
  nonce: string;
  messageId: string;
  senderPeerId: string;
  senderWallet: string;
  signature: string;
}

const STORAGE_KEYS = {
  BETS: 'meshbet_bets',
  PENDING_MESSAGES: 'meshbet_pending_messages',
};

class BettingService {
  private bets: Map<string, Bet> = new Map();
  private messageListeners: ((message: BetMessage) => void)[] = [];
  private betUpdateListeners: ((bet: Bet) => void)[] = [];
  private syncInterval: ReturnType<typeof setInterval> | null = null;
  private unsubPeerConnected: (() => void) | null = null;
  private unsubBetHandler: (() => void) | null = null;
  private initialized = false;
  private replayGuard = new ReplayGuard();

  async initialize(): Promise<void> {
    await this.loadBets();

    if (this.initialized) {
      return;
    }

    this.unsubBetHandler = bitchatService.registerBetHandler((data: string) => {
      void this.handleIncomingMessage(data);
    });

    this.unsubPeerConnected = bitchatService.onPeerConnected(() => {
      void this.broadcastOpenBets();
    });

    this.syncInterval = setInterval(() => {
      void this.broadcastOpenBets();
    }, 20000);

    this.initialized = true;
    console.log('[Betting] Service initialized with protocol handler');
  }

  private async broadcastOpenBets(): Promise<void> {
    const openBets = this.getOpenBets();
    const wallet = walletService.getAddress();

    for (const bet of openBets) {
      if (bet.creator.walletAddress === wallet) {
        await this.broadcastSignedMessage({
          type: 'BET_PROPOSAL',
          betId: bet.id,
          payload: bet,
          senderPeerId: bet.creator.peerId,
          senderWallet: wallet || '',
        });
      }
    }
  }

  private async loadBets(): Promise<void> {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEYS.BETS);
      if (stored) {
        const betsArray: Bet[] = JSON.parse(stored);
        betsArray.forEach((bet) => this.bets.set(bet.id, bet));
      }
    } catch (error) {
      console.error('[Betting] Failed to load bets:', error);
    }
  }

  private async saveBets(): Promise<void> {
    try {
      const betsArray = Array.from(this.bets.values());
      await AsyncStorage.setItem(STORAGE_KEYS.BETS, JSON.stringify(betsArray));
    } catch (error) {
      console.error('[Betting] Failed to save bets:', error);
    }
  }

  private generateBetId(): string {
    return `bet_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private async signFields(fields: {
    type: string;
    betId: string;
    timestamp: number;
    nonce: string;
    senderWallet: string;
    payload: Record<string, unknown>;
  }): Promise<string> {
    const signature = await walletService.signMessage(signingPayload(fields));
    return signature || '';
  }

  private async broadcastSignedMessage(params: {
    type: BetMessageType;
    betId: string;
    payload: any;
    senderPeerId: string;
    senderWallet: string;
  }): Promise<BetMessage | null> {
    const timestamp = Date.now();
    const nonce = createNonce();
    const messageId = createMessageId();
    const signature = await this.signFields({
      type: params.type,
      betId: params.betId,
      timestamp,
      nonce,
      senderWallet: params.senderWallet,
      payload: params.payload,
    });

    if (!signature) {
      console.error('[Betting] Unable to sign message', params.type);
      return null;
    }

    const message: BetMessage = {
      v: 1,
      type: params.type,
      betId: params.betId,
      payload: params.payload,
      timestamp,
      nonce,
      messageId,
      senderPeerId: params.senderPeerId,
      senderWallet: params.senderWallet,
      signature,
    };

    this.replayGuard.remember({
      messageId,
      nonce,
      senderKey: params.senderWallet.toLowerCase(),
    });

    await bitchatService.sendProtocol(params.type, message);
    console.log('[Betting] Broadcast message:', message.type);
    return message;
  }

  async createBet(params: {
    eventId: string;
    eventName: string;
    sport: string;
    selection: string;
    opponentSelection: string;
    amount: number;
    currency: 'SAT' | 'ETH' | 'USDC';
    odds: number;
    expiresInMinutes?: number;
  }): Promise<Bet | null> {
    const wallet = await walletService.loadExistingWallet();
    if (!wallet) {
      console.error('[Betting] No wallet found');
      return null;
    }

    const betId = this.generateBetId();
    const now = Date.now();
    const expiresAt = now + (params.expiresInMinutes || 30) * 60 * 1000;
    const nickname = await getMeshNickname();

    const bet: Bet = {
      id: betId,
      createdAt: now,
      expiresAt,
      eventId: params.eventId,
      eventName: params.eventName,
      sport: params.sport,
      creator: {
        peerId: bitchatService.localPeerId || 'local',
        nickname,
        walletAddress: wallet.address,
        selection: params.selection,
      },
      amount: params.amount,
      currency: params.currency,
      creatorSelection: params.selection,
      opponentSelection: params.opponentSelection,
      odds: params.odds,
      status: 'open',
    };

    this.bets.set(betId, bet);
    await this.saveBets();

    const signed = await this.broadcastSignedMessage({
      type: 'BET_PROPOSAL',
      betId,
      payload: bet,
      senderPeerId: bet.creator.peerId,
      senderWallet: wallet.address,
    });

    if (signed) {
      bet.creator.signature = signed.signature;
      await this.saveBets();
    }

    this.notifyBetUpdate(bet);
    return bet;
  }

  async acceptBet(betId: string): Promise<boolean> {
    const bet = this.bets.get(betId);
    if (!bet || bet.status !== 'open') {
      return false;
    }

    const wallet = await walletService.loadExistingWallet();
    if (!wallet) {
      return false;
    }

    if (addressesMatch(bet.creator.walletAddress, wallet.address)) {
      return false;
    }

    const now = Date.now();
    if (now > bet.expiresAt) {
      bet.status = 'cancelled';
      await this.saveBets();
      return false;
    }

    const nickname = await getMeshNickname();
    bet.opponent = {
      peerId: bitchatService.localPeerId || 'local',
      nickname,
      walletAddress: wallet.address,
      selection: bet.opponentSelection,
    };
    bet.status = 'accepted';

    await this.saveBets();

    const signed = await this.broadcastSignedMessage({
      type: 'BET_ACCEPT',
      betId,
      payload: { opponent: bet.opponent },
      senderPeerId: bet.opponent.peerId,
      senderWallet: wallet.address,
    });

    if (signed && bet.opponent) {
      bet.opponent.signature = signed.signature;
      await this.saveBets();
    }

    this.notifyBetUpdate(bet);
    return true;
  }

  async proposeSettlement(betId: string, winnerSelection: string): Promise<boolean> {
    const bet = this.bets.get(betId);
    if (!bet || (bet.status !== 'accepted' && bet.status !== 'pending' && bet.status !== 'disputed')) {
      return false;
    }

    const wallet = await walletService.loadExistingWallet();
    if (!wallet || !this.isParticipant(bet, wallet.address)) {
      return false;
    }

    const reconciled = reconcileSettlement(
      {
        creatorWallet: bet.creator.walletAddress,
        opponentWallet: bet.opponent?.walletAddress,
        creatorSelection: bet.creatorSelection,
        opponentSelection: bet.opponentSelection,
      },
      winnerSelection,
      wallet.address
    );
    if (!reconciled) {
      return false;
    }

    if (bet.proposedWinner && bet.proposedWinner !== winnerSelection && !addressesMatch(bet.proposedBy, wallet.address)) {
      bet.status = 'disputed';
      await this.saveBets();
      await this.broadcastSignedMessage({
        type: 'BET_DISPUTE',
        betId,
        payload: { proposedWinner: winnerSelection, existingWinner: bet.proposedWinner },
        senderPeerId: bitchatService.localPeerId || 'local',
        senderWallet: wallet.address,
      });
      this.notifyBetUpdate(bet);
      return false;
    }

    bet.proposedWinner = winnerSelection;
    bet.proposedBy = wallet.address;
    bet.status = 'pending';
    bet.settlementConfirmations = Array.from(new Set([...(bet.settlementConfirmations || []), wallet.address.toLowerCase()]));
    await this.saveBets();

    await this.broadcastSignedMessage({
      type: 'BET_SETTLE_PROPOSE',
      betId,
      payload: { winnerSelection, proposedBy: wallet.address },
      senderPeerId: bitchatService.localPeerId || 'local',
      senderWallet: wallet.address,
    });

    if (this.hasMutualConfirmation(bet)) {
      await this.applySettlement(bet, winnerSelection, wallet.address, true);
    } else {
      this.notifyBetUpdate(bet);
    }
    return true;
  }

  async confirmSettlement(betId: string): Promise<boolean> {
    const bet = this.bets.get(betId);
    if (!bet || !bet.proposedWinner) {
      return false;
    }

    const wallet = await walletService.loadExistingWallet();
    if (!wallet || !this.isParticipant(bet, wallet.address)) {
      return false;
    }

    bet.settlementConfirmations = Array.from(
      new Set([...(bet.settlementConfirmations || []), wallet.address.toLowerCase()])
    );

    await this.broadcastSignedMessage({
      type: 'BET_SETTLE_CONFIRM',
      betId,
      payload: { winnerSelection: bet.proposedWinner, confirmedBy: wallet.address },
      senderPeerId: bitchatService.localPeerId || 'local',
      senderWallet: wallet.address,
    });

    if (this.hasMutualConfirmation(bet)) {
      await this.applySettlement(bet, bet.proposedWinner, wallet.address, true);
    } else {
      bet.status = 'pending';
      await this.saveBets();
      this.notifyBetUpdate(bet);
    }

    return true;
  }

  async settleBet(betId: string, winnerSelection: string): Promise<boolean> {
    return this.proposeSettlement(betId, winnerSelection);
  }

  async disputeBet(betId: string): Promise<boolean> {
    const bet = this.bets.get(betId);
    if (!bet || (bet.status !== 'accepted' && bet.status !== 'pending')) {
      return false;
    }

    const wallet = await walletService.loadExistingWallet();
    if (!wallet || !this.isParticipant(bet, wallet.address)) {
      return false;
    }

    bet.status = 'disputed';
    await this.saveBets();
    await this.broadcastSignedMessage({
      type: 'BET_DISPUTE',
      betId,
      payload: { disputedBy: wallet.address },
      senderPeerId: bitchatService.localPeerId || 'local',
      senderWallet: wallet.address,
    });
    this.notifyBetUpdate(bet);
    return true;
  }

  getFeeBreakdownPreview(amount: number, odds: number = 2.0): FeeBreakdown {
    return feeService.calculateFeeBreakdown(amount, odds);
  }

  async cancelBet(betId: string): Promise<boolean> {
    const bet = this.bets.get(betId);
    if (!bet || bet.status !== 'open') {
      return false;
    }

    const wallet = await walletService.loadExistingWallet();
    if (!wallet || !addressesMatch(bet.creator.walletAddress, wallet.address)) {
      return false;
    }

    bet.status = 'cancelled';
    await this.saveBets();

    await this.broadcastSignedMessage({
      type: 'BET_CANCEL',
      betId,
      payload: { cancelledBy: wallet.address },
      senderPeerId: bitchatService.localPeerId || 'local',
      senderWallet: wallet.address,
    });

    this.notifyBetUpdate(bet);
    return true;
  }

  async handleIncomingMessage(data: string): Promise<void> {
    try {
      const parsed = typeof data === 'string' ? parseBetMessage(data) ?? safeParseBet(data) : null;
      if (!parsed) return;

      const message = parsed as BetMessage;
      const verified = await this.verifyIncomingMessage(message);
      if (!verified) {
        console.warn('[Betting] Rejected unverified or replayed message', message.type);
        return;
      }

      console.log('[Betting] Received message:', message.type);

      switch (message.type) {
        case 'BET_PROPOSAL':
          await this.handleBetProposal(message);
          break;
        case 'BET_ACCEPT':
          await this.handleBetAccept(message);
          break;
        case 'BET_CANCEL':
          await this.handleBetCancel(message);
          break;
        case 'BET_SETTLE':
        case 'BET_SETTLE_PROPOSE':
          await this.handleBetSettlePropose(message);
          break;
        case 'BET_SETTLE_CONFIRM':
          await this.handleBetSettleConfirm(message);
          break;
        case 'BET_DISPUTE':
          await this.handleBetDispute(message);
          break;
      }

      this.messageListeners.forEach((listener) => listener(message));
    } catch (error) {
      // Not a bet message
    }
  }

  private async verifyIncomingMessage(message: BetMessage): Promise<boolean> {
    if (!message.signature || !message.senderWallet || !message.betId || !message.type) {
      return false;
    }

    const replay = this.replayGuard.accept({
      messageId: message.messageId || `${message.betId}:${message.type}:${message.timestamp}`,
      nonce: message.nonce,
      senderKey: message.senderWallet.toLowerCase(),
      timestamp: message.timestamp,
    });
    if (!replay.ok) {
      return false;
    }

    const payload = signingPayload({
      type: message.type,
      betId: message.betId,
      timestamp: message.timestamp,
      nonce: message.nonce || '',
      senderWallet: message.senderWallet,
      payload: message.payload || {},
    });

    const recovered = await walletService.verifyMessage(payload, message.signature);
    return addressesMatch(recovered, message.senderWallet);
  }

  private async handleBetProposal(message: BetMessage): Promise<void> {
    const bet = message.payload as Bet;
    if (!bet?.id || !addressesMatch(bet.creator?.walletAddress, message.senderWallet)) {
      return;
    }

    if (!this.bets.has(bet.id)) {
      this.bets.set(bet.id, bet);
      await this.saveBets();
      this.notifyBetUpdate(bet);

      await notificationService.notifyBetReceived(
        bet.creator.nickname,
        bet.amount,
        bet.eventName
      );
    }
  }

  private async handleBetAccept(message: BetMessage): Promise<void> {
    const bet = this.bets.get(message.betId);
    const opponent = message.payload?.opponent as BetParticipant | undefined;
    if (!bet || bet.status !== 'open' || !opponent) {
      return;
    }
    if (!addressesMatch(opponent.walletAddress, message.senderWallet)) {
      return;
    }
    if (addressesMatch(bet.creator.walletAddress, opponent.walletAddress)) {
      return;
    }

    bet.opponent = opponent;
    bet.status = 'accepted';
    await this.saveBets();
    this.notifyBetUpdate(bet);

    const myWallet = walletService.getAddress();
    if (addressesMatch(bet.creator.walletAddress, myWallet)) {
      await notificationService.notifyBetAccepted(
        opponent.nickname,
        bet.amount,
        bet.eventName
      );
    }
  }

  private async handleBetCancel(message: BetMessage): Promise<void> {
    const bet = this.bets.get(message.betId);
    if (bet && bet.status === 'open' && addressesMatch(bet.creator.walletAddress, message.senderWallet)) {
      bet.status = 'cancelled';
      await this.saveBets();
      this.notifyBetUpdate(bet);
    }
  }

  private async handleBetSettlePropose(message: BetMessage): Promise<void> {
    const bet = this.bets.get(message.betId);
    if (!bet || !this.isParticipant(bet, message.senderWallet)) {
      return;
    }
    if (bet.status !== 'accepted' && bet.status !== 'pending' && bet.status !== 'disputed') {
      return;
    }

    const winnerSelection = message.payload?.winnerSelection as string | undefined;
    if (!winnerSelection) {
      return;
    }

    if (bet.proposedWinner && bet.proposedWinner !== winnerSelection && !addressesMatch(bet.proposedBy, message.senderWallet)) {
      bet.status = 'disputed';
      await this.saveBets();
      this.notifyBetUpdate(bet);
      return;
    }

    bet.proposedWinner = winnerSelection;
    bet.proposedBy = message.senderWallet;
    bet.status = 'pending';
    bet.settlementConfirmations = Array.from(
      new Set([...(bet.settlementConfirmations || []), message.senderWallet.toLowerCase()])
    );
    await this.saveBets();

    if (this.hasMutualConfirmation(bet) && bet.proposedWinner) {
      await this.applySettlement(bet, bet.proposedWinner, walletService.getAddress(), false);
      return;
    }

    this.notifyBetUpdate(bet);
  }

  private async handleBetSettleConfirm(message: BetMessage): Promise<void> {
    const bet = this.bets.get(message.betId);
    if (!bet || !this.isParticipant(bet, message.senderWallet) || !bet.proposedWinner) {
      return;
    }

    const winnerSelection = (message.payload?.winnerSelection as string) || bet.proposedWinner;
    if (winnerSelection !== bet.proposedWinner) {
      bet.status = 'disputed';
      await this.saveBets();
      this.notifyBetUpdate(bet);
      return;
    }

    bet.settlementConfirmations = Array.from(
      new Set([...(bet.settlementConfirmations || []), message.senderWallet.toLowerCase()])
    );

    if (this.hasMutualConfirmation(bet)) {
      await this.applySettlement(bet, bet.proposedWinner, walletService.getAddress(), false);
    } else {
      bet.status = 'pending';
      await this.saveBets();
      this.notifyBetUpdate(bet);
    }
  }

  private async handleBetDispute(message: BetMessage): Promise<void> {
    const bet = this.bets.get(message.betId);
    if (!bet || !this.isParticipant(bet, message.senderWallet)) {
      return;
    }
    bet.status = 'disputed';
    await this.saveBets();
    this.notifyBetUpdate(bet);
  }

  private async applySettlement(
    bet: Bet,
    winnerSelection: string,
    localWallet: string | null,
    broadcastFinal: boolean
  ): Promise<void> {
    const reconciled = reconcileSettlement(
      {
        creatorWallet: bet.creator.walletAddress,
        opponentWallet: bet.opponent?.walletAddress,
        creatorSelection: bet.creatorSelection,
        opponentSelection: bet.opponentSelection,
      },
      winnerSelection,
      localWallet
    );
    if (!reconciled) {
      return;
    }

    const breakdown = feeService.calculateFeeBreakdown(bet.amount, bet.odds);
    bet.feeBreakdown = breakdown;
    bet.winnerPayout = breakdown.winnerPayout;
    bet.winnerSelection = winnerSelection;
    bet.outcome = reconciled.localOutcome;
    bet.status = 'settled';
    bet.settledAt = Date.now();

    await feeService.recordFeeCollection(breakdown);
    await this.saveBets();
    this.notifyBetUpdate(bet);

    if (broadcastFinal && localWallet) {
      await this.broadcastSignedMessage({
        type: 'BET_SETTLE',
        betId: bet.id,
        payload: {
          winnerSelection,
          settledAt: bet.settledAt,
          feeBreakdown: breakdown,
          winnerPayout: breakdown.winnerPayout,
        },
        senderPeerId: bitchatService.localPeerId || 'local',
        senderWallet: localWallet,
      });
    }

    if (reconciled.localOutcome === 'win' || reconciled.localOutcome === 'loss') {
      await notificationService.notifyBetSettled(
        reconciled.localOutcome === 'win',
        bet.amount,
        bet.eventName
      );
    }
  }

  private hasMutualConfirmation(bet: Bet): boolean {
    if (!bet.opponent) return false;
    const confirmations = new Set((bet.settlementConfirmations || []).map((value) => value.toLowerCase()));
    return (
      confirmations.has(bet.creator.walletAddress.toLowerCase()) &&
      confirmations.has(bet.opponent.walletAddress.toLowerCase())
    );
  }

  private isParticipant(bet: Bet, wallet?: string | null): boolean {
    return (
      addressesMatch(bet.creator.walletAddress, wallet) ||
      addressesMatch(bet.opponent?.walletAddress, wallet)
    );
  }

  private notifyBetUpdate(bet: Bet): void {
    this.betUpdateListeners.forEach((listener) => listener(bet));
  }

  onBetUpdate(callback: (bet: Bet) => void): () => void {
    this.betUpdateListeners.push(callback);
    return () => {
      const index = this.betUpdateListeners.indexOf(callback);
      if (index > -1) this.betUpdateListeners.splice(index, 1);
    };
  }

  onMessage(callback: (message: BetMessage) => void): () => void {
    this.messageListeners.push(callback);
    return () => {
      const index = this.messageListeners.indexOf(callback);
      if (index > -1) this.messageListeners.splice(index, 1);
    };
  }

  getBet(betId: string): Bet | undefined {
    return this.bets.get(betId);
  }

  getAllBets(): Bet[] {
    return Array.from(this.bets.values());
  }

  getOpenBets(): Bet[] {
    return this.getAllBets().filter((bet) => bet.status === 'open');
  }

  getActiveBets(): Bet[] {
    return this.getAllBets().filter(
      (bet) => bet.status === 'open' || bet.status === 'pending' || bet.status === 'accepted' || bet.status === 'disputed'
    );
  }

  getMyBets(): Bet[] {
    const wallet = walletService.getAddress();
    if (!wallet) return [];

    return this.getAllBets().filter(
      (bet) =>
        addressesMatch(bet.creator.walletAddress, wallet) ||
        addressesMatch(bet.opponent?.walletAddress, wallet)
    );
  }

  getChipBalance(): ChipBalance {
    const wallet = walletService.getAddress();
    return computePlayChipBalance(
      this.getMyBets().map((bet) => ({
        amount: bet.amount,
        odds: bet.odds,
        status: bet.status,
        outcome: bet.outcome,
        creatorWallet: bet.creator.walletAddress,
        opponentWallet: bet.opponent?.walletAddress,
      })),
      wallet
    );
  }

  getStats(): { totalBets: number; wins: number; losses: number; winRate: number; totalWon: number } {
    const myBets = this.getMyBets().filter((bet) => bet.status === 'settled');
    const wallet = walletService.getAddress();

    let wins = 0;
    let losses = 0;
    let totalWon = 0;

    myBets.forEach((bet) => {
      const isCreator = addressesMatch(bet.creator.walletAddress, wallet);
      const myOutcome = isCreator ? bet.outcome : bet.outcome === 'win' ? 'loss' : bet.outcome === 'loss' ? 'win' : bet.outcome;

      if (myOutcome === 'win') {
        wins++;
        totalWon += bet.amount * (bet.odds - 1);
      } else if (myOutcome === 'loss') {
        losses++;
      }
    });

    const winRate = wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0;

    return {
      totalBets: myBets.length,
      wins,
      losses,
      winRate,
      totalWon,
    };
  }
}

function safeParseBet(data: string): Record<string, any> | null {
  try {
    const parsed = JSON.parse(data);
    if (parsed && typeof parsed.betId === 'string' && typeof parsed.type === 'string') {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export const bettingService = new BettingService();

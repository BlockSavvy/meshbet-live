import { canonicalJson } from './canonical';
import { parseMeshMessage } from './meshMessage';

export type BetOutcome = 'pending' | 'win' | 'loss' | 'push' | 'cancelled';

export interface SettlementBetView {
  creatorWallet: string;
  opponentWallet?: string;
  creatorSelection: string;
  opponentSelection: string;
}

export interface SettlementResult {
  winnerSelection: string;
  creatorOutcome: BetOutcome;
  opponentOutcome: BetOutcome;
  localOutcome?: BetOutcome;
}

export interface SignedBetFields {
  type: string;
  betId: string;
  timestamp: number;
  nonce: string;
  senderWallet: string;
  payload: Record<string, unknown>;
}

export function createNonce(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createMessageId(): string {
  return `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function signingPayload(fields: SignedBetFields): string {
  return canonicalJson({
    v: 1,
    type: fields.type,
    betId: fields.betId,
    timestamp: fields.timestamp,
    nonce: fields.nonce,
    senderWallet: fields.senderWallet.toLowerCase(),
    payload: fields.payload,
  });
}

export function parseBetMessage(raw: string): Record<string, any> | null {
  const parsed = parseMeshMessage(raw);
  if (!parsed || typeof parsed.betId !== 'string' || typeof parsed.type !== 'string') {
    return null;
  }
  return parsed;
}

export function serializeBetMessage(message: Record<string, unknown>): string {
  return JSON.stringify(message);
}

export function reconcileSettlement(
  bet: SettlementBetView,
  winnerSelection: string,
  localWallet?: string | null
): SettlementResult | null {
  if (!winnerSelection) {
    return null;
  }

  const validWinner =
    winnerSelection === bet.creatorSelection || winnerSelection === bet.opponentSelection;
  if (!validWinner) {
    return null;
  }

  const creatorWon = winnerSelection === bet.creatorSelection;
  const creatorOutcome: BetOutcome = creatorWon ? 'win' : 'loss';
  const opponentOutcome: BetOutcome = creatorWon ? 'loss' : 'win';

  let localOutcome: BetOutcome | undefined;
  if (localWallet) {
    const normalized = localWallet.toLowerCase();
    if (bet.creatorWallet.toLowerCase() === normalized) {
      localOutcome = creatorOutcome;
    } else if (bet.opponentWallet && bet.opponentWallet.toLowerCase() === normalized) {
      localOutcome = opponentOutcome;
    }
  }

  return {
    winnerSelection,
    creatorOutcome,
    opponentOutcome,
    localOutcome,
  };
}

export function addressesMatch(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  return a.toLowerCase() === b.toLowerCase();
}

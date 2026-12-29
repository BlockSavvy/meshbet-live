import { canonicalJson } from './canonical';
import { parseMeshMessage } from './meshMessage';

export const POINTS_PER_CORRECT_PICK = 10;

export type PickMessageType =
  | 'PICK_CAST'
  | 'PICK_RESULT_PROPOSE'
  | 'PICK_RESULT_CONFIRM'
  | 'PICK_SYNC';

export interface FanPick {
  id: string;
  eventId: string;
  eventName: string;
  sport: string;
  identity: string;
  nickname: string;
  peerId: string;
  selection: string;
  createdAt: number;
  signature?: string;
}

export interface EventResult {
  eventId: string;
  eventName: string;
  winnerSelection: string;
  proposedBy: string;
  confirmations: string[];
  status: 'pending' | 'confirmed' | 'disputed';
  confirmedAt?: number;
}

export interface SignedPickFields {
  type: string;
  pickId: string;
  timestamp: number;
  nonce: string;
  senderIdentity: string;
  payload: Record<string, unknown>;
}

export interface PickSplit {
  selection: string;
  count: number;
  percent: number;
}

export interface LeaderboardRow {
  identity: string;
  nickname: string;
  points: number;
  streak: number;
  picks: number;
  correct: number;
}

export function createNonce(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createMessageId(): string {
  return `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function signingPayload(fields: SignedPickFields): string {
  return canonicalJson({
    v: 1,
    type: fields.type,
    pickId: fields.pickId,
    timestamp: fields.timestamp,
    nonce: fields.nonce,
    senderIdentity: fields.senderIdentity.toLowerCase(),
    payload: fields.payload,
  });
}

export function parsePickMessage(raw: string): Record<string, any> | null {
  const parsed = parseMeshMessage(raw);
  if (!parsed || typeof parsed.pickId !== 'string' || typeof parsed.type !== 'string') {
    return null;
  }
  return parsed;
}

export function computeFanPickSplit(picks: FanPick[], eventId: string, options: string[]): PickSplit[] {
  const latestByIdentity = new Map<string, FanPick>();
  for (const pick of picks) {
    if (pick.eventId !== eventId) continue;
    const existing = latestByIdentity.get(pick.identity.toLowerCase());
    if (!existing || pick.createdAt >= existing.createdAt) {
      latestByIdentity.set(pick.identity.toLowerCase(), pick);
    }
  }

  const counts = new Map<string, number>();
  for (const option of options) {
    counts.set(option, 0);
  }
  for (const pick of latestByIdentity.values()) {
    counts.set(pick.selection, (counts.get(pick.selection) ?? 0) + 1);
  }

  const total = Array.from(counts.values()).reduce((sum, value) => sum + value, 0);
  return options.map((selection) => {
    const count = counts.get(selection) ?? 0;
    return {
      selection,
      count,
      percent: total === 0 ? 0 : Math.round((count / total) * 100),
    };
  });
}

export function scoreConfirmedPicks(
  picks: FanPick[],
  results: EventResult[]
): { scored: Array<FanPick & { correct: boolean; points: number }>; leaderboard: LeaderboardRow[] } {
  const confirmed = new Map(
    results.filter((result) => result.status === 'confirmed').map((result) => [result.eventId, result])
  );

  const latestByIdentityEvent = new Map<string, FanPick>();
  for (const pick of picks) {
    const key = `${pick.identity.toLowerCase()}::${pick.eventId}`;
    const existing = latestByIdentityEvent.get(key);
    if (!existing || pick.createdAt >= existing.createdAt) {
      latestByIdentityEvent.set(key, pick);
    }
  }

  const scored = Array.from(latestByIdentityEvent.values())
    .filter((pick) => confirmed.has(pick.eventId))
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((pick) => {
      const result = confirmed.get(pick.eventId)!;
      const correct = pick.selection === result.winnerSelection;
      return {
        ...pick,
        correct,
        points: correct ? POINTS_PER_CORRECT_PICK : 0,
      };
    });

  const rows = new Map<string, LeaderboardRow & { lastCorrect: boolean | null }>();
  for (const pick of scored) {
    const key = pick.identity.toLowerCase();
    const row = rows.get(key) ?? {
      identity: pick.identity,
      nickname: pick.nickname,
      points: 0,
      streak: 0,
      picks: 0,
      correct: 0,
      lastCorrect: null,
    };
    row.nickname = pick.nickname || row.nickname;
    row.picks += 1;
    if (pick.correct) {
      row.correct += 1;
      row.points += POINTS_PER_CORRECT_PICK;
      row.streak = row.lastCorrect === false ? 1 : row.streak + 1;
      row.lastCorrect = true;
    } else {
      row.streak = 0;
      row.lastCorrect = false;
    }
    rows.set(key, row);
  }

  const leaderboard = Array.from(rows.values())
    .map(({ lastCorrect: _lastCorrect, ...row }) => row)
    .sort((a, b) => b.points - a.points || b.streak - a.streak || a.nickname.localeCompare(b.nickname));

  return { scored, leaderboard };
}

export function resultHasQuorum(result: EventResult, participantCount: number): boolean {
  const unique = new Set(result.confirmations.map((value) => value.toLowerCase()));
  if (participantCount <= 1) {
    return unique.size >= 1;
  }
  return unique.size >= 2;
}

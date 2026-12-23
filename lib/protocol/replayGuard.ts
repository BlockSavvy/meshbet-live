export interface ReplayCheckResult {
  ok: boolean;
  reason?: 'missing_id' | 'stale' | 'future' | 'duplicate_id' | 'duplicate_nonce';
}

export interface ReplayGuardOptions {
  maxAgeMs?: number;
  maxFutureSkewMs?: number;
  maxEntries?: number;
}

export class ReplayGuard {
  private readonly seenIds = new Map<string, number>();
  private readonly seenNonces = new Map<string, number>();
  private readonly maxAgeMs: number;
  private readonly maxFutureSkewMs: number;
  private readonly maxEntries: number;

  constructor(options: ReplayGuardOptions = {}) {
    this.maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
    this.maxFutureSkewMs = options.maxFutureSkewMs ?? 5 * 60 * 1000;
    this.maxEntries = options.maxEntries ?? 2000;
  }

  check(params: {
    messageId?: string;
    nonce?: string;
    senderKey?: string;
    timestamp?: number;
    now?: number;
  }): ReplayCheckResult {
    const now = params.now ?? Date.now();

    if (!params.messageId) {
      return { ok: false, reason: 'missing_id' };
    }

    if (typeof params.timestamp !== 'number' || Number.isNaN(params.timestamp)) {
      return { ok: false, reason: 'stale' };
    }

    if (now - params.timestamp > this.maxAgeMs) {
      return { ok: false, reason: 'stale' };
    }

    if (params.timestamp - now > this.maxFutureSkewMs) {
      return { ok: false, reason: 'future' };
    }

    this.prune(now);

    if (this.seenIds.has(params.messageId)) {
      return { ok: false, reason: 'duplicate_id' };
    }

    if (params.nonce && params.senderKey) {
      const nonceKey = `${params.senderKey}:${params.nonce}`;
      if (this.seenNonces.has(nonceKey)) {
        return { ok: false, reason: 'duplicate_nonce' };
      }
    }

    return { ok: true };
  }

  remember(params: { messageId: string; nonce?: string; senderKey?: string; now?: number }): void {
    const now = params.now ?? Date.now();
    this.seenIds.set(params.messageId, now);
    if (params.nonce && params.senderKey) {
      this.seenNonces.set(`${params.senderKey}:${params.nonce}`, now);
    }
    this.prune(now);
  }

  accept(params: {
    messageId?: string;
    nonce?: string;
    senderKey?: string;
    timestamp?: number;
    now?: number;
  }): ReplayCheckResult {
    const result = this.check(params);
    if (result.ok && params.messageId) {
      this.remember({
        messageId: params.messageId,
        nonce: params.nonce,
        senderKey: params.senderKey,
        now: params.now,
      });
    }
    return result;
  }

  clear(): void {
    this.seenIds.clear();
    this.seenNonces.clear();
  }

  private prune(now: number): void {
    const cutoff = now - this.maxAgeMs;
    for (const [id, seenAt] of this.seenIds) {
      if (seenAt < cutoff) this.seenIds.delete(id);
    }
    for (const [nonce, seenAt] of this.seenNonces) {
      if (seenAt < cutoff) this.seenNonces.delete(nonce);
    }

    while (this.seenIds.size > this.maxEntries) {
      const oldest = this.seenIds.keys().next().value;
      if (!oldest) break;
      this.seenIds.delete(oldest);
    }
  }
}

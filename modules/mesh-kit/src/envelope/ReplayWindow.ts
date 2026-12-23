export interface ReplayCheckResult {
  ok: boolean;
  reason?: 'missing_id' | 'stale' | 'future' | 'duplicate_id' | 'duplicate_nonce';
}

export interface ReplayWindowOptions {
  maxAgeMs?: number;
  maxFutureSkewMs?: number;
  maxEntries?: number;
}

export class ReplayWindow {
  private readonly seenIds = new Map<string, number>();
  private readonly seenNonces = new Map<string, number>();
  private readonly maxAgeMs: number;
  private readonly maxFutureSkewMs: number;
  private readonly maxEntries: number;

  constructor(options: ReplayWindowOptions = {}) {
    this.maxAgeMs = options.maxAgeMs ?? 5 * 60 * 1000;
    this.maxFutureSkewMs = options.maxFutureSkewMs ?? 60 * 1000;
    this.maxEntries = options.maxEntries ?? 4000;
  }

  check(params: {
    id?: string;
    nonce?: string;
    sender?: string;
    ts?: number;
    now?: number;
  }): ReplayCheckResult {
    const now = params.now ?? Date.now();

    if (!params.id) {
      return { ok: false, reason: 'missing_id' };
    }
    if (typeof params.ts !== 'number' || Number.isNaN(params.ts)) {
      return { ok: false, reason: 'stale' };
    }
    if (now - params.ts > this.maxAgeMs) {
      return { ok: false, reason: 'stale' };
    }
    if (params.ts - now > this.maxFutureSkewMs) {
      return { ok: false, reason: 'future' };
    }

    this.prune(now);

    if (this.seenIds.has(params.id)) {
      return { ok: false, reason: 'duplicate_id' };
    }

    if (params.nonce && params.sender) {
      const nonceKey = `${params.sender}:${params.nonce}`;
      if (this.seenNonces.has(nonceKey)) {
        return { ok: false, reason: 'duplicate_nonce' };
      }
    }

    return { ok: true };
  }

  remember(params: { id: string; nonce?: string; sender?: string; now?: number }): void {
    const now = params.now ?? Date.now();
    this.seenIds.set(params.id, now);
    if (params.nonce && params.sender) {
      this.seenNonces.set(`${params.sender}:${params.nonce}`, now);
    }
    this.prune(now);
  }

  accept(params: {
    id?: string;
    nonce?: string;
    sender?: string;
    ts?: number;
    now?: number;
  }): ReplayCheckResult {
    const result = this.check(params);
    if (result.ok && params.id) {
      this.remember({
        id: params.id,
        nonce: params.nonce,
        sender: params.sender,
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

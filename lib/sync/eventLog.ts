export interface HybridClock {
  lamport: number;
  wallMs: number;
  peerId: string;
}

export interface SyncEvent<T = unknown> {
  eventId: string;
  gameId: string;
  type: string;
  actorId: string;
  clock: HybridClock;
  payload: T;
}

export function compareClock(a: HybridClock, b: HybridClock): number {
  if (a.lamport !== b.lamport) return a.lamport - b.lamport;
  if (a.wallMs !== b.wallMs) return a.wallMs - b.wallMs;
  return a.peerId.localeCompare(b.peerId);
}

export function compareEvents(a: SyncEvent, b: SyncEvent): number {
  const clock = compareClock(a.clock, b.clock);
  if (clock !== 0) return clock;
  return a.eventId.localeCompare(b.eventId);
}

export function nextClock(local: HybridClock, seen?: HybridClock, now: number = Date.now()): HybridClock {
  return {
    lamport: Math.max(local.lamport, seen?.lamport ?? 0) + 1,
    wallMs: now,
    peerId: local.peerId,
  };
}

export class EventLog<T = unknown> {
  private readonly events = new Map<string, SyncEvent<T>>();
  private clock: HybridClock;

  constructor(peerId: string) {
    this.clock = { lamport: 0, wallMs: 0, peerId };
  }

  getClock(): HybridClock {
    return { ...this.clock };
  }

  append(params: {
    eventId: string;
    gameId: string;
    type: string;
    actorId: string;
    payload: T;
    now?: number;
  }): SyncEvent<T> | null {
    if (this.events.has(params.eventId)) {
      return null;
    }
    this.clock = nextClock(this.clock, undefined, params.now);
    const event: SyncEvent<T> = {
      eventId: params.eventId,
      gameId: params.gameId,
      type: params.type,
      actorId: params.actorId,
      clock: { ...this.clock },
      payload: params.payload,
    };
    this.events.set(event.eventId, event);
    return event;
  }

  merge(incoming: SyncEvent<T>): boolean {
    if (this.events.has(incoming.eventId)) {
      return false;
    }
    this.clock = nextClock(this.clock, incoming.clock, Math.max(this.clock.wallMs, incoming.clock.wallMs));
    this.events.set(incoming.eventId, incoming);
    return true;
  }

  mergeAll(incoming: SyncEvent<T>[]): number {
    let added = 0;
    for (const event of incoming) {
      if (this.merge(event)) added += 1;
    }
    return added;
  }

  list(gameId?: string): SyncEvent<T>[] {
    const values = Array.from(this.events.values()).filter((event) => !gameId || event.gameId === gameId);
    return values.sort(compareEvents);
  }

  has(eventId: string): boolean {
    return this.events.has(eventId);
  }
}

export function replayEvents<S, T>(
  initial: S,
  events: SyncEvent<T>[],
  reducer: (state: S, event: SyncEvent<T>) => S
): S {
  return [...events].sort(compareEvents).reduce(reducer, initial);
}

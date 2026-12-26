import type { MeshBluetoothStatus, MeshState } from '../../modules/mesh-kit';

export const PEER_SCAN_WINDOW_MS = 14_000;
export const BLUETOOTH_READY_TIMEOUT_MS = 30_000;

export type PeerScanPhase = 'idle' | 'scanning' | 'complete' | 'stopped' | 'blocked';

export type PeerScanBlockReason = 'poweredOff' | 'unauthorized' | 'unsupported' | 'unavailable';

export interface PeerScanSnapshot {
  phase: PeerScanPhase;
  scanning: boolean;
  waitingForBluetooth: boolean;
  windowStarted: boolean;
  blockReason: PeerScanBlockReason | null;
}

export type PeerScanEvent =
  | { type: 'start' }
  | { type: 'stop' }
  | { type: 'window_elapsed' }
  | { type: 'bluetooth_wait_timeout' }
  | { type: 'start_failed' }
  | { type: 'bluetooth'; status: MeshBluetoothStatus }
  | { type: 'mesh_state'; state: MeshState };

export function initialPeerScanSnapshot(): PeerScanSnapshot {
  return {
    phase: 'idle',
    scanning: false,
    waitingForBluetooth: false,
    windowStarted: false,
    blockReason: null,
  };
}

export function blockReasonFromBluetooth(
  status: MeshBluetoothStatus
): PeerScanBlockReason | null {
  if (status === 'poweredOff' || status === 'unauthorized' || status === 'unsupported') {
    return status;
  }
  return null;
}

export function isBluetoothPending(status: MeshBluetoothStatus): boolean {
  return status === 'unknown' || status === 'resetting';
}

export function peerScanStatusCopy(
  snapshot: PeerScanSnapshot,
  peerCount: number
): { title: string; subtitle: string } {
  if (snapshot.scanning && snapshot.waitingForBluetooth) {
    return {
      title: 'Waiting for Bluetooth…',
      subtitle: 'Allow Bluetooth access if iOS asks, then keep this screen open.',
    };
  }
  if (snapshot.scanning) {
    return {
      title: 'Scanning for peers…',
      subtitle: 'Discovering nearby mesh nodes',
    };
  }
  if (snapshot.blockReason === 'poweredOff') {
    return {
      title: 'Bluetooth is off',
      subtitle: 'Turn on Bluetooth in Settings, then scan again.',
    };
  }
  if (snapshot.blockReason === 'unauthorized') {
    return {
      title: 'Bluetooth permission needed',
      subtitle: 'Enable Bluetooth access for MeshBet in iOS Settings, then scan again.',
    };
  }
  if (snapshot.blockReason === 'unsupported') {
    return {
      title: 'Bluetooth unavailable',
      subtitle: 'This device does not support Bluetooth Low Energy mesh scanning.',
    };
  }
  if (snapshot.blockReason === 'unavailable') {
    return {
      title: 'Could not start scan',
      subtitle: 'Mesh radio failed to start. Check Bluetooth and try again.',
    };
  }
  if (peerCount > 0) {
    return {
      title: `Found ${peerCount} peer${peerCount === 1 ? '' : 's'}`,
      subtitle: 'Select a peer to connect',
    };
  }
  if (snapshot.phase === 'stopped') {
    return {
      title: 'Scan stopped',
      subtitle: 'Start another scan to look for nearby peers.',
    };
  }
  return {
    title: 'No peers found nearby',
    subtitle: 'Nobody answered during this scan window. Try again from closer range.',
  };
}

export function reducePeerScan(snapshot: PeerScanSnapshot, event: PeerScanEvent): PeerScanSnapshot {
  switch (event.type) {
    case 'start':
      return {
        phase: 'scanning',
        scanning: true,
        waitingForBluetooth: true,
        windowStarted: false,
        blockReason: null,
      };
    case 'stop':
      if (!snapshot.scanning) {
        return snapshot;
      }
      return {
        ...snapshot,
        phase: 'stopped',
        scanning: false,
        waitingForBluetooth: false,
      };
    case 'start_failed':
      return {
        phase: 'blocked',
        scanning: false,
        waitingForBluetooth: false,
        windowStarted: false,
        blockReason: 'unavailable',
      };
    case 'bluetooth': {
      if (!snapshot.scanning) {
        return snapshot;
      }
      const blocked = blockReasonFromBluetooth(event.status);
      if (blocked) {
        return {
          phase: 'blocked',
          scanning: false,
          waitingForBluetooth: false,
          windowStarted: snapshot.windowStarted,
          blockReason: blocked,
        };
      }
      if (isBluetoothPending(event.status)) {
        return {
          ...snapshot,
          waitingForBluetooth: true,
        };
      }
      return {
        ...snapshot,
        waitingForBluetooth: false,
        windowStarted: true,
      };
    }
    case 'mesh_state': {
      if (!snapshot.scanning) {
        return snapshot;
      }
      if (event.state === 'error') {
        return {
          phase: 'blocked',
          scanning: false,
          waitingForBluetooth: false,
          windowStarted: snapshot.windowStarted,
          blockReason: snapshot.blockReason ?? 'unavailable',
        };
      }
      if (event.state === 'starting') {
        return {
          ...snapshot,
          waitingForBluetooth: true,
        };
      }
      if (event.state === 'scanning' || event.state === 'connected') {
        return {
          ...snapshot,
          waitingForBluetooth: false,
          windowStarted: true,
        };
      }
      return snapshot;
    }
    case 'window_elapsed':
      if (!snapshot.scanning || snapshot.waitingForBluetooth || !snapshot.windowStarted) {
        return snapshot;
      }
      return {
        ...snapshot,
        phase: 'complete',
        scanning: false,
        waitingForBluetooth: false,
      };
    case 'bluetooth_wait_timeout':
      if (!snapshot.scanning || !snapshot.waitingForBluetooth) {
        return snapshot;
      }
      return {
        phase: 'blocked',
        scanning: false,
        waitingForBluetooth: false,
        windowStarted: false,
        blockReason: 'unavailable',
      };
    default:
      return snapshot;
  }
}

export interface PeerScanHost {
  startDiscovery(): Promise<void>;
  isRunning(): boolean;
  getBluetoothStatus(): MeshBluetoothStatus;
  getMeshState(): MeshState;
  onBluetoothStatusChange(listener: (status: MeshBluetoothStatus) => void): () => void;
  onMeshStateChange(listener: (state: MeshState) => void): () => void;
}

export class PeerScanController {
  private snapshot: PeerScanSnapshot = initialPeerScanSnapshot();
  private readonly listeners = new Set<(snapshot: PeerScanSnapshot) => void>();
  private windowTimer: ReturnType<typeof setTimeout> | null = null;
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribers: Array<() => void> = [];
  private startGeneration = 0;

  constructor(
    private readonly host: PeerScanHost,
    private readonly windowMs = PEER_SCAN_WINDOW_MS,
    private readonly bluetoothWaitMs = BLUETOOTH_READY_TIMEOUT_MS
  ) {}

  getSnapshot(): PeerScanSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snapshot: PeerScanSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async start(): Promise<void> {
    const generation = ++this.startGeneration;
    this.clearTimers();
    this.bindHost();
    this.apply({ type: 'start' });
    this.armWaitTimer();

    try {
      await this.host.startDiscovery();
    } catch {
      if (generation !== this.startGeneration) return;
      this.apply({ type: 'start_failed' });
      this.clearTimers();
      return;
    }

    if (generation !== this.startGeneration) return;

    if (!this.host.isRunning() && this.host.getMeshState() !== 'starting') {
      this.apply({ type: 'start_failed' });
      this.clearTimers();
      return;
    }

    this.apply({ type: 'bluetooth', status: this.host.getBluetoothStatus() });
    this.apply({ type: 'mesh_state', state: this.host.getMeshState() });
    this.syncTimers();
  }

  stop(): void {
    this.startGeneration += 1;
    this.clearTimers();
    this.apply({ type: 'stop' });
  }

  async rescan(): Promise<void> {
    this.stop();
    await this.start();
  }

  dispose(): void {
    this.startGeneration += 1;
    this.clearTimers();
    this.unbindHost();
    this.listeners.clear();
  }

  private bindHost(): void {
    this.unbindHost();
    this.unsubscribers.push(
      this.host.onBluetoothStatusChange((status) => {
        this.apply({ type: 'bluetooth', status });
        this.syncTimers();
      })
    );
    this.unsubscribers.push(
      this.host.onMeshStateChange((state) => {
        this.apply({ type: 'mesh_state', state });
        this.syncTimers();
      })
    );
  }

  private unbindHost(): void {
    this.unsubscribers.forEach((unsubscribe) => unsubscribe());
    this.unsubscribers = [];
  }

  private apply(event: PeerScanEvent): void {
    const next = reducePeerScan(this.snapshot, event);
    if (next === this.snapshot) {
      return;
    }
    this.snapshot = next;
    this.listeners.forEach((listener) => listener(this.snapshot));
  }

  private syncTimers(): void {
    if (!this.snapshot.scanning) {
      this.clearTimers();
      return;
    }
    if (this.snapshot.waitingForBluetooth) {
      this.clearWindowTimer();
      this.armWaitTimer();
      return;
    }
    this.clearWaitTimer();
    this.armWindowTimer();
  }

  private armWindowTimer(): void {
    if (this.windowTimer || !this.snapshot.scanning || this.snapshot.waitingForBluetooth) {
      return;
    }
    this.windowTimer = setTimeout(() => {
      this.windowTimer = null;
      this.apply({ type: 'window_elapsed' });
    }, this.windowMs);
  }

  private armWaitTimer(): void {
    if (this.waitTimer || !this.snapshot.scanning) {
      return;
    }
    this.waitTimer = setTimeout(() => {
      this.waitTimer = null;
      this.apply({ type: 'bluetooth_wait_timeout' });
    }, this.bluetoothWaitMs);
  }

  private clearWindowTimer(): void {
    if (this.windowTimer) {
      clearTimeout(this.windowTimer);
      this.windowTimer = null;
    }
  }

  private clearWaitTimer(): void {
    if (this.waitTimer) {
      clearTimeout(this.waitTimer);
      this.waitTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearWindowTimer();
    this.clearWaitTimer();
  }
}

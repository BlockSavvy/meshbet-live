import { createListenerBag, type MeshTransport } from './MeshTransport';
import type {
  MeshBluetoothStatus,
  MeshLocalIdentity,
  MeshPeer,
  MeshReceivedMessage,
  MeshStartOptions,
  MeshState,
  MeshUnsubscribe,
} from '../types';

const DEMO_PEERS: MeshPeer[] = [
  { peerID: 'peer_a7x', nickname: 'Bar2049_Host', rssi: -45 },
  { peerID: 'peer_b9y', nickname: 'MikeTailgate', rssi: -62 },
  { peerID: 'peer_c2z', nickname: 'UFC_Watcher', rssi: -78 },
];

/**
 * Browser/web preview transport. Emits labeled demo peers and echoes local broadcasts
 * so UI flows can run without Bluetooth hardware.
 */
export class WebMeshTransport implements MeshTransport {
  readonly kind = 'web';
  private state: MeshState = 'idle';
  private nickname = 'web';
  private peerID = `web_${Math.random().toString(36).slice(2, 10)}`;
  private readonly peers = new Map<string, MeshPeer>();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private readonly peerConnected = createListenerBag<MeshPeer>();
  private readonly peerDisconnected = createListenerBag<MeshPeer>();
  private readonly messageReceived = createListenerBag<MeshReceivedMessage>();
  private readonly stateChanged = createListenerBag<MeshState>();
  private readonly bluetoothStatusChanged = createListenerBag<MeshBluetoothStatus>();
  private bluetoothStatus: MeshBluetoothStatus = 'unknown';

  async start(options: MeshStartOptions): Promise<void> {
    this.nickname = options.nickname;
    this.setBluetoothStatus('poweredOn');
    this.setState('starting');
    this.setState('scanning');
    DEMO_PEERS.forEach((peer, index) => {
      const timer = setTimeout(() => {
        this.peers.set(peer.peerID, peer);
        this.peerConnected.emit(peer);
        if (index === DEMO_PEERS.length - 1) {
          this.setState('connected');
        }
      }, (index + 1) * 400);
      this.timers.push(timer);
    });
  }

  async stop(): Promise<void> {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.peers.clear();
    this.setBluetoothStatus('unknown');
    this.setState('stopped');
  }

  async sendBroadcast(content: string, channel?: string): Promise<void> {
    this.messageReceived.emit(this.localMessage(content, false, channel));
  }

  async sendPrivate(content: string, peerID: string): Promise<void> {
    this.messageReceived.emit({
      ...this.localMessage(content, true),
      recipientPeerID: peerID,
      isEncrypted: true,
    });
  }

  async getPeers(): Promise<MeshPeer[]> {
    return [...this.peers.values()];
  }

  async getLocalIdentity(): Promise<MeshLocalIdentity> {
    return { peerID: this.peerID, nickname: this.nickname };
  }

  getState(): MeshState {
    return this.state;
  }

  getBluetoothStatus(): MeshBluetoothStatus {
    return this.bluetoothStatus;
  }

  onPeerConnected(listener: (peer: MeshPeer) => void): MeshUnsubscribe {
    return this.peerConnected.add(listener);
  }

  onPeerDisconnected(listener: (peer: MeshPeer) => void): MeshUnsubscribe {
    return this.peerDisconnected.add(listener);
  }

  onMessageReceived(listener: (message: MeshReceivedMessage) => void): MeshUnsubscribe {
    return this.messageReceived.add(listener);
  }

  onStateChanged(listener: (state: MeshState) => void): MeshUnsubscribe {
    return this.stateChanged.add(listener);
  }

  onBluetoothStatusChanged(listener: (status: MeshBluetoothStatus) => void): MeshUnsubscribe {
    return this.bluetoothStatusChanged.add(listener);
  }

  private localMessage(content: string, isPrivate: boolean, channel?: string): MeshReceivedMessage {
    const now = Date.now();
    return {
      id: `web_${now.toString(36)}`,
      content,
      senderPeerID: this.peerID,
      senderNickname: this.nickname,
      isPrivate,
      isEncrypted: isPrivate,
      receivedAt: now,
      timestamp: now,
      hops: 0,
      ttl: 7,
      protocolVersion: 2,
      channel,
    };
  }

  private setState(state: MeshState): void {
    this.state = state;
    this.stateChanged.emit(state);
  }

  private setBluetoothStatus(status: MeshBluetoothStatus): void {
    this.bluetoothStatus = status;
    this.bluetoothStatusChanged.emit(status);
  }
}

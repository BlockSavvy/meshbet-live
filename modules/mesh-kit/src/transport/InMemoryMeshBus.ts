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

interface BusNode {
  transport: InMemoryMeshTransport;
  identity: MeshLocalIdentity;
  started: boolean;
}

export interface InMemoryMeshBusOptions {
  protocolVersion?: number;
  defaultTtl?: number;
}

/**
 * Deterministic multi-peer mesh used by unit tests and JS-only previews.
 * Supports discovery, broadcast, private delivery, partitions, and replay of the last frame.
 */
export class InMemoryMeshBus {
  private readonly nodes = new Map<string, BusNode>();
  private readonly partitions = new Map<string, Set<string>>();
  private readonly protocolVersion: number;
  private readonly defaultTtl: number;
  private lastBroadcast: { from: string; message: MeshReceivedMessage } | null = null;

  constructor(options: InMemoryMeshBusOptions = {}) {
    this.protocolVersion = options.protocolVersion ?? 2;
    this.defaultTtl = options.defaultTtl ?? 7;
  }

  createTransport(identity: MeshLocalIdentity): InMemoryMeshTransport {
    const transport = new InMemoryMeshTransport(this, identity);
    this.nodes.set(identity.peerID, {
      transport,
      identity,
      started: false,
    });
    this.partitions.set(identity.peerID, new Set());
    return transport;
  }

  partition(peerA: string, peerB: string): void {
    this.partitions.get(peerA)?.add(peerB);
    this.partitions.get(peerB)?.add(peerA);
  }

  heal(peerA: string, peerB: string): void {
    this.partitions.get(peerA)?.delete(peerB);
    this.partitions.get(peerB)?.delete(peerA);
  }

  isolate(peerID: string): void {
    for (const other of this.nodes.keys()) {
      if (other !== peerID) {
        this.partition(peerID, other);
      }
    }
  }

  reconnectAll(): void {
    for (const set of this.partitions.values()) {
      set.clear();
    }
    this.announceAll();
  }

  replayLastBroadcast(): void {
    if (!this.lastBroadcast) return;
    this.deliverBroadcast(this.lastBroadcast.from, this.lastBroadcast.message, true);
  }

  markStarted(peerID: string, started: boolean): void {
    const node = this.nodes.get(peerID);
    if (!node) return;
    node.started = started;
    if (started) {
      this.announcePeer(peerID);
    } else {
      this.announceLeave(peerID);
    }
  }

  updateIdentity(identity: MeshLocalIdentity): void {
    const node = this.nodes.get(identity.peerID);
    if (node) {
      node.identity = identity;
    }
  }

  peersFor(peerID: string): MeshPeer[] {
    const peers: MeshPeer[] = [];
    for (const [otherId, node] of this.nodes) {
      if (otherId === peerID || !node.started) continue;
      if (this.isPartitioned(peerID, otherId)) continue;
      peers.push({
        peerID: node.identity.peerID,
        nickname: node.identity.nickname,
        fingerprint: node.identity.fingerprint,
        lastSeen: Date.now(),
        rssi: -48,
      });
    }
    return peers;
  }

  sendBroadcast(from: string, content: string, channel?: string): void {
    const sender = this.nodes.get(from);
    if (!sender?.started) {
      throw new Error('Transport is not started');
    }
    const message = this.buildMessage({
      from,
      content,
      isPrivate: false,
      isEncrypted: false,
      channel,
    });
    this.lastBroadcast = { from, message };
    this.deliverBroadcast(from, message, false);
  }

  sendPrivate(from: string, to: string, content: string): void {
    const sender = this.nodes.get(from);
    const recipient = this.nodes.get(to);
    if (!sender?.started) {
      throw new Error('Transport is not started');
    }
    if (!recipient?.started || this.isPartitioned(from, to)) {
      throw new Error(`Peer ${to} is unreachable`);
    }
    const message = this.buildMessage({
      from,
      content,
      isPrivate: true,
      isEncrypted: true,
      recipientPeerID: to,
    });
    recipient.transport.receive(message);
  }

  private deliverBroadcast(from: string, message: MeshReceivedMessage, isReplay: boolean): void {
    for (const [peerID, node] of this.nodes) {
      if (!node.started) continue;
      if (peerID === from && !isReplay) continue;
      if (this.isPartitioned(from, peerID)) continue;
      node.transport.receive({
        ...message,
        receivedAt: Date.now(),
      });
    }
  }

  private announceAll(): void {
    for (const peerID of this.nodes.keys()) {
      this.announcePeer(peerID);
    }
  }

  private announcePeer(peerID: string): void {
    const node = this.nodes.get(peerID);
    if (!node?.started) return;
    for (const [otherId, other] of this.nodes) {
      if (otherId === peerID || !other.started || this.isPartitioned(peerID, otherId)) continue;
      other.transport.peerJoined({
        peerID: node.identity.peerID,
        nickname: node.identity.nickname,
        fingerprint: node.identity.fingerprint,
        lastSeen: Date.now(),
        rssi: -48,
      });
      node.transport.peerJoined({
        peerID: other.identity.peerID,
        nickname: other.identity.nickname,
        fingerprint: other.identity.fingerprint,
        lastSeen: Date.now(),
        rssi: -48,
      });
    }
  }

  private announceLeave(peerID: string): void {
    const node = this.nodes.get(peerID);
    if (!node) return;
    for (const [otherId, other] of this.nodes) {
      if (otherId === peerID) continue;
      other.transport.peerLeft({
        peerID: node.identity.peerID,
        nickname: node.identity.nickname,
      });
    }
  }

  private isPartitioned(a: string, b: string): boolean {
    return this.partitions.get(a)?.has(b) ?? false;
  }

  private buildMessage(params: {
    from: string;
    content: string;
    isPrivate: boolean;
    isEncrypted: boolean;
    recipientPeerID?: string;
    channel?: string;
  }): MeshReceivedMessage {
    const sender = this.nodes.get(params.from)!;
    const now = Date.now();
    return {
      id: `mem_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      content: params.content,
      senderPeerID: sender.identity.peerID,
      senderNickname: sender.identity.nickname,
      recipientPeerID: params.recipientPeerID,
      isPrivate: params.isPrivate,
      isEncrypted: params.isEncrypted,
      receivedAt: now,
      timestamp: now,
      hops: 0,
      ttl: this.defaultTtl,
      protocolVersion: this.protocolVersion,
      channel: params.channel,
    };
  }
}

export class InMemoryMeshTransport implements MeshTransport {
  readonly kind: string = 'in-memory';
  private state: MeshState = 'idle';
  private bluetoothStatus: MeshBluetoothStatus = 'unknown';
  private readonly peerConnected = createListenerBag<MeshPeer>();
  private readonly peerDisconnected = createListenerBag<MeshPeer>();
  private readonly messageReceived = createListenerBag<MeshReceivedMessage>();
  private readonly stateChanged = createListenerBag<MeshState>();
  private readonly bluetoothStatusChanged = createListenerBag<MeshBluetoothStatus>();
  private readonly knownPeers = new Map<string, MeshPeer>();

  constructor(
    private readonly bus: InMemoryMeshBus,
    private identity: MeshLocalIdentity
  ) {}

  async start(options: MeshStartOptions): Promise<void> {
    this.identity = { ...this.identity, nickname: options.nickname };
    this.bus.updateIdentity(this.identity);
    this.setBluetoothStatus('poweredOn');
    this.setState('starting');
    this.bus.markStarted(this.identity.peerID, true);
    this.setState('scanning');
    this.setState('connected');
  }

  async stop(): Promise<void> {
    this.bus.markStarted(this.identity.peerID, false);
    this.knownPeers.clear();
    this.setBluetoothStatus('unknown');
    this.setState('stopped');
  }

  async sendBroadcast(content: string, channel?: string): Promise<void> {
    this.bus.sendBroadcast(this.identity.peerID, content, channel);
  }

  async sendPrivate(content: string, peerID: string): Promise<void> {
    this.bus.sendPrivate(this.identity.peerID, peerID, content);
  }

  async getPeers(): Promise<MeshPeer[]> {
    return this.bus.peersFor(this.identity.peerID);
  }

  async getLocalIdentity(): Promise<MeshLocalIdentity> {
    return { ...this.identity };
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

  receive(message: MeshReceivedMessage): void {
    this.messageReceived.emit(message);
  }

  peerJoined(peer: MeshPeer): void {
    if (this.knownPeers.has(peer.peerID)) return;
    this.knownPeers.set(peer.peerID, peer);
    this.peerConnected.emit(peer);
  }

  peerLeft(peer: MeshPeer): void {
    if (!this.knownPeers.has(peer.peerID)) return;
    this.knownPeers.delete(peer.peerID);
    this.peerDisconnected.emit(peer);
  }

  listenerCounts() {
    return {
      peerConnected: this.peerConnected.size,
      peerDisconnected: this.peerDisconnected.size,
      messageReceived: this.messageReceived.size,
      stateChanged: this.stateChanged.size,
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

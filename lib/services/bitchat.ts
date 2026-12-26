import { Platform } from 'react-native';
import {
  MeshSession,
  createDefaultTransport,
  parseEnvelope,
  type MeshBluetoothStatus,
  type MeshPeer,
  type MeshReceivedMessage,
  type MeshState,
} from '../../modules/mesh-kit';
import { parseMeshMessage, protocolFamily } from '../protocol/meshMessage';
import { getMeshNickname } from './identity';
import { createWalletSigner, createWalletVerifier } from './meshSigner';

export interface BitchatPeer {
  peerID: string;
  nickname: string;
  rssi?: number;
}

export interface BitchatMessage {
  id: string;
  content: string;
  sender: string;
  senderNickname: string;
  senderPeerID?: string;
  channel?: string;
  timestamp: number;
  receivedAt?: number;
  isPrivate: boolean;
  isEncrypted?: boolean;
  hops?: number;
  ttl?: number;
  protocolVersion?: number;
}

export interface BitchatChannel {
  id: string;
  name: string;
  memberCount: number;
  isGeohash: boolean;
}

type MessageListener = (message: BitchatMessage) => void;
type PeerListener = (peer: BitchatPeer) => void;
type StatusListener = (status: 'connected' | 'disconnected' | 'scanning') => void;
type MeshStateListener = (state: MeshState) => void;
type BluetoothStatusListener = (status: MeshBluetoothStatus) => void;
type ProtocolHandler = (data: string, message: BitchatMessage) => void;

const MESH_APP_ID = 'meshbet-live';

class BitchatService {
  private isRunning = false;
  private nickname = '';
  private peers: Map<string, BitchatPeer> = new Map();
  private messageListeners: Set<MessageListener> = new Set();
  private peerConnectedListeners: Set<PeerListener> = new Set();
  private peerDisconnectedListeners: Set<PeerListener> = new Set();
  private statusListeners: Set<StatusListener> = new Set();
  private meshStateListeners: Set<MeshStateListener> = new Set();
  private bluetoothStatusListeners: Set<BluetoothStatusListener> = new Set();
  private protocolHandlers: Map<string, Set<ProtocolHandler>> = new Map();
  private session: MeshSession | null = null;
  private unsubscribers: Array<() => void> = [];
  private meshState: MeshState = 'idle';
  private bluetoothStatus: MeshBluetoothStatus = 'unknown';
  public localPeerId: string = `peer_${Math.random().toString(36).substr(2, 8)}`;

  registerProtocolHandler(family: 'bet' | 'stream' | string, handler: ProtocolHandler): () => void {
    const handlers = this.protocolHandlers.get(family) ?? new Set<ProtocolHandler>();
    handlers.add(handler);
    this.protocolHandlers.set(family, handlers);
    return () => {
      handlers.delete(handler);
    };
  }

  registerStreamHandler(handler: (data: string) => void): () => void {
    const wrapped: ProtocolHandler = (data) => handler(data);
    return this.registerProtocolHandler('stream', wrapped);
  }

  registerBetHandler(handler: (data: string) => void): () => void {
    const wrapped: ProtocolHandler = (data) => handler(data);
    return this.registerProtocolHandler('bet', wrapped);
  }

  private dispatchProtocol(family: string, content: string, message: BitchatMessage): boolean {
    const handlers = this.protocolHandlers.get(family);
    if (!handlers || handlers.size === 0) {
      return false;
    }
    handlers.forEach((handler) => handler(content, message));
    return true;
  }

  private mapTransportMessage(message: MeshReceivedMessage, content: string): BitchatMessage {
    return {
      id: message.id,
      content,
      sender: message.senderPeerID,
      senderNickname: message.senderNickname,
      senderPeerID: message.senderPeerID,
      channel: message.channel,
      timestamp: message.timestamp,
      receivedAt: message.receivedAt,
      isPrivate: message.isPrivate,
      isEncrypted: message.isEncrypted,
      hops: message.hops,
      ttl: message.ttl,
      protocolVersion: message.protocolVersion,
    };
  }

  private processMessage(msg: BitchatMessage): void {
    const envelope = parseEnvelope(msg.content);
    if (envelope) {
      const family = envelope.topic.startsWith('BET_')
        ? 'bet'
        : envelope.topic.startsWith('STREAM_')
          ? 'stream'
          : envelope.topic === 'CHAT'
            ? 'chat'
            : protocolFamily(envelope.topic);
      const payload =
        envelope.topic === 'CHAT' && typeof envelope.payload === 'object' && envelope.payload && 'text' in (envelope.payload as any)
          ? String((envelope.payload as { text: string }).text)
          : JSON.stringify(envelope.payload);
      if (family !== 'chat' && this.dispatchProtocol(family, payload, msg)) {
        return;
      }
      this.messageListeners.forEach((listener) =>
        listener({
          ...msg,
          content: family === 'chat' ? payload : msg.content,
        })
      );
      return;
    }

    const parsed = parseMeshMessage(msg.content);
    if (parsed?.type) {
      const family = protocolFamily(parsed.type);
      if (family !== 'chat' && this.dispatchProtocol(family, msg.content, msg)) {
        return;
      }
    }

    this.messageListeners.forEach((listener) => listener(msg));
  }

  async initialize() {
    return Platform.OS !== 'web';
  }

  async startServices(nickname?: string): Promise<boolean> {
    this.nickname = nickname || (await getMeshNickname());

    if (this.isRunning) {
      return true;
    }

    try {
      const transport = createDefaultTransport(Platform.OS);
      this.session = new MeshSession({
        app: MESH_APP_ID,
        transport,
        signer: createWalletSigner(),
        verifier: createWalletVerifier(),
        requireSignatures: false,
      });

      this.clearSubscriptions();
      this.unsubscribers.push(
        this.session.onRawMessage((message) => {
          this.processMessage(this.mapTransportMessage(message, message.content));
        })
      );
      this.unsubscribers.push(
        this.session.onPeerConnected((peer: MeshPeer) => {
          const mapped: BitchatPeer = {
            peerID: peer.peerID,
            nickname: peer.nickname,
            rssi: peer.rssi,
          };
          this.peers.set(mapped.peerID, mapped);
          this.peerConnectedListeners.forEach((listener) => listener(mapped));
        })
      );
      this.unsubscribers.push(
        this.session.onPeerDisconnected((peer: MeshPeer) => {
          const existing = this.peers.get(peer.peerID);
          this.peers.delete(peer.peerID);
          this.peerDisconnectedListeners.forEach((listener) =>
            listener(existing ?? { peerID: peer.peerID, nickname: peer.nickname })
          );
        })
      );
      this.unsubscribers.push(
        this.session.onStateChanged((state: MeshState) => {
          this.applyMeshState(state);
        })
      );
      this.unsubscribers.push(
        this.session.onBluetoothStatusChanged((status: MeshBluetoothStatus) => {
          this.applyBluetoothStatus(status);
        })
      );

      await this.session.start({ nickname: this.nickname });
      const identity = await this.session.getLocalIdentity();
      this.localPeerId = identity.peerID;
      this.isRunning = true;
      this.applyBluetoothStatus(this.session.getBluetoothStatus());
      this.applyMeshState(this.session.getState());
      return true;
    } catch (error) {
      console.error('[Mesh] Failed to start mesh-kit:', error);
      return false;
    }
  }

  async ensureStarted(): Promise<boolean> {
    if (this.isRunning) return true;
    return this.startServices();
  }

  async stopServices(): Promise<void> {
    this.clearSubscriptions();
    if (this.session) {
      await this.session.stop();
      this.session = null;
    }
    this.isRunning = false;
    this.peers.clear();
    this.meshState = 'stopped';
    this.bluetoothStatus = 'unknown';
    this.notifyStatus('disconnected');
    this.notifyMeshState('stopped');
    this.notifyBluetoothStatus('unknown');
  }

  async sendMessage(content: string, channel: string = '#general'): Promise<boolean> {
    if (!this.session || !this.isRunning) {
      const started = await this.ensureStarted();
      if (!started || !this.session) return false;
    }

    const localMsg: BitchatMessage = {
      id: `${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      content,
      sender: 'self',
      senderNickname: this.nickname,
      senderPeerID: this.localPeerId,
      channel,
      timestamp: Date.now(),
      isPrivate: false,
    };

    try {
      await this.session!.publish('CHAT', { text: content, channel });
      this.processMessage(localMsg);
      return true;
    } catch (error) {
      console.error('[Mesh] Failed to send message:', error);
      return false;
    }
  }

  async sendProtocol(topic: string, payload: unknown, privateTo?: string): Promise<boolean> {
    if (!this.session || !this.isRunning) {
      const started = await this.ensureStarted();
      if (!started || !this.session) return false;
    }
    try {
      await this.session!.publish(topic, payload, privateTo ? { privateTo } : undefined);
      return true;
    } catch (error) {
      console.error('[Mesh] Failed to send protocol envelope:', error);
      return false;
    }
  }

  async sendPrivateMessage(content: string, peerID: string): Promise<boolean> {
    if (!this.session || !this.isRunning) return false;
    try {
      await this.session.publish('CHAT', { text: content }, { privateTo: peerID });
      return true;
    } catch (error) {
      console.error('[Mesh] Failed to send private message:', error);
      return false;
    }
  }

  async getConnectedPeers(): Promise<BitchatPeer[]> {
    if (!this.session) return Array.from(this.peers.values());
    const peers = await this.session.getPeers();
    peers.forEach((peer) => {
      this.peers.set(peer.peerID, {
        peerID: peer.peerID,
        nickname: peer.nickname,
        rssi: peer.rssi,
      });
    });
    return Array.from(this.peers.values());
  }

  async startDiscovery(): Promise<void> {
    this.notifyStatus('scanning');
    const started = await this.ensureStarted();
    if (!started) {
      this.notifyStatus('disconnected');
      return;
    }
    await this.hydratePeers();
    const bluetooth = this.getBluetoothStatus();
    if (bluetooth === 'poweredOff' || bluetooth === 'unauthorized' || bluetooth === 'unsupported') {
      this.notifyStatus('disconnected');
      return;
    }
    // Discovery stays active until the UI scan window ends. start()/startServices()
    // resolving only means the radio is coming up, not that peer search is done.
    this.notifyStatus('scanning');
  }

  async hydratePeers(): Promise<void> {
    const peers = await this.getConnectedPeers();
    peers.forEach((peer) => {
      const isNew = !this.peers.has(peer.peerID);
      this.peers.set(peer.peerID, peer);
      if (isNew) {
        this.peerConnectedListeners.forEach((listener) => listener(peer));
      }
    });
  }

  onMessage(listener: MessageListener): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onPeerConnected(listener: PeerListener): () => void {
    this.peerConnectedListeners.add(listener);
    return () => this.peerConnectedListeners.delete(listener);
  }

  onPeerDisconnected(listener: PeerListener): () => void {
    this.peerDisconnectedListeners.add(listener);
    return () => this.peerDisconnectedListeners.delete(listener);
  }

  onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  onMeshStateChange(listener: MeshStateListener): () => void {
    this.meshStateListeners.add(listener);
    return () => this.meshStateListeners.delete(listener);
  }

  onBluetoothStatusChange(listener: BluetoothStatusListener): () => void {
    this.bluetoothStatusListeners.add(listener);
    return () => this.bluetoothStatusListeners.delete(listener);
  }

  getMeshState(): MeshState {
    return this.session?.getState() ?? this.meshState;
  }

  getBluetoothStatus(): MeshBluetoothStatus {
    return this.session?.getBluetoothStatus() ?? this.bluetoothStatus;
  }

  private applyMeshState(state: MeshState) {
    this.meshState = state;
    this.notifyMeshState(state);
    if (state === 'scanning' || state === 'starting') this.notifyStatus('scanning');
    else if (state === 'connected') this.notifyStatus('connected');
    else if (state === 'error' || state === 'stopped' || state === 'idle') this.notifyStatus('disconnected');
  }

  private applyBluetoothStatus(status: MeshBluetoothStatus) {
    this.bluetoothStatus = status;
    this.notifyBluetoothStatus(status);
    if (status === 'poweredOff' || status === 'unauthorized' || status === 'unsupported') {
      this.notifyStatus('disconnected');
    } else if (status === 'unknown' || status === 'resetting') {
      if (this.isRunning) this.notifyStatus('scanning');
    }
  }

  private notifyStatus(status: 'connected' | 'disconnected' | 'scanning') {
    this.statusListeners.forEach((listener) => listener(status));
  }

  private notifyMeshState(state: MeshState) {
    this.meshStateListeners.forEach((listener) => listener(state));
  }

  private notifyBluetoothStatus(status: MeshBluetoothStatus) {
    this.bluetoothStatusListeners.forEach((listener) => listener(status));
  }

  private clearSubscriptions(): void {
    this.unsubscribers.forEach((unsubscribe) => unsubscribe());
    this.unsubscribers = [];
  }

  get running() {
    return this.isRunning;
  }

  get currentNickname() {
    return this.nickname;
  }

  get peerCount() {
    return this.peers.size;
  }

  get connectedPeers(): BitchatPeer[] {
    return Array.from(this.peers.values());
  }
}

export const bitchatService = new BitchatService();

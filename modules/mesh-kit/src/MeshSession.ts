import {
  parseEnvelope,
  sealEnvelope,
  serializeEnvelope,
  verifyEnvelope,
  type MeshEnvelope,
} from './envelope/MeshEnvelope';
import { ReplayWindow } from './envelope/ReplayWindow';
import type { MeshSigner, MeshVerifier } from './envelope/signers';
import { TopicRegistry, type TopicHandler } from './envelope/TopicRegistry';
import type { MeshTransport } from './transport/MeshTransport';
import type {
  MeshBluetoothStatus,
  MeshLocalIdentity,
  MeshPeer,
  MeshReceivedMessage,
  MeshStartOptions,
  MeshState,
  MeshUnsubscribe,
} from './types';

export interface MeshSessionOptions {
  app: string;
  transport: MeshTransport;
  signer?: MeshSigner;
  verifier?: MeshVerifier;
  requireSignatures?: boolean;
  replayWindow?: ReplayWindow;
}

export class MeshSession {
  readonly topics = new TopicRegistry();
  private readonly replay: ReplayWindow;
  private readonly unsubscribers: MeshUnsubscribe[] = [];
  private started = false;

  constructor(private readonly options: MeshSessionOptions) {
    this.replay = options.replayWindow ?? new ReplayWindow();
  }

  get transport(): MeshTransport {
    return this.options.transport;
  }

  async start(startOptions: MeshStartOptions): Promise<void> {
    if (this.started) return;
    this.bindTransport();
    await this.options.transport.start(startOptions);
    this.started = true;
  }

  async stop(): Promise<void> {
    this.unbindTransport();
    await this.options.transport.stop();
    this.started = false;
  }

  onTopic(topic: string, handler: TopicHandler): MeshUnsubscribe {
    return this.topics.register(topic, handler);
  }

  onTopicPrefix(prefix: string, handler: TopicHandler): MeshUnsubscribe {
    return this.topics.registerPrefix(prefix, handler);
  }

  async publish<T>(topic: string, payload: T, opts?: { privateTo?: string }): Promise<MeshEnvelope<T>> {
    const identity = await this.options.transport.getLocalIdentity();
    const sender = this.options.signer?.identity ?? identity.peerID;
    const envelope = await sealEnvelope({
      app: this.options.app,
      topic,
      payload,
      sender,
      senderPeerID: identity.peerID,
      signer: this.options.signer,
    });
    const raw = serializeEnvelope(envelope);
    this.replay.remember({ id: envelope.id, nonce: envelope.nonce, sender: envelope.sender });
    if (opts?.privateTo) {
      await this.options.transport.sendPrivate(raw, opts.privateTo);
    } else {
      await this.options.transport.sendBroadcast(raw);
    }
    return envelope;
  }

  async getPeers(): Promise<MeshPeer[]> {
    return this.options.transport.getPeers();
  }

  async getLocalIdentity(): Promise<MeshLocalIdentity> {
    return this.options.transport.getLocalIdentity();
  }

  getState(): MeshState {
    return this.options.transport.getState();
  }

  getBluetoothStatus(): MeshBluetoothStatus {
    return this.options.transport.getBluetoothStatus();
  }

  onPeerConnected(listener: (peer: MeshPeer) => void): MeshUnsubscribe {
    return this.options.transport.onPeerConnected(listener);
  }

  onPeerDisconnected(listener: (peer: MeshPeer) => void): MeshUnsubscribe {
    return this.options.transport.onPeerDisconnected(listener);
  }

  onStateChanged(listener: (state: MeshState) => void): MeshUnsubscribe {
    return this.options.transport.onStateChanged(listener);
  }

  onBluetoothStatusChanged(listener: (status: MeshBluetoothStatus) => void): MeshUnsubscribe {
    return this.options.transport.onBluetoothStatusChanged(listener);
  }

  onRawMessage(listener: (message: MeshReceivedMessage) => void): MeshUnsubscribe {
    return this.options.transport.onMessageReceived(listener);
  }

  private bindTransport(): void {
    this.unbindTransport();
    this.unsubscribers.push(
      this.options.transport.onMessageReceived((message) => {
        void this.handleIncoming(message);
      })
    );
  }

  private unbindTransport(): void {
    while (this.unsubscribers.length > 0) {
      this.unsubscribers.pop()?.();
    }
  }

  private async handleIncoming(message: MeshReceivedMessage): Promise<void> {
    const envelope = parseEnvelope(message.content);
    if (!envelope || envelope.app !== this.options.app) {
      return;
    }

    const replay = this.replay.accept({
      id: envelope.id,
      nonce: envelope.nonce,
      sender: envelope.sender,
      ts: envelope.ts,
    });
    if (!replay.ok) {
      return;
    }

    if (this.options.requireSignatures || envelope.sig) {
      const valid = await verifyEnvelope(envelope, this.options.verifier);
      if (!valid) {
        return;
      }
    }

    await this.topics.dispatch({ envelope, transport: message });
  }
}

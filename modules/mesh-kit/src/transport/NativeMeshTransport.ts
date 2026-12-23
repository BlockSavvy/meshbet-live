import { createListenerBag, type MeshTransport } from './MeshTransport';
import { loadNativeMeshKit, type NativeMeshKitModule } from '../native/MeshKitModule';
import type {
  MeshLocalIdentity,
  MeshPeer,
  MeshReceivedMessage,
  MeshStartOptions,
  MeshState,
  MeshUnsubscribe,
} from '../types';

export class NativeMeshTransport implements MeshTransport {
  readonly kind = 'native';
  private state: MeshState = 'idle';
  private native: NativeMeshKitModule | null = null;
  private nickname = '';
  private identity: MeshLocalIdentity = { peerID: 'native-local', nickname: '' };
  private readonly subscriptions: Array<{ remove: () => void }> = [];
  private readonly peerConnected = createListenerBag<MeshPeer>();
  private readonly peerDisconnected = createListenerBag<MeshPeer>();
  private readonly messageReceived = createListenerBag<MeshReceivedMessage>();
  private readonly stateChanged = createListenerBag<MeshState>();

  async start(options: MeshStartOptions): Promise<void> {
    this.native = loadNativeMeshKit();
    if (!this.native) {
      throw new Error('MeshKit native module is not available in this build');
    }
    this.nickname = options.nickname;
    this.setState('starting');
    this.clearNativeSubscriptions();
    this.bindNativeEvents(this.native);
    await this.native.start(options.nickname, options.meshId ?? null);
    this.identity = await this.native.getLocalIdentity();
    this.setState('connected');
  }

  async stop(): Promise<void> {
    this.clearNativeSubscriptions();
    if (this.native) {
      await this.native.stop();
    }
    this.setState('stopped');
  }

  async sendBroadcast(content: string, channel?: string): Promise<void> {
    if (!this.native) throw new Error('Native mesh is not started');
    await this.native.sendBroadcast(content, channel ?? null);
  }

  async sendPrivate(content: string, peerID: string): Promise<void> {
    if (!this.native) throw new Error('Native mesh is not started');
    await this.native.sendPrivate(content, peerID);
  }

  async getPeers(): Promise<MeshPeer[]> {
    if (!this.native) return [];
    return this.native.getPeers();
  }

  async getLocalIdentity(): Promise<MeshLocalIdentity> {
    if (!this.native) {
      return { ...this.identity, nickname: this.nickname };
    }
    this.identity = await this.native.getLocalIdentity();
    return this.identity;
  }

  getState(): MeshState {
    return this.state;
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

  private bindNativeEvents(native: NativeMeshKitModule): void {
    const emitter = native as NativeMeshKitModule & {
      addListener: (eventName: string, listener: (event: any) => void) => { remove: () => void };
    };
    if (typeof emitter.addListener !== 'function') {
      return;
    }

    this.subscriptions.push(
      emitter.addListener('onPeerConnected', (peer: MeshPeer) => {
        this.peerConnected.emit(peer);
      })
    );
    this.subscriptions.push(
      emitter.addListener('onPeerDisconnected', (peer: MeshPeer) => {
        this.peerDisconnected.emit(peer);
      })
    );
    this.subscriptions.push(
      emitter.addListener('onMessageReceived', (message: MeshReceivedMessage) => {
        this.messageReceived.emit({
          ...message,
          receivedAt: message.receivedAt ?? Date.now(),
          hops: message.hops ?? Math.max(0, 7 - (message.ttl ?? 7)),
          ttl: message.ttl ?? 7,
          protocolVersion: message.protocolVersion ?? 2,
          isEncrypted: !!message.isEncrypted,
          isPrivate: !!message.isPrivate,
        });
      })
    );
    this.subscriptions.push(
      emitter.addListener('onStateChanged', (event: { state: MeshState }) => {
        this.setState(event.state);
      })
    );
  }

  private clearNativeSubscriptions(): void {
    for (const subscription of this.subscriptions) {
      try {
        subscription.remove();
      } catch {
        // Native runtime may already be torn down.
      }
    }
    this.subscriptions.length = 0;
  }

  private setState(state: MeshState): void {
    this.state = state;
    this.stateChanged.emit(state);
  }
}

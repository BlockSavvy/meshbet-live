import { createListenerBag, type MeshTransport } from './MeshTransport';
import { loadNativeMeshKit, type NativeMeshKitModule } from '../native/MeshKitModule';
import {
  sanitizeNativeIdentity,
  sanitizeNativeMessage,
  sanitizeNativePeer,
  sanitizeNativePeers,
  sanitizeNativeState,
} from '../native/nativePayload';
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
    try {
      await this.native.start(options.nickname, options.meshId ?? null);
      this.identity = sanitizeNativeIdentity(await this.native.getLocalIdentity(), this.nickname);
      this.setState('scanning');
    } catch (error) {
      this.clearNativeSubscriptions();
      this.setState('error');
      throw error;
    }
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
    return sanitizeNativePeers(await this.native.getPeers());
  }

  async getLocalIdentity(): Promise<MeshLocalIdentity> {
    if (!this.native) {
      return { ...this.identity, nickname: this.nickname };
    }
    this.identity = sanitizeNativeIdentity(await this.native.getLocalIdentity(), this.nickname);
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
      emitter.addListener('onPeerConnected', (peer: unknown) => {
        const sanitized = sanitizeNativePeer(peer);
        if (sanitized) {
          this.peerConnected.emit(sanitized);
        }
      })
    );
    this.subscriptions.push(
      emitter.addListener('onPeerDisconnected', (peer: unknown) => {
        const sanitized = sanitizeNativePeer(peer);
        if (sanitized) {
          this.peerDisconnected.emit(sanitized);
        }
      })
    );
    this.subscriptions.push(
      emitter.addListener('onMessageReceived', (message: unknown) => {
        const sanitized = sanitizeNativeMessage(message);
        if (sanitized) {
          this.messageReceived.emit(sanitized);
        }
      })
    );
    this.subscriptions.push(
      emitter.addListener('onStateChanged', (event: unknown) => {
        const state = sanitizeNativeState(event);
        if (state) {
          this.setState(state);
        }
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

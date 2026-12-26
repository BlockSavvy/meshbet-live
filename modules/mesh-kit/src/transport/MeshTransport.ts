import type {
  MeshLocalIdentity,
  MeshPeer,
  MeshReceivedMessage,
  MeshBluetoothStatus,
  MeshStartOptions,
  MeshState,
  MeshUnsubscribe,
} from '../types';

export interface MeshTransport {
  readonly kind: string;
  start(options: MeshStartOptions): Promise<void>;
  stop(): Promise<void>;
  sendBroadcast(content: string, channel?: string): Promise<void>;
  sendPrivate(content: string, peerID: string): Promise<void>;
  getPeers(): Promise<MeshPeer[]>;
  getLocalIdentity(): Promise<MeshLocalIdentity>;
  getState(): MeshState;
  getBluetoothStatus(): MeshBluetoothStatus;
  onPeerConnected(listener: (peer: MeshPeer) => void): MeshUnsubscribe;
  onPeerDisconnected(listener: (peer: MeshPeer) => void): MeshUnsubscribe;
  onMessageReceived(listener: (message: MeshReceivedMessage) => void): MeshUnsubscribe;
  onStateChanged(listener: (state: MeshState) => void): MeshUnsubscribe;
  onBluetoothStatusChanged(listener: (status: MeshBluetoothStatus) => void): MeshUnsubscribe;
}

export function createListenerBag<T>() {
  const listeners = new Set<(value: T) => void>();
  return {
    add(listener: (value: T) => void): MeshUnsubscribe {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(value: T) {
      for (const listener of [...listeners]) {
        listener(value);
      }
    },
    clear() {
      listeners.clear();
    },
    get size() {
      return listeners.size;
    },
  };
}

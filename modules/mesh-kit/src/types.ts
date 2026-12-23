export type MeshState = 'idle' | 'starting' | 'scanning' | 'connected' | 'stopped' | 'error';

export interface MeshPeer {
  peerID: string;
  nickname: string;
  rssi?: number;
  fingerprint?: string;
  lastSeen?: number;
}

export interface MeshReceivedMessage {
  id: string;
  content: string;
  senderPeerID: string;
  senderNickname: string;
  recipientPeerID?: string;
  isPrivate: boolean;
  isEncrypted: boolean;
  receivedAt: number;
  timestamp: number;
  hops: number;
  ttl: number;
  protocolVersion: number;
  channel?: string;
}

export interface MeshStartOptions {
  nickname: string;
  meshId?: string;
}

export type MeshUnsubscribe = () => void;

export interface MeshTransportEvents {
  peerConnected: MeshPeer;
  peerDisconnected: MeshPeer;
  messageReceived: MeshReceivedMessage;
  stateChanged: MeshState;
}

export interface MeshLocalIdentity {
  peerID: string;
  nickname: string;
  fingerprint?: string;
  noisePublicKey?: string;
  signingPublicKey?: string;
}

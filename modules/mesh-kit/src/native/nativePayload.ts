import type {
  MeshBluetoothStatus,
  MeshLocalIdentity,
  MeshPeer,
  MeshReceivedMessage,
  MeshState,
} from '../types';

const MESH_STATES: ReadonlySet<string> = new Set([
  'idle',
  'starting',
  'scanning',
  'connected',
  'stopped',
  'error',
]);

const BLUETOOTH_STATUSES: ReadonlySet<string> = new Set([
  'unknown',
  'resetting',
  'unsupported',
  'unauthorized',
  'poweredOff',
  'poweredOn',
]);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function sanitizeNativePeer(input: unknown): MeshPeer | null {
  const peer = asRecord(input);
  const peerID = asNonEmptyString(peer?.peerID);
  if (!peer || !peerID) {
    return null;
  }
  const nickname = asNonEmptyString(peer.nickname) ?? peerID;
  const rssi = asFiniteNumber(peer.rssi);
  const fingerprint = asNonEmptyString(peer.fingerprint);
  const lastSeen = asFiniteNumber(peer.lastSeen);
  return {
    peerID,
    nickname,
    ...(rssi !== undefined ? { rssi } : {}),
    ...(fingerprint ? { fingerprint } : {}),
    ...(lastSeen !== undefined ? { lastSeen } : {}),
  };
}

export function sanitizeNativePeers(input: unknown): MeshPeer[] {
  if (!Array.isArray(input)) {
    return [];
  }
  return input.map(sanitizeNativePeer).filter((peer): peer is MeshPeer => peer !== null);
}

export function sanitizeNativeIdentity(input: unknown, fallbackNickname = ''): MeshLocalIdentity {
  const identity = asRecord(input);
  return {
    peerID: asNonEmptyString(identity?.peerID) ?? 'native-local',
    nickname: asNonEmptyString(identity?.nickname) ?? fallbackNickname,
    ...(asNonEmptyString(identity?.fingerprint) ? { fingerprint: String(identity?.fingerprint) } : {}),
    ...(asNonEmptyString(identity?.noisePublicKey) ? { noisePublicKey: String(identity?.noisePublicKey) } : {}),
    ...(asNonEmptyString(identity?.signingPublicKey) ? { signingPublicKey: String(identity?.signingPublicKey) } : {}),
  };
}

export function sanitizeNativeMessage(input: unknown): MeshReceivedMessage | null {
  const message = asRecord(input);
  if (!message) {
    return null;
  }
  const content = typeof message.content === 'string' ? message.content : null;
  const senderPeerID = asNonEmptyString(message.senderPeerID);
  if (content === null || !senderPeerID) {
    return null;
  }
  const timestamp = asFiniteNumber(message.timestamp) ?? Date.now();
  const ttl = asFiniteNumber(message.ttl) ?? 7;
  return {
    id: asNonEmptyString(message.id) ?? `${senderPeerID}-${timestamp}`,
    content,
    senderPeerID,
    senderNickname: asNonEmptyString(message.senderNickname) ?? senderPeerID,
    receivedAt: asFiniteNumber(message.receivedAt) ?? Date.now(),
    timestamp,
    hops: asFiniteNumber(message.hops) ?? Math.max(0, 7 - ttl),
    ttl,
    protocolVersion: asFiniteNumber(message.protocolVersion) ?? 2,
    isEncrypted: !!message.isEncrypted,
    isPrivate: !!message.isPrivate,
    ...(asNonEmptyString(message.recipientPeerID) ? { recipientPeerID: String(message.recipientPeerID) } : {}),
    ...(asNonEmptyString(message.channel) ? { channel: String(message.channel) } : {}),
  };
}

export function sanitizeNativeBluetoothStatus(input: unknown): MeshBluetoothStatus | null {
  const record = asRecord(input);
  const status =
    typeof input === 'string'
      ? input
      : typeof record?.bluetooth === 'string'
        ? record.bluetooth
        : typeof record?.status === 'string'
          ? record.status
          : null;
  if (!status) {
    return null;
  }
  if (BLUETOOTH_STATUSES.has(status)) {
    return status as MeshBluetoothStatus;
  }
  if (status === 'on' || status === 'enabled') {
    return 'poweredOn';
  }
  if (status === 'off' || status === 'disabled') {
    return 'poweredOff';
  }
  return null;
}

export function sanitizeNativeState(input: unknown): MeshState | null {
  const record = asRecord(input);
  const state = typeof input === 'string' ? input : record?.state;
  if (typeof state !== 'string') {
    return null;
  }
  if (MESH_STATES.has(state)) {
    return state as MeshState;
  }
  if (state === 'poweredOff' || state === 'unauthorized' || state === 'unsupported') {
    return 'error';
  }
  return null;
}

export function sanitizeNativeStateEvent(input: unknown): {
  state: MeshState;
  bluetooth: MeshBluetoothStatus | null;
} | null {
  const state = sanitizeNativeState(input);
  if (!state) {
    return null;
  }
  return {
    state,
    bluetooth: sanitizeNativeBluetoothStatus(input),
  };
}

export function bluetoothStatusFromMeshState(state: MeshState): MeshBluetoothStatus {
  if (state === 'scanning' || state === 'connected') {
    return 'poweredOn';
  }
  if (state === 'starting') {
    return 'unknown';
  }
  return 'unknown';
}

export function isBluetoothBlocked(status: MeshBluetoothStatus): boolean {
  return status === 'poweredOff' || status === 'unauthorized' || status === 'unsupported';
}

export function stateAfterNativeStart(
  current: MeshState,
  bluetooth: MeshBluetoothStatus
): MeshState {
  if (current === 'error' || current === 'connected' || current === 'scanning' || current === 'stopped') {
    return current;
  }
  if (isBluetoothBlocked(bluetooth)) {
    return 'error';
  }
  if (bluetooth === 'poweredOn') {
    return 'scanning';
  }
  return 'starting';
}

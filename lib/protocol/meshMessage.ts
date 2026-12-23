export const BET_PROTOCOL_TYPES = [
  'BET_PROPOSAL',
  'BET_ACCEPT',
  'BET_REJECT',
  'BET_CANCEL',
  'BET_SETTLE',
  'BET_SETTLE_PROPOSE',
  'BET_SETTLE_CONFIRM',
  'BET_DISPUTE',
  'BET_SYNC',
] as const;

export const STREAM_PROTOCOL_TYPES = [
  'STREAM_ANNOUNCE',
  'STREAM_CHUNK',
  'STREAM_END',
  'STREAM_REQUEST',
  'STREAM_QUALITY',
] as const;

export type BetProtocolType = (typeof BET_PROTOCOL_TYPES)[number];
export type StreamProtocolType = (typeof STREAM_PROTOCOL_TYPES)[number];

export interface MeshEnvelope {
  v: number;
  type: string;
  [key: string]: unknown;
}

export function serializeMeshMessage(payload: MeshEnvelope | Record<string, unknown>): string {
  return JSON.stringify(payload);
}

export function parseMeshMessage(content: string): MeshEnvelope | null {
  if (!content || typeof content !== 'string') {
    return null;
  }

  const trimmed = content.trim();
  if (!trimmed.startsWith('{')) {
    return null;
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
      return null;
    }
    return parsed as MeshEnvelope;
  } catch {
    return null;
  }
}

export function isBetProtocolType(type: string): type is BetProtocolType {
  return (BET_PROTOCOL_TYPES as readonly string[]).includes(type);
}

export function isStreamProtocolType(type: string): type is StreamProtocolType {
  return (STREAM_PROTOCOL_TYPES as readonly string[]).includes(type);
}

export function protocolFamily(type: string): 'bet' | 'stream' | 'chat' {
  if (isBetProtocolType(type)) return 'bet';
  if (isStreamProtocolType(type)) return 'stream';
  return 'chat';
}

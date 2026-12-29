export const PICK_PROTOCOL_TYPES = [
  'PICK_CAST',
  'PICK_RESULT_PROPOSE',
  'PICK_RESULT_CONFIRM',
  'PICK_SYNC',
] as const;

export const GAME_PROTOCOL_TYPES = [
  'GAME_CHALLENGE',
  'GAME_ACCEPT',
  'GAME_DECLINE',
  'GAME_EVENT',
  'GAME_FORFEIT',
  'GAME_REMATCH',
] as const;

export type PickProtocolType = (typeof PICK_PROTOCOL_TYPES)[number];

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

export function isPickProtocolType(type: string): type is PickProtocolType {
  return (PICK_PROTOCOL_TYPES as readonly string[]).includes(type);
}

export function isGameProtocolType(type: string): boolean {
  return (GAME_PROTOCOL_TYPES as readonly string[]).includes(type);
}

export function protocolFamily(type: string): 'pick' | 'game' | 'chat' {
  if (isPickProtocolType(type)) return 'pick';
  if (isGameProtocolType(type)) return 'game';
  return 'chat';
}

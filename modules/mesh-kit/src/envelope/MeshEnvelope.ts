import { canonicalJson } from './canonical';
import type { MeshSigner, MeshVerifier } from './signers';

export const MESH_ENVELOPE_VERSION = 1;

export interface MeshEnvelope<T = unknown> {
  v: number;
  app: string;
  topic: string;
  id: string;
  ts: number;
  nonce: string;
  sender: string;
  senderPeerID?: string;
  payload: T;
  alg?: string;
  sig?: string;
}

export interface EnvelopeSigningFields {
  v: number;
  app: string;
  topic: string;
  id: string;
  ts: number;
  nonce: string;
  sender: string;
  payload: unknown;
}

export function createEnvelopeId(): string {
  return `env_${Date.now().toString(36)}_${randomToken(10)}`;
}

export function createNonce(): string {
  return `${Date.now().toString(36)}_${randomToken(12)}`;
}

export function signingBytes(envelope: EnvelopeSigningFields): string {
  return canonicalJson({
    v: envelope.v,
    app: envelope.app,
    topic: envelope.topic,
    id: envelope.id,
    ts: envelope.ts,
    nonce: envelope.nonce,
    sender: envelope.sender,
    payload: envelope.payload,
  });
}

export async function sealEnvelope<T>(params: {
  app: string;
  topic: string;
  payload: T;
  sender: string;
  senderPeerID?: string;
  signer?: MeshSigner;
  now?: number;
  id?: string;
  nonce?: string;
}): Promise<MeshEnvelope<T>> {
  const envelope: MeshEnvelope<T> = {
    v: MESH_ENVELOPE_VERSION,
    app: params.app,
    topic: params.topic,
    id: params.id ?? createEnvelopeId(),
    ts: params.now ?? Date.now(),
    nonce: params.nonce ?? createNonce(),
    sender: params.sender,
    senderPeerID: params.senderPeerID,
    payload: params.payload,
  };

  if (params.signer) {
    envelope.alg = params.signer.algorithm;
    envelope.sig = await params.signer.sign(signingBytes(envelope));
  }

  return envelope;
}

export function serializeEnvelope(envelope: MeshEnvelope): string {
  return JSON.stringify(envelope);
}

export function parseEnvelope(raw: string): MeshEnvelope | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as MeshEnvelope;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.v !== MESH_ENVELOPE_VERSION ||
      typeof parsed.app !== 'string' ||
      typeof parsed.topic !== 'string' ||
      typeof parsed.id !== 'string' ||
      typeof parsed.ts !== 'number' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.sender !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function verifyEnvelope(
  envelope: MeshEnvelope,
  verifier?: MeshVerifier
): Promise<boolean> {
  if (!envelope.sig) {
    return !verifier;
  }
  if (!verifier) {
    return false;
  }
  return verifier.verify(signingBytes(envelope), envelope.sig, envelope.sender);
}

function randomToken(length: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

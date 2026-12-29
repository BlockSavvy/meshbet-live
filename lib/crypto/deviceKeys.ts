import * as secp from '@noble/secp256k1';

export interface DeviceKeyPair {
  secretKeyHex: string;
  publicKeyHex: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const normalized = hex.trim().toLowerCase();
  if (normalized.length % 2 !== 0) {
    throw new Error('Invalid hex string');
  }
  const bytes = new Uint8Array(normalized.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function generateDeviceKeyPair(): DeviceKeyPair {
  const keys = secp.keygen();
  return {
    secretKeyHex: bytesToHex(keys.secretKey),
    publicKeyHex: bytesToHex(keys.publicKey),
  };
}

export function publicKeyFromSecret(secretKeyHex: string): string {
  return bytesToHex(secp.getPublicKey(hexToBytes(secretKeyHex)));
}

export async function signWithDeviceKey(message: string, secretKeyHex: string): Promise<string> {
  const signature = await secp.signAsync(new TextEncoder().encode(message), hexToBytes(secretKeyHex));
  return bytesToHex(signature);
}

export async function verifyDeviceSignature(
  message: string,
  signatureHex: string,
  publicKeyHex: string
): Promise<boolean> {
  try {
    return await secp.verifyAsync(
      hexToBytes(signatureHex),
      new TextEncoder().encode(message),
      hexToBytes(publicKeyHex)
    );
  } catch {
    return false;
  }
}

export function identitiesMatch(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  return a.toLowerCase() === b.toLowerCase();
}

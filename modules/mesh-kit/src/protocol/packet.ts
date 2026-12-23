export const PROTOCOL = {
  v1HeaderSize: 14,
  v2HeaderSize: 16,
  senderIDSize: 8,
  recipientIDSize: 8,
  signatureSize: 64,
  defaultTtl: 7,
  fragmentChunkSize: 469,
  flags: {
    hasRecipient: 0x01,
    hasSignature: 0x02,
    isCompressed: 0x04,
    hasRoute: 0x08,
    isRSR: 0x10,
  },
  types: {
    announce: 0x01,
    message: 0x02,
    leave: 0x03,
    courierEnvelope: 0x04,
    noiseHandshake: 0x10,
    noiseEncrypted: 0x11,
    fragment: 0x20,
  },
} as const;

export interface MeshPacket {
  version: number;
  type: number;
  ttl: number;
  timestamp: number;
  senderID: Uint8Array;
  recipientID?: Uint8Array;
  route?: Uint8Array[];
  payload: Uint8Array;
  signature?: Uint8Array;
  isRSR?: boolean;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/^0x/, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface PacketCodecOptions {
  compress?: (payload: Uint8Array) => Uint8Array | null;
  decompress?: (payload: Uint8Array, originalSize: number) => Uint8Array | null;
}

export function encodePacket(packet: MeshPacket, options: PacketCodecOptions = {}): Uint8Array {
  const version = packet.version === 1 ? 1 : 2;
  let payload = packet.payload;
  let compressed = false;
  let originalSize = 0;

  if (options.compress && payload.length >= 100) {
    const next = options.compress(payload);
    if (next && next.length > 0 && next.length < payload.length) {
      originalSize = payload.length;
      payload = next;
      compressed = true;
    }
  }

  const lengthFieldBytes = version === 2 ? 4 : 2;
  const payloadDataSize = payload.length + (compressed ? lengthFieldBytes : 0);
  const route = version >= 2 ? packet.route ?? [] : [];
  let flags = 0;
  if (packet.recipientID) flags |= PROTOCOL.flags.hasRecipient;
  if (packet.signature) flags |= PROTOCOL.flags.hasSignature;
  if (compressed) flags |= PROTOCOL.flags.isCompressed;
  if (route.length > 0) flags |= PROTOCOL.flags.hasRoute;
  if (packet.isRSR) flags |= PROTOCOL.flags.isRSR;

  const headerSize = version === 2 ? PROTOCOL.v2HeaderSize : PROTOCOL.v1HeaderSize;
  const routeBytes = route.length > 0 ? 1 + route.length * 8 : 0;
  const total =
    headerSize +
    8 +
    (packet.recipientID ? 8 : 0) +
    routeBytes +
    payloadDataSize +
    (packet.signature ? 64 : 0);

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out[0] = version;
  out[1] = packet.type;
  out[2] = packet.ttl;
  view.setBigUint64(3, BigInt(packet.timestamp), false);
  out[11] = flags;
  if (version === 2) {
    view.setUint32(12, payloadDataSize, false);
  } else {
    view.setUint16(12, payloadDataSize, false);
  }

  let offset = headerSize;
  out.set(padId(packet.senderID), offset);
  offset += 8;

  if (packet.recipientID) {
    out.set(padId(packet.recipientID), offset);
    offset += 8;
  }

  if (route.length > 0) {
    out[offset] = route.length;
    offset += 1;
    for (const hop of route) {
      out.set(padId(hop), offset);
      offset += 8;
    }
  }

  if (compressed) {
    if (version === 2) {
      view.setUint32(offset, originalSize, false);
      offset += 4;
    } else {
      view.setUint16(offset, originalSize, false);
      offset += 2;
    }
  }

  out.set(payload, offset);
  offset += payload.length;

  if (packet.signature) {
    out.set(packet.signature.slice(0, 64), offset);
  }

  return out;
}

export function decodePacket(data: Uint8Array, options: PacketCodecOptions = {}): MeshPacket | null {
  if (data.length < PROTOCOL.v1HeaderSize + 8) return null;
  const version = data[0];
  if (version !== 1 && version !== 2) return null;
  const headerSize = version === 2 ? PROTOCOL.v2HeaderSize : PROTOCOL.v1HeaderSize;
  if (data.length < headerSize + 8) return null;

  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const type = data[1];
  const ttl = data[2];
  const timestamp = Number(view.getBigUint64(3, false));
  const flags = data[11];
  const payloadLength = version === 2 ? view.getUint32(12, false) : view.getUint16(12, false);
  const hasRecipient = (flags & PROTOCOL.flags.hasRecipient) !== 0;
  const hasSignature = (flags & PROTOCOL.flags.hasSignature) !== 0;
  const isCompressed = (flags & PROTOCOL.flags.isCompressed) !== 0;
  const hasRoute = version >= 2 && (flags & PROTOCOL.flags.hasRoute) !== 0;
  const isRSR = (flags & PROTOCOL.flags.isRSR) !== 0;

  let offset = headerSize;
  const senderID = data.slice(offset, offset + 8);
  offset += 8;

  let recipientID: Uint8Array | undefined;
  if (hasRecipient) {
    if (offset + 8 > data.length) return null;
    recipientID = data.slice(offset, offset + 8);
    offset += 8;
  }

  let route: Uint8Array[] | undefined;
  if (hasRoute) {
    if (offset >= data.length) return null;
    const count = data[offset];
    offset += 1;
    route = [];
    for (let i = 0; i < count; i += 1) {
      if (offset + 8 > data.length) return null;
      route.push(data.slice(offset, offset + 8));
      offset += 8;
    }
  }

  if (offset + payloadLength > data.length) return null;
  let payload: Uint8Array;
  if (isCompressed) {
    const lengthFieldBytes = version === 2 ? 4 : 2;
    if (payloadLength < lengthFieldBytes) return null;
    const originalSize = version === 2 ? view.getUint32(offset, false) : view.getUint16(offset, false);
    const compressed = data.slice(offset + lengthFieldBytes, offset + payloadLength);
    if (!options.decompress) return null;
    const inflated = options.decompress(compressed, originalSize);
    if (!inflated || inflated.length !== originalSize) return null;
    payload = inflated;
    offset += payloadLength;
  } else {
    payload = data.slice(offset, offset + payloadLength);
    offset += payloadLength;
  }

  let signature: Uint8Array | undefined;
  if (hasSignature) {
    if (offset + 64 > data.length) return null;
    signature = data.slice(offset, offset + 64);
    offset += 64;
  }

  if (offset !== data.length) {
    // Allow trailing PKCS-style padding used by Noise frames.
    const pad = data[data.length - 1];
    if (!(pad > 0 && pad <= 255 && data.length - offset === pad)) {
      return null;
    }
  }

  return {
    version,
    type,
    ttl,
    timestamp,
    senderID,
    recipientID,
    route,
    payload,
    signature,
    isRSR,
  };
}

export interface Fragment {
  fragmentID: Uint8Array;
  index: number;
  total: number;
  originalType: number;
  chunk: Uint8Array;
}

export function fragmentPayload(
  frame: Uint8Array,
  originalType: number,
  fragmentID: Uint8Array,
  chunkSize = PROTOCOL.fragmentChunkSize
): Uint8Array[] {
  const total = Math.max(1, Math.ceil(frame.length / chunkSize));
  const fragments: Uint8Array[] = [];
  for (let index = 0; index < total; index += 1) {
    const chunk = frame.slice(index * chunkSize, (index + 1) * chunkSize);
    const out = new Uint8Array(8 + 2 + 2 + 1 + chunk.length);
    out.set(padId(fragmentID), 0);
    const view = new DataView(out.buffer);
    view.setUint16(8, index, false);
    view.setUint16(10, total, false);
    out[12] = originalType;
    out.set(chunk, 13);
    fragments.push(out);
  }
  return fragments;
}

export function parseFragment(payload: Uint8Array): Fragment | null {
  if (payload.length < 13) return null;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  return {
    fragmentID: payload.slice(0, 8),
    index: view.getUint16(8, false),
    total: view.getUint16(10, false),
    originalType: payload[12],
    chunk: payload.slice(13),
  };
}

export class FragmentAssembler {
  private readonly assemblies = new Map<string, { total: number; parts: Map<number, Uint8Array>; createdAt: number }>();

  constructor(
    private readonly timeoutMs = 30_000,
    private readonly maxAssemblies = 128
  ) {}

  push(payload: Uint8Array, now = Date.now()): Uint8Array | null {
    this.prune(now);
    const fragment = parseFragment(payload);
    if (!fragment || fragment.total < 1 || fragment.index >= fragment.total) {
      return null;
    }
    const key = bytesToHex(fragment.fragmentID);
    let assembly = this.assemblies.get(key);
    if (!assembly) {
      if (this.assemblies.size >= this.maxAssemblies) {
        const oldest = this.assemblies.keys().next().value;
        if (oldest) this.assemblies.delete(oldest);
      }
      assembly = { total: fragment.total, parts: new Map(), createdAt: now };
      this.assemblies.set(key, assembly);
    }
    assembly.parts.set(fragment.index, fragment.chunk);
    if (assembly.parts.size !== assembly.total) {
      return null;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (let i = 0; i < assembly.total; i += 1) {
      const part = assembly.parts.get(i);
      if (!part) return null;
      chunks.push(part);
      size += part.length;
    }
    const out = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    this.assemblies.delete(key);
    return out;
  }

  private prune(now: number): void {
    for (const [key, assembly] of this.assemblies) {
      if (now - assembly.createdAt > this.timeoutMs) {
        this.assemblies.delete(key);
      }
    }
  }
}

function padId(id: Uint8Array): Uint8Array {
  const out = new Uint8Array(8);
  out.set(id.slice(0, 8));
  return out;
}

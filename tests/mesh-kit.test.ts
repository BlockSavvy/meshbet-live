import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deflateSync, inflateSync } from 'node:zlib';
import {
  FragmentAssembler,
  InMemoryMeshBus,
  MeshSession,
  ReplayWindow,
  bytesToHex,
  createStaticSigner,
  createStaticVerifier,
  decodePacket,
  encodePacket,
  fragmentPayload,
  hexToBytes,
  parseEnvelope,
  sealEnvelope,
  serializeEnvelope,
  signingBytes,
  verifyEnvelope,
} from '../modules/mesh-kit/src';

const codec = {
  compress: (payload: Uint8Array) => new Uint8Array(deflateSync(payload)),
  decompress: (payload: Uint8Array, originalSize: number) => {
    const inflated = new Uint8Array(inflateSync(payload));
    return inflated.length === originalSize ? inflated : null;
  },
};

describe('mesh-kit packet framing', () => {
  it('round-trips a v2 public message and matches the Bitchat header layout', () => {
    const packet = {
      version: 2,
      type: 0x02,
      ttl: 7,
      timestamp: 1764460800000,
      senderID: hexToBytes('1122334455667788'),
      payload: new TextEncoder().encode('hello mesh'),
    };
    const encoded = encodePacket(packet);
    assert.equal(encoded[0], 2);
    assert.equal(encoded[1], 0x02);
    assert.equal(encoded[2], 7);
    const decoded = decodePacket(encoded);
    assert.equal(decoded?.version, 2);
    assert.equal(new TextDecoder().decode(decoded?.payload), 'hello mesh');
    assert.equal(bytesToHex(decoded!.senderID), '1122334455667788');
  });

  it('round-trips a v2 routed signed frame from the upstream layout', () => {
    const packet = {
      version: 2,
      type: 0x11,
      ttl: 3,
      timestamp: 1764460800000,
      senderID: hexToBytes('1122334455667788'),
      recipientID: hexToBytes('99aabbccddeeff00'),
      route: [hexToBytes('aa01020304050607'), hexToBytes('bb01020304050607')],
      payload: hexToBytes('deadbeef01020304'),
      signature: hexToBytes('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f202122232425262728292a2b2c2d2e2f303132333435363738393a3b3c3d3e3f'),
      isRSR: true,
    };
    const encoded = encodePacket(packet);
    const decoded = decodePacket(encoded);
    assert.equal(decoded?.route?.length, 2);
    assert.equal(decoded?.isRSR, true);
    assert.equal(bytesToHex(decoded!.recipientID!), '99aabbccddeeff00');
  });

  it('compresses large payloads with zlib and restores them', () => {
    const payload = new TextEncoder().encode('mesh-kit '.repeat(80));
    const encoded = encodePacket(
      {
        version: 2,
        type: 0x02,
        ttl: 5,
        timestamp: Date.now(),
        senderID: hexToBytes('1122334455667788'),
        payload,
      },
      codec
    );
    assert.ok((encoded[11] & 0x04) !== 0);
    const decoded = decodePacket(encoded, codec);
    assert.equal(new TextDecoder().decode(decoded?.payload), new TextDecoder().decode(payload));
  });

  it('fragments and reassembles frames larger than the BLE chunk size', () => {
    const frame = new Uint8Array(1200).map((_, i) => i % 251);
    const parts = fragmentPayload(frame, 0x02, hexToBytes('0102030405060708'));
    assert.ok(parts.length > 1);
    const assembler = new FragmentAssembler();
    let restored: Uint8Array | null = null;
    for (const part of parts) {
      restored = assembler.push(part) ?? restored;
    }
    assert.ok(restored);
    assert.deepEqual([...restored!], [...frame]);
  });
});

describe('mesh-kit envelopes', () => {
  it('signs canonical JSON and rejects a forged sender', async () => {
    const signer = createStaticSigner({
      identity: 'alice',
      algorithm: 'test',
      sign: async (payload) => `sig:${payload.length}:alice`,
    });
    const verifier = createStaticVerifier(async (payload, signature, sender) => {
      return signature === `sig:${payload.length}:${sender}`;
    });
    const envelope = await sealEnvelope({
      app: 'demo',
      topic: 'CHAT',
      payload: { text: 'hi' },
      sender: 'alice',
      signer,
    });
    assert.equal(await verifyEnvelope(envelope, verifier), true);
    envelope.sender = 'mallory';
    assert.equal(await verifyEnvelope(envelope, verifier), false);
    assert.equal(signingBytes(envelope).includes('"sender":"mallory"'), true);
  });

  it('rejects replayed ids, nonces, and stale timestamps', () => {
    const window = new ReplayWindow({ maxAgeMs: 60_000, maxFutureSkewMs: 1_000 });
    const now = 1_000_000;
    assert.equal(window.accept({ id: 'm1', nonce: 'n1', sender: 'a', ts: now, now }).ok, true);
    assert.equal(window.accept({ id: 'm1', nonce: 'n2', sender: 'a', ts: now, now }).reason, 'duplicate_id');
    assert.equal(window.accept({ id: 'm2', nonce: 'n1', sender: 'a', ts: now, now }).reason, 'duplicate_nonce');
    assert.equal(window.accept({ id: 'm3', nonce: 'n3', sender: 'a', ts: now - 120_000, now }).reason, 'stale');
  });
});

describe('InMemoryMeshBus multi-peer scenarios', () => {
  it('discovers peers, broadcasts, delivers private messages, and unsubscribes cleanly', async () => {
    const bus = new InMemoryMeshBus();
    const aliceT = bus.createTransport({ peerID: 'alice', nickname: 'Alice' });
    const bobT = bus.createTransport({ peerID: 'bob', nickname: 'Bob' });
    const alice = new MeshSession({ app: 'demo', transport: aliceT });
    const bob = new MeshSession({ app: 'demo', transport: bobT });

    const seen: string[] = [];
    const unsub = bob.onPeerConnected((peer) => seen.push(peer.peerID));
    await alice.start({ nickname: 'Alice' });
    await bob.start({ nickname: 'Bob' });
    assert.deepEqual(seen, ['alice']);
    unsub();
    unsub();
    assert.equal(bobT.listenerCounts().peerConnected, 0);

    const received: string[] = [];
    bob.onTopic('CHAT', ({ envelope, transport }) => {
      received.push(String((envelope.payload as { text: string }).text));
      assert.equal(transport.senderPeerID, 'alice');
      assert.equal(transport.protocolVersion, 2);
      assert.equal(typeof transport.receivedAt, 'number');
      assert.equal(typeof transport.ttl, 'number');
      assert.equal(typeof transport.hops, 'number');
    });

    await alice.publish('CHAT', { text: 'hello mesh' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(received, ['hello mesh']);

    const privateSeen: string[] = [];
    bob.onTopic('DM', ({ envelope, transport }) => {
      privateSeen.push(String((envelope.payload as { text: string }).text));
      assert.equal(transport.isPrivate, true);
      assert.equal(transport.isEncrypted, true);
    });
    await alice.publish('DM', { text: 'secret' }, { privateTo: 'bob' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(privateSeen, ['secret']);
  });

  it('drops traffic across a partition and rejects a replayed broadcast', async () => {
    const bus = new InMemoryMeshBus();
    const alice = new MeshSession({
      app: 'demo',
      transport: bus.createTransport({ peerID: 'alice', nickname: 'Alice' }),
    });
    const bob = new MeshSession({
      app: 'demo',
      transport: bus.createTransport({ peerID: 'bob', nickname: 'Bob' }),
    });
    await alice.start({ nickname: 'Alice' });
    await bob.start({ nickname: 'Bob' });

    const received: string[] = [];
    bob.onTopic('CHAT', ({ envelope }) => {
      received.push((envelope.payload as { text: string }).text);
    });

    bus.partition('alice', 'bob');
    await alice.publish('CHAT', { text: 'blocked' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(received, []);

    bus.heal('alice', 'bob');
    await alice.publish('CHAT', { text: 'open' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    bus.replayLastBroadcast();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(received, ['open']);
  });

  it('round-trips a serialized envelope through parseEnvelope', async () => {
    const envelope = await sealEnvelope({
      app: 'demo',
      topic: 'CHAT',
      payload: { text: 'x' },
      sender: 'alice',
    });
    const parsed = parseEnvelope(serializeEnvelope(envelope));
    assert.equal(parsed?.id, envelope.id);
  });
});

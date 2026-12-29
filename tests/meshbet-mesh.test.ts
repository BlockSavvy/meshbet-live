import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  InMemoryMeshBus,
  MeshSession,
  createStaticSigner,
  createStaticVerifier,
} from '../modules/mesh-kit/src';
import {
  generateDeviceKeyPair,
  signWithDeviceKey,
  verifyDeviceSignature,
} from '../lib/crypto/deviceKeys';
import { scoreConfirmedPicks, type EventResult, type FanPick } from '../lib/protocol/pickProtocol';

function deviceSigner(keys: { secretKeyHex: string; publicKeyHex: string }) {
  return createStaticSigner({
    identity: keys.publicKeyHex.toLowerCase(),
    algorithm: 'secp256k1',
    sign: (payload) => signWithDeviceKey(payload, keys.secretKeyHex),
  });
}

function deviceVerifier() {
  return createStaticVerifier(async (payload, signature, sender) => {
    return verifyDeviceSignature(payload, signature, sender);
  });
}

describe('two-peer free picks and confirmed results over mesh-kit', () => {
  it('casts picks and confirms a result with signed envelopes', async () => {
    const creator = generateDeviceKeyPair();
    const opponent = generateDeviceKeyPair();
    const bus = new InMemoryMeshBus();

    const creatorSession = new MeshSession({
      app: 'meshbet-live',
      transport: bus.createTransport({ peerID: 'peer-creator', nickname: 'Creator' }),
      signer: deviceSigner(creator),
      verifier: deviceVerifier(),
      requireSignatures: true,
    });
    const opponentSession = new MeshSession({
      app: 'meshbet-live',
      transport: bus.createTransport({ peerID: 'peer-opponent', nickname: 'Opponent' }),
      signer: deviceSigner(opponent),
      verifier: deviceVerifier(),
      requireSignatures: true,
    });

    await creatorSession.start({ nickname: 'Creator' });
    await opponentSession.start({ nickname: 'Opponent' });

    const picks: FanPick[] = [];
    const confirmations = new Set<string>();
    let result: EventResult | null = null;

    const ingest = async ({ envelope }: any) => {
      const body = envelope.payload;
      if (envelope.topic === 'PICK_CAST') {
        picks.push(body.payload);
      }
      if (envelope.topic === 'PICK_RESULT_PROPOSE' || envelope.topic === 'PICK_RESULT_CONFIRM') {
        confirmations.add(envelope.sender);
        result = {
          eventId: 'game_1',
          eventName: 'Chiefs vs Bills',
          winnerSelection: body.payload.winnerSelection ?? body.winnerSelection ?? 'Chiefs',
          proposedBy: envelope.sender,
          confirmations: Array.from(confirmations),
          status: confirmations.size >= 2 ? 'confirmed' : 'pending',
        };
      }
    };

    creatorSession.onTopicPrefix('PICK_', ingest);
    opponentSession.onTopicPrefix('PICK_', ingest);

    await creatorSession.publish('PICK_CAST', {
      type: 'PICK_CAST',
      pickId: 'pick_mesh_1',
      payload: {
        id: 'pick_mesh_1',
        eventId: 'game_1',
        eventName: 'Chiefs vs Bills',
        sport: 'nfl',
        identity: creator.publicKeyHex,
        nickname: 'Creator',
        peerId: 'peer-creator',
        selection: 'Chiefs',
        createdAt: 1,
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(picks.length >= 1, true);

    await opponentSession.publish('PICK_CAST', {
      type: 'PICK_CAST',
      pickId: 'pick_mesh_2',
      payload: {
        id: 'pick_mesh_2',
        eventId: 'game_1',
        eventName: 'Chiefs vs Bills',
        sport: 'nfl',
        identity: opponent.publicKeyHex,
        nickname: 'Opponent',
        peerId: 'peer-opponent',
        selection: 'Bills',
        createdAt: 2,
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    await creatorSession.publish('PICK_RESULT_PROPOSE', {
      type: 'PICK_RESULT_PROPOSE',
      pickId: 'game_1',
      payload: { winnerSelection: 'Chiefs' },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(result?.status, 'pending');

    await opponentSession.publish('PICK_RESULT_CONFIRM', {
      type: 'PICK_RESULT_CONFIRM',
      pickId: 'game_1',
      payload: { winnerSelection: 'Chiefs' },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(result?.status, 'confirmed');

    const scored = scoreConfirmedPicks(picks, result ? [result] : []);
    assert.equal(scored.leaderboard[0]?.nickname, 'Creator');
  });

  it('rejects a pick envelope whose signature does not match the sender key', async () => {
    const creator = generateDeviceKeyPair();
    const attacker = generateDeviceKeyPair();
    const bus = new InMemoryMeshBus();
    const honest = new MeshSession({
      app: 'meshbet-live',
      transport: bus.createTransport({ peerID: 'honest', nickname: 'Honest' }),
      signer: deviceSigner(creator),
      verifier: deviceVerifier(),
      requireSignatures: true,
    });
    const peer = new MeshSession({
      app: 'meshbet-live',
      transport: bus.createTransport({ peerID: 'peer', nickname: 'Peer' }),
      signer: deviceSigner(attacker),
      verifier: deviceVerifier(),
      requireSignatures: true,
    });
    await honest.start({ nickname: 'Honest' });
    await peer.start({ nickname: 'Peer' });

    let received = 0;
    honest.onTopicPrefix('PICK_', () => {
      received += 1;
    });

    const envelope = await peer.publish('PICK_CAST', { pickId: 'x', type: 'PICK_CAST', payload: {} });
    await new Promise((resolve) => setTimeout(resolve, 20));
    received = 0;
    envelope.sender = creator.publicKeyHex.toLowerCase();
    envelope.id = `${envelope.id}_forged`;
    envelope.nonce = `${envelope.nonce}_forged`;
    await peer.transport.sendBroadcast(JSON.stringify(envelope));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(received, 0);
  });
});

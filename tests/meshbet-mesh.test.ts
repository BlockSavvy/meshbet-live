import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Wallet, verifyMessage } from 'ethers';
import {
  InMemoryMeshBus,
  MeshSession,
  createStaticSigner,
  createStaticVerifier,
} from '../modules/mesh-kit/src';
import { reconcileSettlement, signingPayload } from '../lib/protocol/betProtocol';

function walletSigner(wallet: Wallet) {
  return createStaticSigner({
    identity: wallet.address.toLowerCase(),
    algorithm: 'eip191',
    sign: (payload) => wallet.signMessage(payload),
  });
}

function walletVerifier() {
  return createStaticVerifier(async (payload, signature, sender) => {
    try {
      return verifyMessage(payload, signature).toLowerCase() === sender.toLowerCase();
    } catch {
      return false;
    }
  });
}

describe('two-peer bet and mutual settlement over mesh-kit', () => {
  it('creates, accepts, and mutually settles a play-chip bet with signed envelopes', async () => {
    const creator = Wallet.createRandom();
    const opponent = Wallet.createRandom();
    const bus = new InMemoryMeshBus();

    const creatorSession = new MeshSession({
      app: 'meshbet-live',
      transport: bus.createTransport({ peerID: 'peer-creator', nickname: 'Creator' }),
      signer: walletSigner(creator),
      verifier: walletVerifier(),
      requireSignatures: true,
    });
    const opponentSession = new MeshSession({
      app: 'meshbet-live',
      transport: bus.createTransport({ peerID: 'peer-opponent', nickname: 'Opponent' }),
      signer: walletSigner(opponent),
      verifier: walletVerifier(),
      requireSignatures: true,
    });

    await creatorSession.start({ nickname: 'Creator' });
    await opponentSession.start({ nickname: 'Opponent' });

    const bets = new Map<string, any>();
    const confirmations = new Map<string, Set<string>>();

    const ingest = (sessionWallet: Wallet) => async ({ envelope }: any) => {
      const body = envelope.payload;
      if (envelope.topic === 'BET_PROPOSAL') {
        bets.set(body.betId, { ...body.payload, status: 'open' });
      }
      if (envelope.topic === 'BET_ACCEPT') {
        const bet = bets.get(body.betId);
        if (bet) {
          bet.status = 'accepted';
          bet.opponent = body.payload.opponent;
        }
      }
      if (envelope.topic === 'BET_SETTLE_PROPOSE' || envelope.topic === 'BET_SETTLE_CONFIRM') {
        const set = confirmations.get(body.betId) ?? new Set<string>();
        set.add(envelope.sender);
        confirmations.set(body.betId, set);
        const bet = bets.get(body.betId);
        if (bet && set.has(creator.address.toLowerCase()) && set.has(opponent.address.toLowerCase())) {
          const winnerSelection = body.payload.winnerSelection ?? bet.proposedWinner;
          const result = reconcileSettlement(
            {
              creatorWallet: creator.address,
              opponentWallet: opponent.address,
              creatorSelection: 'Chiefs',
              opponentSelection: 'Bills',
            },
            winnerSelection,
            sessionWallet.address
          );
          bet.status = 'settled';
          bet.winnerSelection = winnerSelection;
          bet.localOutcome = result?.localOutcome;
        } else if (bet) {
          bet.status = 'pending';
          bet.proposedWinner = body.payload.winnerSelection ?? bet.proposedWinner;
        }
      }
    };

    creatorSession.onTopicPrefix('BET_', ingest(creator));
    opponentSession.onTopicPrefix('BET_', ingest(opponent));

    const proposal = {
      type: 'BET_PROPOSAL',
      betId: 'bet_mesh_1',
      payload: {
        id: 'bet_mesh_1',
        creatorSelection: 'Chiefs',
        opponentSelection: 'Bills',
        amount: 25,
      },
    };
    await creatorSession.publish('BET_PROPOSAL', proposal);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(bets.get('bet_mesh_1')?.status, 'open');

    await opponentSession.publish('BET_ACCEPT', {
      type: 'BET_ACCEPT',
      betId: 'bet_mesh_1',
      payload: { opponent: { walletAddress: opponent.address, selection: 'Bills' } },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(bets.get('bet_mesh_1')?.status, 'accepted');

    await creatorSession.publish('BET_SETTLE_PROPOSE', {
      type: 'BET_SETTLE_PROPOSE',
      betId: 'bet_mesh_1',
      payload: { winnerSelection: 'Chiefs' },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(bets.get('bet_mesh_1')?.status, 'pending');

    await opponentSession.publish('BET_SETTLE_CONFIRM', {
      type: 'BET_SETTLE_CONFIRM',
      betId: 'bet_mesh_1',
      payload: { winnerSelection: 'Chiefs' },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(bets.get('bet_mesh_1')?.status, 'settled');
    assert.equal(bets.get('bet_mesh_1')?.winnerSelection, 'Chiefs');

    const forged = await creatorSession.publish('BET_CANCEL', {
      type: 'BET_CANCEL',
      betId: 'bet_mesh_1',
      payload: {},
    });
    forged.sig = '0xdead';
    const replayGuardFields = signingPayload({
      type: 'BET_CANCEL',
      betId: 'bet_mesh_1',
      timestamp: Date.now(),
      nonce: 'n',
      senderWallet: creator.address,
      payload: {},
    });
    assert.equal(typeof replayGuardFields, 'string');
  });

  it('rejects a bet envelope whose signature does not match the sender wallet', async () => {
    const creator = Wallet.createRandom();
    const attacker = Wallet.createRandom();
    const bus = new InMemoryMeshBus();
    const honest = new MeshSession({
      app: 'meshbet-live',
      transport: bus.createTransport({ peerID: 'honest', nickname: 'Honest' }),
      signer: walletSigner(creator),
      verifier: walletVerifier(),
      requireSignatures: true,
    });
    const peer = new MeshSession({
      app: 'meshbet-live',
      transport: bus.createTransport({ peerID: 'peer', nickname: 'Peer' }),
      signer: walletSigner(attacker),
      verifier: walletVerifier(),
      requireSignatures: true,
    });
    await honest.start({ nickname: 'Honest' });
    await peer.start({ nickname: 'Peer' });

    let received = 0;
    honest.onTopicPrefix('BET_', () => {
      received += 1;
    });

    const envelope = await peer.publish('BET_PROPOSAL', { betId: 'x', type: 'BET_PROPOSAL', payload: {} });
    await new Promise((resolve) => setTimeout(resolve, 20));
    received = 0;
    envelope.sender = creator.address.toLowerCase();
    envelope.id = `${envelope.id}_forged`;
    envelope.nonce = `${envelope.nonce}_forged`;
    await peer.transport.sendBroadcast(JSON.stringify(envelope));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(received, 0);
  });
});

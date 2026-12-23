import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Wallet } from 'ethers';
import { signingPayload, reconcileSettlement, parseBetMessage, serializeBetMessage } from '../lib/protocol/betProtocol';
import { ReplayGuard } from '../lib/protocol/replayGuard';
import { parseMeshMessage, serializeMeshMessage, protocolFamily } from '../lib/protocol/meshMessage';
import { computePlayChipBalance, STARTING_PLAY_CHIPS } from '../lib/protocol/chips';

describe('signature verification', () => {
  it('accepts a signature from the claimed wallet and rejects a forged sender', async () => {
    const wallet = Wallet.createRandom();
    const other = Wallet.createRandom();
    const fields = {
      type: 'BET_PROPOSAL',
      betId: 'bet_1',
      timestamp: Date.now(),
      nonce: 'nonce_1',
      senderWallet: wallet.address,
      payload: { amount: 25 },
    };
    const payload = signingPayload(fields);
    const signature = await wallet.signMessage(payload);

    const recovered = Wallet.fromPhrase(wallet.mnemonic!.phrase);
    assert.equal((await Promise.resolve(recovered.address)).toLowerCase(), wallet.address.toLowerCase());
    assert.equal((await import('ethers')).verifyMessage(payload, signature).toLowerCase(), wallet.address.toLowerCase());
    assert.notEqual((await import('ethers')).verifyMessage(payload, signature).toLowerCase(), other.address.toLowerCase());
  });
});

describe('replay protection', () => {
  it('rejects duplicate ids, duplicate nonces, and stale timestamps', () => {
    const guard = new ReplayGuard({ maxAgeMs: 60_000, maxFutureSkewMs: 1_000 });
    const now = 1_000_000;

    assert.equal(guard.accept({ messageId: 'm1', nonce: 'n1', senderKey: '0xabc', timestamp: now, now }).ok, true);
    assert.equal(guard.accept({ messageId: 'm1', nonce: 'n2', senderKey: '0xabc', timestamp: now, now }).reason, 'duplicate_id');
    assert.equal(guard.accept({ messageId: 'm2', nonce: 'n1', senderKey: '0xabc', timestamp: now, now }).reason, 'duplicate_nonce');
    assert.equal(guard.accept({ messageId: 'm3', nonce: 'n3', senderKey: '0xabc', timestamp: now - 120_000, now }).reason, 'stale');
    assert.equal(guard.accept({ messageId: 'm4', nonce: 'n4', senderKey: '0xabc', timestamp: now + 5_000, now }).reason, 'future');
  });
});

describe('settlement reconciliation', () => {
  const bet = {
    creatorWallet: '0xCreator',
    opponentWallet: '0xOpponent',
    creatorSelection: 'Chiefs',
    opponentSelection: 'Bills',
  };

  it('maps winnerSelection onto creator and opponent outcomes', () => {
    const creatorWin = reconcileSettlement(bet, 'Chiefs', '0xCreator');
    assert.equal(creatorWin?.localOutcome, 'win');
    assert.equal(creatorWin?.opponentOutcome, 'loss');

    const opponentView = reconcileSettlement(bet, 'Chiefs', '0xOpponent');
    assert.equal(opponentView?.localOutcome, 'loss');
  });

  it('rejects an unknown winner selection', () => {
    assert.equal(reconcileSettlement(bet, 'Draw', '0xCreator'), null);
  });
});

describe('mesh message serialization', () => {
  it('round-trips protocol envelopes and classifies families', () => {
    const envelope = { v: 1, type: 'BET_ACCEPT', betId: 'bet_9', payload: { ok: true } };
    const raw = serializeMeshMessage(envelope);
    const parsed = parseMeshMessage(raw);
    assert.equal(parsed?.type, 'BET_ACCEPT');
    assert.equal(protocolFamily('BET_ACCEPT'), 'bet');
    assert.equal(protocolFamily('STREAM_ANNOUNCE'), 'stream');
    assert.equal(parseMeshMessage('hello mesh'), null);

    const betRaw = serializeBetMessage({ ...envelope, senderWallet: '0xabc' });
    assert.equal(parseBetMessage(betRaw)?.betId, 'bet_9');
  });
});

describe('play chip accounting', () => {
  it('starts at the labeled play-chip balance and locks open stakes', () => {
    const open = computePlayChipBalance([
      {
        amount: 100,
        odds: 2,
        status: 'open',
        creatorWallet: '0xabc',
      },
    ], '0xabc');

    assert.equal(open.starting, STARTING_PLAY_CHIPS);
    assert.equal(open.available, STARTING_PLAY_CHIPS - 100);
    assert.equal(open.locked, 100);
    assert.equal(open.label, 'Play chips');
  });
});

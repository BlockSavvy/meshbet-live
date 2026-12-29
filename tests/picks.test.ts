import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeFanPickSplit,
  POINTS_PER_CORRECT_PICK,
  resultHasQuorum,
  scoreConfirmedPicks,
  signingPayload,
  type EventResult,
  type FanPick,
} from '../lib/protocol/pickProtocol';
import {
  generateDeviceKeyPair,
  signWithDeviceKey,
  verifyDeviceSignature,
} from '../lib/crypto/deviceKeys';

function pick(partial: Partial<FanPick> & Pick<FanPick, 'identity' | 'selection' | 'eventId'>): FanPick {
  return {
    id: `${partial.eventId}-${partial.identity}`,
    eventName: 'Chiefs vs Bills',
    sport: 'americanfootball_nfl',
    nickname: partial.nickname ?? partial.identity,
    peerId: partial.peerId ?? 'peer',
    createdAt: partial.createdAt ?? 1,
    ...partial,
  };
}

describe('device key signatures', () => {
  it('accepts a signature from the claimed device key and rejects a forged sender', async () => {
    const device = generateDeviceKeyPair();
    const other = generateDeviceKeyPair();
    const payload = signingPayload({
      type: 'PICK_CAST',
      pickId: 'pick_1',
      timestamp: Date.now(),
      nonce: 'nonce_1',
      senderIdentity: device.publicKeyHex,
      payload: { selection: 'Chiefs' },
    });
    const signature = await signWithDeviceKey(payload, device.secretKeyHex);
    assert.equal(await verifyDeviceSignature(payload, signature, device.publicKeyHex), true);
    assert.equal(await verifyDeviceSignature(payload, signature, other.publicKeyHex), false);
  });
});

describe('fan pick scoring', () => {
  it('awards points and streaks for confirmed correct picks', () => {
    const picks = [
      pick({ identity: 'a', nickname: 'Ann', selection: 'Chiefs', eventId: 'g1', createdAt: 1 }),
      pick({ identity: 'a', nickname: 'Ann', selection: 'Bills', eventId: 'g2', createdAt: 2 }),
      pick({ identity: 'b', nickname: 'Bea', selection: 'Bills', eventId: 'g1', createdAt: 1 }),
    ];
    const results: EventResult[] = [
      {
        eventId: 'g1',
        eventName: 'Game 1',
        winnerSelection: 'Chiefs',
        proposedBy: 'a',
        confirmations: ['a', 'b'],
        status: 'confirmed',
      },
      {
        eventId: 'g2',
        eventName: 'Game 2',
        winnerSelection: 'Bills',
        proposedBy: 'a',
        confirmations: ['a'],
        status: 'confirmed',
      },
    ];

    const { leaderboard } = scoreConfirmedPicks(picks, results);
    const ann = leaderboard.find((row) => row.identity === 'a');
    const bea = leaderboard.find((row) => row.identity === 'b');
    assert.equal(ann?.points, POINTS_PER_CORRECT_PICK * 2);
    assert.equal(ann?.streak, 2);
    assert.equal(bea?.points, 0);
    assert.equal(bea?.correct, 0);
  });

  it('computes fan pick percentages from the latest pick per identity', () => {
    const split = computeFanPickSplit(
      [
        pick({ identity: 'a', selection: 'Chiefs', eventId: 'g1', createdAt: 1 }),
        pick({ identity: 'a', selection: 'Bills', eventId: 'g1', createdAt: 2 }),
        pick({ identity: 'b', selection: 'Bills', eventId: 'g1', createdAt: 3 }),
      ],
      'g1',
      ['Chiefs', 'Bills']
    );
    assert.equal(split.find((item) => item.selection === 'Chiefs')?.percent, 0);
    assert.equal(split.find((item) => item.selection === 'Bills')?.percent, 100);
  });

  it('requires two confirmations when more than one fan picked', () => {
    const pending: EventResult = {
      eventId: 'g1',
      eventName: 'Game 1',
      winnerSelection: 'Chiefs',
      proposedBy: 'a',
      confirmations: ['a'],
      status: 'pending',
    };
    assert.equal(resultHasQuorum(pending, 1), true);
    assert.equal(resultHasQuorum(pending, 2), false);
    assert.equal(resultHasQuorum({ ...pending, confirmations: ['a', 'b'] }, 2), true);
  });
});

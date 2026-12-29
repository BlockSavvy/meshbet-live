import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ReplayGuard } from '../lib/protocol/replayGuard';
import { parseMeshMessage, serializeMeshMessage, protocolFamily } from '../lib/protocol/meshMessage';
import { parsePickMessage } from '../lib/protocol/pickProtocol';

describe('replay protection', () => {
  it('rejects duplicate ids, duplicate nonces, and stale timestamps', () => {
    const guard = new ReplayGuard({ maxAgeMs: 60_000, maxFutureSkewMs: 1_000 });
    const now = 1_000_000;

    assert.equal(guard.accept({ messageId: 'm1', nonce: 'n1', senderKey: 'abc', timestamp: now, now }).ok, true);
    assert.equal(guard.accept({ messageId: 'm1', nonce: 'n2', senderKey: 'abc', timestamp: now, now }).reason, 'duplicate_id');
    assert.equal(guard.accept({ messageId: 'm2', nonce: 'n1', senderKey: 'abc', timestamp: now, now }).reason, 'duplicate_nonce');
    assert.equal(guard.accept({ messageId: 'm3', nonce: 'n3', senderKey: 'abc', timestamp: now - 120_000, now }).reason, 'stale');
    assert.equal(guard.accept({ messageId: 'm4', nonce: 'n4', senderKey: 'abc', timestamp: now + 5_000, now }).reason, 'future');
  });
});

describe('mesh message serialization', () => {
  it('round-trips protocol envelopes and classifies families', () => {
    const envelope = { v: 1, type: 'PICK_CAST', pickId: 'pick_9', payload: { ok: true } };
    const raw = serializeMeshMessage(envelope);
    const parsed = parseMeshMessage(raw);
    assert.equal(parsed?.type, 'PICK_CAST');
    assert.equal(protocolFamily('PICK_CAST'), 'pick');
    assert.equal(protocolFamily('GAME_CHALLENGE'), 'game');
    assert.equal(protocolFamily('CHAT'), 'chat');
    assert.equal(parseMeshMessage('hello mesh'), null);
    assert.equal(parsePickMessage(raw)?.pickId, 'pick_9');
  });
});

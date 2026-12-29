import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EventLog, replayEvents } from '../lib/sync/eventLog';
import { GamesEngine } from '../lib/games/engine';
import { chessGame, legalMoves } from '../lib/games/packs/chess';
import { triviaGame } from '../lib/games/packs/trivia';

describe('sync event log', () => {
  it('merges out-of-order events and ignores duplicates', () => {
    const log = new EventLog('peer-a');
    const first = {
      eventId: 'e2',
      gameId: 'g1',
      type: 'MOVE',
      actorId: 'peer-b',
      clock: { lamport: 2, wallMs: 20, peerId: 'peer-b' },
      payload: { n: 2 },
    };
    const second = {
      eventId: 'e1',
      gameId: 'g1',
      type: 'MOVE',
      actorId: 'peer-a',
      clock: { lamport: 1, wallMs: 10, peerId: 'peer-a' },
      payload: { n: 1 },
    };

    assert.equal(log.merge(first), true);
    assert.equal(log.merge(second), true);
    assert.equal(log.merge(first), false);
    assert.deepEqual(log.list('g1').map((event) => event.eventId), ['e1', 'e2']);
  });

  it('replays events in clock order', () => {
    const state = replayEvents(0, [
      {
        eventId: 'b',
        gameId: 'g',
        type: 'MOVE',
        actorId: 'p',
        clock: { lamport: 2, wallMs: 2, peerId: 'p' },
        payload: 2,
      },
      {
        eventId: 'a',
        gameId: 'g',
        type: 'MOVE',
        actorId: 'p',
        clock: { lamport: 1, wallMs: 1, peerId: 'p' },
        payload: 1,
      },
    ], (sum, event) => sum + Number(event.payload));
    assert.equal(state, 3);
  });
});

describe('games engine', () => {
  it('enforces turn order and accepts a rematch', () => {
    const engine = new GamesEngine('local');
    const session = engine.startSession({
      gameId: 'chess',
      mode: 'pass',
      players: [
        { id: 'white', nickname: 'White' },
        { id: 'black', nickname: 'Black' },
      ],
    });

    const illegal = engine.applyLocalMove(session.id, {
      playerId: 'black',
      type: 'chess.move',
      payload: { from: 8, to: 16 },
    });
    assert.equal(illegal, null);

    const legal = engine.applyLocalMove(session.id, {
      playerId: 'white',
      type: 'chess.move',
      payload: { from: 12, to: 28 },
    });
    assert.ok(legal);

    const rematch = engine.rematch(session.id);
    assert.ok(rematch);
    assert.equal(rematch?.rematchOf, session.id);
  });

  it('accepts a nearby challenge and starts a session', () => {
    const engine = new GamesEngine('local');
    const challenge = engine.createChallenge({
      gameId: 'prop-duel',
      from: { id: 'a', nickname: 'Ann' },
      to: { id: 'b', nickname: 'Bea' },
    });
    const session = engine.acceptChallenge(challenge.id);
    assert.ok(session);
    assert.equal(session?.gameId, 'prop-duel');
    assert.equal(engine.snapshot().challenges[0]?.status, 'accepted');
  });
});

describe('chess and trivia packs', () => {
  it('starts chess with 20 legal opening moves', () => {
    const state = chessGame.createState([
      { id: 'w', nickname: 'W' },
      { id: 'b', nickname: 'B' },
    ]);
    assert.equal(legalMoves(state).length, 20);
  });

  it('scores a correct trivia answer', () => {
    const state = triviaGame.createState([{ id: 'solo', nickname: 'Solo' }]);
    const question = state.questions[0];
    const next = triviaGame.applyMove(state, {
      playerId: 'solo',
      type: 'trivia.answer',
      payload: { choice: question.answer },
    });
    assert.equal(next.scores.solo, 10);
  });
});

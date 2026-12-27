import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatEventStart } from '../lib/eventTime';
import { normalizeSportLabel } from '../lib/sportLabels';

describe('sport label normalization', () => {
  it('maps Odds API keys and truncated titles to short league labels', () => {
    assert.equal(normalizeSportLabel('all'), 'ALL');
    assert.equal(normalizeSportLabel('icehockey_nhl'), 'NHL');
    assert.equal(normalizeSportLabel('basketball_nba'), 'NBA');
    assert.equal(normalizeSportLabel('americanfootball_nfl'), 'NFL');
    assert.equal(normalizeSportLabel('mma_mixed_martial_arts'), 'MMA');
    assert.equal(normalizeSportLabel('baseball_mlb'), 'MLB');
    assert.equal(normalizeSportLabel('soccer_usa_mls'), 'MLS');
    assert.equal(normalizeSportLabel('mma_mixed_martial_arts', 'Mixed Martial Arts'), 'MMA');
    assert.equal(normalizeSportLabel(undefined, 'Mixed Martial Arts'), 'MMA');
  });
});

describe('event start formatting', () => {
  it('renders local today, tomorrow, soon, and live labels', () => {
    const now = new Date('2026-12-27T15:00:00');
    assert.equal(formatEventStart('2026-12-27T16:10:00', now).label.startsWith('Today · '), true);
    assert.equal(formatEventStart('2026-12-28T19:30:00', now).label.startsWith('Tomorrow · '), true);
    assert.equal(formatEventStart('2026-12-27T15:14:00', now).label, 'Starts in 14m');
    const live = formatEventStart('2026-12-27T15:00:00', now);
    assert.equal(live.isLive, true);
    assert.equal(live.label.startsWith('LIVE · Started '), true);
  });
});

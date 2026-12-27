import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  fallbackMonogram,
  leagueTeamCount,
  lookupTeamBadge,
  normalizeTeamName,
} from '../lib/data/teamBadges';

describe('team badge lookup', () => {
  it('covers the major North American pro leagues', () => {
    assert.equal(leagueTeamCount('NFL'), 32);
    assert.equal(leagueTeamCount('NBA'), 30);
    assert.equal(leagueTeamCount('NHL'), 32);
    assert.equal(leagueTeamCount('MLB'), 30);
    assert.ok(leagueTeamCount('MLS') >= 29);
  });

  it('returns recognizable monograms and colors for listed clubs', () => {
    const hawks = lookupTeamBadge('Chicago Blackhawks', 'NHL');
    assert.equal(hawks.monogram, 'CHI');
    assert.equal(hawks.league, 'NHL');
    assert.equal(hawks.primary, '#CF0A2C');

    const flyers = lookupTeamBadge('Philadelphia Flyers', 'NHL');
    assert.equal(flyers.monogram, 'PHI');

    const thunder = lookupTeamBadge('Oklahoma City Thunder', 'NBA');
    assert.equal(thunder.monogram, 'OKC');

    const knights = lookupTeamBadge('Vegas Golden Knights', 'NHL');
    assert.equal(knights.monogram, 'VGK');
  });

  it('falls back to deterministic initials and colors for fighters and custom events', () => {
    assert.equal(fallbackMonogram('Jon Jones'), 'JJ');
    assert.equal(fallbackMonogram('Stipe Miocic'), 'SM');
    const first = lookupTeamBadge('Jon Jones', 'MMA');
    const second = lookupTeamBadge('Jon Jones', 'MMA');
    assert.equal(first.monogram, 'JJ');
    assert.equal(first.primary, second.primary);
    assert.notEqual(lookupTeamBadge('Jon Jones').primary, lookupTeamBadge('Stipe Miocic').primary);
    assert.equal(normalizeTeamName('CF Montréal'), 'cf montreal');
  });
});

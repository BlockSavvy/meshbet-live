import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decimalToAmerican,
  formatAmericanOdds,
  isDecimalOdds,
  toAmericanOdds,
} from '../lib/odds';

describe('American odds formatting', () => {
  it('converts The Odds API decimal prices to American odds', () => {
    assert.equal(decimalToAmerican(2.05), 105);
    assert.equal(decimalToAmerican(1.74), -135);
    assert.equal(decimalToAmerican(1.06), -1667);
    assert.equal(decimalToAmerican(9), 800);
    assert.equal(decimalToAmerican(1.23), -435);
    assert.equal(decimalToAmerican(4.04), 304);
    assert.equal(decimalToAmerican(2), 100);
  });

  it('detects decimal odds without treating American prices as decimal', () => {
    assert.equal(isDecimalOdds(2.05), true);
    assert.equal(isDecimalOdds(1.74), true);
    assert.equal(isDecimalOdds(9), true);
    assert.equal(isDecimalOdds(-135), false);
    assert.equal(isDecimalOdds(105), false);
    assert.equal(isDecimalOdds(-280), false);
    assert.equal(isDecimalOdds(230), false);
  });

  it('formats both decimal and American inputs with the correct sign', () => {
    assert.equal(formatAmericanOdds(2.05), '+105');
    assert.equal(formatAmericanOdds(1.74), '-135');
    assert.equal(formatAmericanOdds(1.06), '-1667');
    assert.equal(formatAmericanOdds(9), '+800');
    assert.equal(formatAmericanOdds(1.23), '-435');
    assert.equal(formatAmericanOdds(4.04), '+304');
    assert.equal(formatAmericanOdds(-280), '-280');
    assert.equal(formatAmericanOdds(230), '+230');
    assert.equal(formatAmericanOdds(100), '+100');
    assert.equal(toAmericanOdds(2.05), 105);
  });
});

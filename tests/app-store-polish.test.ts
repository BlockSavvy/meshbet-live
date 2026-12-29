import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getAvatarColor, getAvatarInitials } from '../lib/avatar';
import {
  PRIVACY_POLICY_URL,
  SAFETY_CONTACT_EMAIL,
  SUPPORT_EMAIL,
  SUPPORT_URL,
} from '../lib/legal';

const root = resolve(__dirname, '..');

function read(relativePath: string): string {
  return readFileSync(resolve(root, relativePath), 'utf8');
}

const FORBIDDEN = [
  /\bbetting\b/i,
  /\bwager/i,
  /\bodds\b/i,
  /\bstake/i,
  /\bpayout/i,
  /\bchips?\b/i,
  /\bcash\b/i,
  /\bwallet\b/i,
];

describe('app store review polish', () => {
  it('keeps iOS keywords within Apple’s 100-character limit and avoids league trademarks', () => {
    const keywords = read('metadata/ios/keywords.txt').trim();
    assert.ok(keywords.length <= 100, `keywords are ${keywords.length} characters`);
    assert.equal(keywords.includes('UFC'), false);
    assert.equal(keywords.includes('NFL'), false);
    assert.equal(keywords.includes('NBA'), false);
    assert.equal(keywords.includes(', '), false);
  });

  it('keeps the iOS subtitle within 30 characters', () => {
    const subtitle = read('metadata/ios/subtitle.txt').trim();
    assert.ok(subtitle.length <= 30, `subtitle is ${subtitle.length} characters`);
  });

  it('uses a working support contact and GitHub Pages URLs', () => {
    assert.equal(SUPPORT_EMAIL, 'aiyash84-n42h8h@mail.grokbot.com');
    assert.equal(SAFETY_CONTACT_EMAIL, SUPPORT_EMAIL);
    assert.equal(PRIVACY_POLICY_URL, 'https://blocksavvy.github.io/meshbet-live/privacy/');
    assert.equal(SUPPORT_URL, 'https://blocksavvy.github.io/meshbet-live/support/');

    const publicFiles = [
      'lib/legal.ts',
      'metadata/privacy_policy.md',
      'docs/index.html',
      'docs/privacy/index.html',
      'docs/support/index.html',
    ];

    for (const file of publicFiles) {
      const contents = read(file);
      assert.equal(contents.includes('@meshbet.live'), false, `${file} still references @meshbet.live`);
      assert.equal(contents.includes('aiyash84-n42h8h@mail.grokbot.com'), true, `${file} is missing the support email`);
    }

    assert.equal(read('app/settings.tsx').includes('SAFETY_CONTACT_EMAIL'), true);
    assert.equal(read('app/event/[id].tsx').includes('SAFETY_CONTACT_EMAIL'), true);
    assert.equal(read('lib/services/moderation.ts').includes('@meshbet.live'), false);
  });

  it('keeps user-facing copy free of beta, unfinished banners, and gambling language', () => {
    const files = [
      'app/event/[id].tsx',
      'app/(tabs)/picks.tsx',
      'app/(tabs)/games.tsx',
      'app/game/[id].tsx',
      'app/(tabs)/profile.tsx',
      'app/(tabs)/events.tsx',
      'app/(tabs)/index.tsx',
      'app/settings.tsx',
      'app/create-pick.tsx',
      'app/onboarding.tsx',
      'components/UpgradeModal.tsx',
      'components/web/WebPricing.tsx',
      'components/MatchupHeader.tsx',
      'metadata/ios/description.txt',
      'metadata/ios/promotional_text.txt',
      'docs/index.html',
    ];

    for (const file of files) {
      const contents = read(file);
      const lowered = contents.toLowerCase();
      assert.equal(lowered.includes('beta'), false, `${file} still mentions beta`);
      assert.equal(lowered.includes('coming later'), false, `${file} still looks unfinished`);
      assert.equal(lowered.includes('coming soon'), false, `${file} still looks unfinished`);
      for (const pattern of FORBIDDEN) {
        assert.equal(pattern.test(contents), false, `${file} still matches ${pattern}`);
      }
      const withoutAppName = contents.replace(/MeshBet/gi, '');
      assert.equal(/\bbet(s|ting)?\b/i.test(withoutAppName), false, `${file} still uses bet wording`);
    }

    assert.equal(read('components/MatchupHeader.tsx').includes('Offline Bluetooth mesh room'), true);
    assert.equal(read('app/(tabs)/events.tsx').includes('normalizeSportLabel'), true);
    assert.equal(read('components/mesh/ScanRadar.tsx').includes('className='), false);
    assert.equal(read('app/(tabs)/_layout.tsx').includes('name="picks"'), true);
    assert.equal(read('app/(tabs)/_layout.tsx').includes('name="game-controller"'), false);
    assert.equal(read('app/(tabs)/index.tsx').indexOf('Live now') < read('app/(tabs)/index.tsx').indexOf('Nearby friends'), true);
    assert.equal(read('app/event/[id].tsx').includes('Prop Duel'), true);
    assert.equal(read('app/event/[id].tsx').includes("Pick'em Blitz"), true);
    assert.equal(read('app/event/[id].tsx').includes('Between plays'), true);
  });

  it('builds deterministic local avatar initials and colors', () => {
    assert.equal(getAvatarInitials('Mesh Fan'), 'MF');
    assert.equal(getAvatarInitials('solo'), 'SO');
    assert.equal(getAvatarInitials('   '), '?');
    assert.equal(getAvatarColor('Mesh Fan'), getAvatarColor('Mesh Fan'));
    assert.notEqual(getAvatarColor('Mesh Fan'), getAvatarColor('Other Fan'));
  });
});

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

describe('app store review polish', () => {
  it('keeps iOS keywords within Apple’s 100-character limit and avoids league trademarks', () => {
    const keywords = read('metadata/ios/keywords.txt').trim();
    assert.ok(keywords.length <= 100, `keywords are ${keywords.length} characters`);
    assert.equal(keywords.includes('UFC'), false);
    assert.equal(keywords.includes('NFL'), false);
    assert.equal(keywords.includes('NBA'), false);
    assert.equal(keywords.includes(', '), false);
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

  it('builds deterministic local avatar initials and colors', () => {
    assert.equal(getAvatarInitials('Mesh Fan'), 'MF');
    assert.equal(getAvatarInitials('solo'), 'SO');
    assert.equal(getAvatarInitials('   '), '?');
    assert.equal(getAvatarColor('Mesh Fan'), getAvatarColor('Mesh Fan'));
    assert.notEqual(getAvatarColor('Mesh Fan'), getAvatarColor('Other Fan'));
  });
});

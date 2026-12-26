import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  sanitizeNativeIdentity,
  sanitizeNativeMessage,
  sanitizeNativePeer,
  sanitizeNativePeers,
  sanitizeNativeState,
} from '../modules/mesh-kit/src';

const root = resolve(__dirname, '..');

function read(relativePath: string): string {
  return readFileSync(resolve(root, relativePath), 'utf8');
}

describe('iOS Bluetooth scan crash guards', () => {
  it('declares Bluetooth usage descriptions required before Core Bluetooth starts', () => {
    const appJson = JSON.parse(read('app.json')) as {
      expo: { ios: { infoPlist: Record<string, string> }; plugins: unknown[] };
    };
    assert.equal(
      typeof appJson.expo.ios.infoPlist.NSBluetoothAlwaysUsageDescription,
      'string'
    );
    assert.ok(appJson.expo.ios.infoPlist.NSBluetoothAlwaysUsageDescription.trim().length > 0);
    assert.equal(
      typeof appJson.expo.ios.infoPlist.NSBluetoothPeripheralUsageDescription,
      'string'
    );
    assert.ok(appJson.expo.ios.infoPlist.NSBluetoothPeripheralUsageDescription.trim().length > 0);
    assert.equal(
      appJson.expo.plugins.some((plugin) => plugin === './modules/mesh-kit/app.plugin.js'),
      true
    );
  });

  it('does not enable Core Bluetooth state restoration without background modes', () => {
    const swift = read('modules/mesh-kit/ios/Core/BluetoothMeshService.swift');
    const appJson = read('app.json');
    assert.equal(swift.includes('CBCentralManagerOptionRestoreIdentifierKey'), false);
    assert.equal(swift.includes('CBPeripheralManagerOptionRestoreIdentifierKey'), false);
    assert.equal(swift.includes('willRestoreState'), false);
    assert.equal(appJson.includes('bluetooth-central'), false);
    assert.equal(appJson.includes('bluetooth-peripheral'), false);
    assert.equal(swift.includes('scanForPeripherals'), true);
    assert.equal(swift.includes('central.state == .poweredOn'), true);
  });

  it('keeps mesh-kit free of MeshBet app imports', () => {
    const files = [
      'modules/mesh-kit/src/index.ts',
      'modules/mesh-kit/src/transport/NativeMeshTransport.ts',
      'modules/mesh-kit/src/native/nativePayload.ts',
      'modules/mesh-kit/ios/MeshKitModule.swift',
      'modules/mesh-kit/ios/Core/BluetoothMeshService.swift',
    ];
    for (const file of files) {
      const contents = read(file);
      assert.equal(contents.includes('meshbet'), false, `${file} leaked a MeshBet import`);
      assert.equal(contents.includes('@/'), false, `${file} leaked a host-app alias`);
    }
  });
});

describe('native mesh payload sanitizers', () => {
  it('drops malformed peers and omits non-finite rssi values', () => {
    assert.equal(sanitizeNativePeer(null), null);
    assert.equal(sanitizeNativePeer({ nickname: 'no-id' }), null);
    assert.deepEqual(sanitizeNativePeer({ peerID: 'abc', nickname: 'Ada', rssi: null }), {
      peerID: 'abc',
      nickname: 'Ada',
    });
    assert.deepEqual(sanitizeNativePeer({ peerID: 'abc', rssi: -62 }), {
      peerID: 'abc',
      nickname: 'abc',
      rssi: -62,
    });
    assert.deepEqual(sanitizeNativePeers([{ peerID: 'a' }, { nickname: 'bad' }, null]), [
      { peerID: 'a', nickname: 'a' },
    ]);
  });

  it('normalizes native identity, messages, and bluetooth error states', () => {
    assert.deepEqual(sanitizeNativeIdentity({ peerID: 'p1' }, 'fallback'), {
      peerID: 'p1',
      nickname: 'fallback',
    });
    assert.equal(sanitizeNativeMessage({ content: 'hi' }), null);
    const message = sanitizeNativeMessage({
      content: 'hello',
      senderPeerID: 'peer-1',
      ttl: 5,
    });
    assert.equal(message?.senderNickname, 'peer-1');
    assert.equal(message?.hops, 2);
    assert.equal(message?.isEncrypted, false);
    assert.equal(sanitizeNativeState({ state: 'scanning' }), 'scanning');
    assert.equal(sanitizeNativeState({ state: 'unauthorized' }), 'error');
    assert.equal(sanitizeNativeState({ state: 'nope' }), null);
  });
});

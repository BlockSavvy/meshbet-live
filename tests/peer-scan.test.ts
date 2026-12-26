import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  sanitizeNativeBluetoothStatus,
  sanitizeNativeStateEvent,
  stateAfterNativeStart,
} from '../modules/mesh-kit/src';
import {
  BLUETOOTH_READY_TIMEOUT_MS,
  PEER_SCAN_WINDOW_MS,
  PeerScanController,
  initialPeerScanSnapshot,
  peerScanStatusCopy,
  reducePeerScan,
  type PeerScanHost,
} from '../lib/services/peerScan';
import type { MeshBluetoothStatus, MeshState } from '../modules/mesh-kit/src';

const root = resolve(__dirname, '..');

function read(relativePath: string): string {
  return readFileSync(resolve(root, relativePath), 'utf8');
}

function createHost(overrides?: Partial<PeerScanHost> & {
  bluetooth?: MeshBluetoothStatus;
  meshState?: MeshState;
  running?: boolean;
}): PeerScanHost & {
  setBluetooth(status: MeshBluetoothStatus): void;
  setMeshState(state: MeshState): void;
} {
  let bluetooth: MeshBluetoothStatus = overrides?.bluetooth ?? 'poweredOn';
  let meshState: MeshState = overrides?.meshState ?? 'scanning';
  let running = overrides?.running ?? true;
  const bluetoothListeners = new Set<(status: MeshBluetoothStatus) => void>();
  const meshListeners = new Set<(state: MeshState) => void>();

  return {
    async startDiscovery() {
      if (overrides?.startDiscovery) {
        await overrides.startDiscovery();
      }
    },
    isRunning: () => overrides?.isRunning?.() ?? running,
    getBluetoothStatus: () => overrides?.getBluetoothStatus?.() ?? bluetooth,
    getMeshState: () => overrides?.getMeshState?.() ?? meshState,
    onBluetoothStatusChange(listener) {
      bluetoothListeners.add(listener);
      return () => bluetoothListeners.delete(listener);
    },
    onMeshStateChange(listener) {
      meshListeners.add(listener);
      return () => meshListeners.delete(listener);
    },
    setBluetooth(status) {
      bluetooth = status;
      bluetoothListeners.forEach((listener) => listener(status));
    },
    setMeshState(state) {
      meshState = state;
      meshListeners.forEach((listener) => listener(state));
    },
  };
}

describe('peer scan lifecycle', () => {
  it('keeps a real discovery window instead of completing when start resolves', () => {
    let snapshot = reducePeerScan(initialPeerScanSnapshot(), { type: 'start' });
    assert.equal(snapshot.scanning, true);
    assert.equal(snapshot.waitingForBluetooth, true);

    snapshot = reducePeerScan(snapshot, { type: 'mesh_state', state: 'scanning' });
    snapshot = reducePeerScan(snapshot, { type: 'bluetooth', status: 'poweredOn' });
    assert.equal(snapshot.scanning, true);
    assert.equal(snapshot.windowStarted, true);
    assert.equal(snapshot.phase, 'scanning');

    snapshot = reducePeerScan(snapshot, { type: 'mesh_state', state: 'connected' });
    assert.equal(snapshot.scanning, true, 'finding a peer must not end the scan window');

    snapshot = reducePeerScan(snapshot, { type: 'window_elapsed' });
    assert.equal(snapshot.scanning, false);
    assert.equal(snapshot.phase, 'complete');
  });

  it('does not declare nobody found while Bluetooth is still powering on', () => {
    let snapshot = reducePeerScan(initialPeerScanSnapshot(), { type: 'start' });
    snapshot = reducePeerScan(snapshot, { type: 'bluetooth', status: 'unknown' });
    snapshot = reducePeerScan(snapshot, { type: 'mesh_state', state: 'starting' });
    snapshot = reducePeerScan(snapshot, { type: 'window_elapsed' });
    assert.equal(snapshot.scanning, true);
    assert.equal(snapshot.waitingForBluetooth, true);
    assert.equal(peerScanStatusCopy(snapshot, 0).title, 'Waiting for Bluetooth…');
  });

  it('shows actionable Bluetooth errors instead of an empty peer result', () => {
    let snapshot = reducePeerScan(initialPeerScanSnapshot(), { type: 'start' });
    snapshot = reducePeerScan(snapshot, { type: 'bluetooth', status: 'poweredOff' });
    assert.equal(snapshot.phase, 'blocked');
    assert.equal(snapshot.scanning, false);
    assert.match(peerScanStatusCopy(snapshot, 0).title, /Bluetooth is off/);

    snapshot = reducePeerScan(initialPeerScanSnapshot(), { type: 'start' });
    snapshot = reducePeerScan(snapshot, { type: 'bluetooth', status: 'unauthorized' });
    assert.match(peerScanStatusCopy(snapshot, 0).subtitle, /Bluetooth access/);
  });

  it('supports stop and does not treat a later timeout as nobody found', () => {
    let snapshot = reducePeerScan(initialPeerScanSnapshot(), { type: 'start' });
    snapshot = reducePeerScan(snapshot, { type: 'bluetooth', status: 'poweredOn' });
    snapshot = reducePeerScan(snapshot, { type: 'stop' });
    snapshot = reducePeerScan(snapshot, { type: 'window_elapsed' });
    assert.equal(snapshot.phase, 'stopped');
    assert.equal(peerScanStatusCopy(snapshot, 0).title, 'Scan stopped');
  });
});

describe('peer scan controller', () => {
  it('keeps scanning after startDiscovery resolves and ends after the window', async () => {
    const host = createHost({ bluetooth: 'poweredOn', meshState: 'scanning' });
    const controller = new PeerScanController(host, 40, 200);
    await controller.start();
    assert.equal(controller.getSnapshot().scanning, true);
    await new Promise((resolve) => setTimeout(resolve, 70));
    assert.equal(controller.getSnapshot().phase, 'complete');
    assert.equal(controller.getSnapshot().scanning, false);
    controller.dispose();
  });

  it('keeps the radar active while Bluetooth permission is pending', async () => {
    const host = createHost({ bluetooth: 'unknown', meshState: 'starting' });
    const controller = new PeerScanController(host, 30, 250);
    await controller.start();
    assert.equal(controller.getSnapshot().scanning, true);
    assert.equal(controller.getSnapshot().waitingForBluetooth, true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(controller.getSnapshot().scanning, true);
    host.setBluetooth('poweredOn');
    host.setMeshState('scanning');
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(controller.getSnapshot().phase, 'complete');
    controller.dispose();
  });

  it('blocks with poweredOff instead of completing an empty scan', async () => {
    const host = createHost({ bluetooth: 'poweredOff', meshState: 'error' });
    const controller = new PeerScanController(host, 40, 200);
    await controller.start();
    assert.equal(controller.getSnapshot().phase, 'blocked');
    assert.equal(controller.getSnapshot().blockReason, 'poweredOff');
    controller.dispose();
  });
});

describe('native start does not equal scan completion', () => {
  it('keeps starting while Core Bluetooth is still unknown', () => {
    assert.equal(stateAfterNativeStart('starting', 'unknown'), 'starting');
    assert.equal(stateAfterNativeStart('starting', 'resetting'), 'starting');
    assert.equal(stateAfterNativeStart('starting', 'poweredOn'), 'scanning');
    assert.equal(stateAfterNativeStart('error', 'poweredOff'), 'error');
    assert.equal(stateAfterNativeStart('scanning', 'poweredOn'), 'scanning');
  });

  it('reads bluetooth status from native state events', () => {
    assert.equal(sanitizeNativeBluetoothStatus({ state: 'error', bluetooth: 'unauthorized' }), 'unauthorized');
    assert.deepEqual(sanitizeNativeStateEvent({ state: 'starting', bluetooth: 'unknown' }), {
      state: 'starting',
      bluetooth: 'unknown',
    });
    assert.equal(sanitizeNativeStateEvent({ state: 'poweredOff' })?.state, 'error');
  });
});

describe('peer search UI wiring', () => {
  it('uses a timed scan window with stop/rescan controls and a looping radar', () => {
    const mesh = read('app/(tabs)/mesh.tsx');
    const scan = read('app/scan.tsx');
    const radar = read('components/mesh/ScanRadar.tsx');
    const bitchat = read('lib/services/bitchat.ts');
    const native = read('modules/mesh-kit/ios/Core/BluetoothMeshService.swift');

    assert.equal(mesh.includes('usePeerScan'), true);
    assert.equal(scan.includes('usePeerScan'), true);
    assert.equal(mesh.includes("status === 'connected'"), false);
    assert.equal(scan.includes("status === 'connected'"), false);
    assert.equal(radar.includes('react-native-reanimated'), true);
    assert.equal(radar.includes('withRepeat'), true);
    assert.equal(radar.includes('className='), false);
    assert.equal(bitchat.includes("this.notifyStatus('connected');\n  }"), false);
    assert.equal(native.includes('emitState("scanning")'), false);
    assert.equal(PEER_SCAN_WINDOW_MS >= 12_000 && PEER_SCAN_WINDOW_MS <= 15_000, true);
    assert.equal(BLUETOOTH_READY_TIMEOUT_MS >= PEER_SCAN_WINDOW_MS, true);
  });

  it('keeps mesh-kit free of MeshBet imports', () => {
    const files = [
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

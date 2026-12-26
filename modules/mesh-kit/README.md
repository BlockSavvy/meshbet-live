# mesh-kit

Reusable Expo module for offline-first Bluetooth mesh apps. `mesh-kit` is app-agnostic: it has no MeshBet imports, screens, or betting rules.

It provides:

- A `MeshTransport` interface with native, web, loopback, and in-memory implementations
- Versioned signed envelopes (`MeshEnvelope` v1) with canonical JSON, pluggable signer/verifier hooks, and nonce + timestamp replay protection
- A typed topic/handler registry
- An iOS Swift core aligned with modern Bitchat: CoreBluetooth central+peripheral, Keychain identity, Noise XX, v2 packets, zlib, TTL flooding, MTU-aware fragmentation
- An Android Kotlin foundation with the same JS contract, Keystore-wrapped identity, packet codec, and Noise XX session architecture

## Copy into a new Expo 54+ app

1. Copy this directory to `modules/mesh-kit` in the target app.
2. Keep `package.json` and `expo-module.config.json` at the module root so Expo Autolinking can discover it from `./modules`.
3. Add the config plugin to `app.json`:

```json
{
  "expo": {
    "plugins": ["./modules/mesh-kit/app.plugin.js"]
  }
}
```

4. Create a development build. Expo Go cannot load this native module.

```bash
npx expo prebuild
npx expo run:ios
# or
npx expo run:android
```

5. Import the TypeScript SDK:

```ts
import {
  MeshSession,
  createDefaultTransport,
  createStaticSigner,
  createStaticVerifier,
} from '../../modules/mesh-kit';
```

## Transport API

```ts
interface MeshTransport {
  start(options: { nickname: string; meshId?: string }): Promise<void>;
  stop(): Promise<void>;
  sendBroadcast(content: string, channel?: string): Promise<void>;
  sendPrivate(content: string, peerID: string): Promise<void>;
  getPeers(): Promise<MeshPeer[]>;
  onPeerConnected(listener): () => void;
  onPeerDisconnected(listener): () => void;
  onMessageReceived(listener): () => void;
  onStateChanged(listener): () => void;
}
```

Every subscription returns an unsubscribe function. Call it on teardown so listeners never accumulate.

Received messages always include:

- `senderPeerID`
- `isEncrypted`
- `receivedAt`
- `hops` / `ttl`
- `protocolVersion`

### Built-in transports

| Transport | Use |
| --- | --- |
| `NativeMeshTransport` | iOS/Android development builds |
| `WebMeshTransport` | Browser preview with labeled demo peers |
| `LoopbackMeshTransport` | Single-device JS preview |
| `InMemoryMeshBus` | Deterministic multi-peer tests, partitions, replay |

`createDefaultTransport(Platform.OS)` picks native when the module is linked, otherwise web/loopback.

## Envelope security model

`MeshEnvelope` v1:

```json
{
  "v": 1,
  "app": "your.app.id",
  "topic": "CHAT",
  "id": "env_…",
  "ts": 1760000000000,
  "nonce": "…",
  "sender": "app-level-identity",
  "payload": {},
  "alg": "eip191",
  "sig": "…"
}
```

Signing covers canonical JSON of `{ v, app, topic, id, ts, nonce, sender, payload }`. Keys are sorted so two devices sign the same bytes.

Hooks:

- `MeshSigner` — wallet / Ed25519 / ethers / Secure Enclave adapters live in the host app
- `MeshVerifier` — reject forged senders
- `ReplayWindow` — default ± clock skew and a 5 minute age window, with seen-id and per-sender nonce caches

`TopicRegistry` dispatches exact topics or prefixes (`BET_`, `CHAT`) without any host-app imports inside `mesh-kit`.

Private transport messages use Noise XX (`Noise_XX_25519_ChaChaPoly_SHA256`) on device. Broadcast envelopes remain signed, not encrypted, matching public mesh chat.

## Native security notes

- iOS identity keys live in the Keychain (`AfterFirstUnlockThisDeviceOnly`), not `UserDefaults`
- Android identity keys are wrapped by an AES-GCM key held in Android Keystore
- Peer IDs are the first 8 bytes of SHA-256 of the Noise static public key
- Packet signatures exclude TTL so relays can decrement hop count
- Default BLE service UUID matches public Bitchat (`F47B5E2D-4A9E-4C5A-9B3F-8E1D2C3A4B5C`). Pass `meshId` to isolate a private mesh

## Permissions

The config plugin writes:

- iOS `NSBluetoothAlwaysUsageDescription` and `NSBluetoothPeripheralUsageDescription`
- Android `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, `BLUETOOTH_ADVERTISE`, plus legacy Bluetooth permissions

Background BLE (`bluetooth-central` / `bluetooth-peripheral`) is intentionally not enabled by default. Add it only with a clear App Store justification. iOS Core Bluetooth managers are created **without** restore identifiers unless those background modes are present. Passing `CBCentralManagerOptionRestoreIdentifierKey` or `CBPeripheralManagerOptionRestoreIdentifierKey` without the matching `UIBackgroundModes` entry causes an immediate `NSInternalInconsistencyException` on physical devices.

## Testing without Bluetooth

```ts
import { InMemoryMeshBus, MeshSession } from './modules/mesh-kit';

const bus = new InMemoryMeshBus();
const alice = new MeshSession({ app: 'demo', transport: bus.createTransport({ peerID: 'a', nickname: 'Alice' }) });
const bob = new MeshSession({ app: 'demo', transport: bus.createTransport({ peerID: 'b', nickname: 'Bob' }) });
```

`InMemoryMeshBus` supports discovery, broadcast, private delivery, partitions (`bus.partition('a','b')`), and `replayLastBroadcast()` for replay tests.

Packet framing and fragmentation can be tested with `encodePacket` / `decodePacket` / `fragmentPayload` / `FragmentAssembler`.

## Platform status

- iOS: native Swift Expo module with BLE mesh, Keychain, Noise XX, v2 framing
- Android: compilable Expo module with the same JS methods/events; BLE foundation + Keystore + Noise XX. Multi-hop relay parity is the next Android step
- Web: mock transport for UI preview

Linux CI can typecheck, unit-test the TypeScript SDK, and export the JS bundle. Swift/Xcode compilation is verified on macOS or EAS iOS builders.

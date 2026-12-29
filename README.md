# MeshBet Live

Offline-first viewing-party app for mesh chat and free fan picks scored with points. Built with Expo, NativeWind, and the reusable `mesh-kit` module.

Picks are free. This version does not offer real-money or simulated wagering, virtual currency, escrow, or live video streaming.

Privacy Policy: https://blocksavvy.github.io/meshbet-live/privacy/  
Support: https://blocksavvy.github.io/meshbet-live/support/  
Contact: aiyash84-n42h8h@mail.grokbot.com

The static site lives in `docs/` for GitHub Pages from `main`.

## Quick Start

### Prerequisites
- Node.js 18+
- Expo development build for native mesh features (`mesh-kit` does not run in Expo Go)

### Installation

```bash
npm install
```

Optional live event listings:

```bash
cp .env.example .env.local
# set EXPO_PUBLIC_ODDS_API_KEY in .env.local
```

If no event API key is set, the app shows labeled sample events.

### Running the App

```bash
npx expo start
npx expo start --ios
npx expo start --android
npx expo start --web
```

## Tech Stack

- Expo SDK 54
- NativeWind
- Expo Router
- Local secp256k1 device key for mesh message authenticity
- `modules/mesh-kit` for Bluetooth mesh transport, signed envelopes, and native BLE

## Tests

```bash
npm test
npx tsc --noEmit
```

## Mesh notes

MeshBet Live uses the in-repo `mesh-kit` Expo module instead of the abandoned `expo-bitchat` 0.1.0 wrapper. Native iOS uses a Swift BLE core with Keychain identity and Noise XX private sessions. Tests run against `InMemoryMeshBus` without Bluetooth hardware.

Broadcast mesh chat is visible to nearby compatible clients. Treat event-room chat as public to people in Bluetooth range. Pick and result-confirm traffic rides signed `mesh-kit` envelopes.

## License

MIT

# MeshBet Live

Offline-first viewing-party app for mesh chat and play-chip predictions. Built with Expo, NativeWind, and `expo-bitchat`.

Play chips have no cash value. This version does not offer real-money wagering, escrow, cash-out, or live video streaming.

## Quick Start

### Prerequisites
- Node.js 18+
- Expo development build for native mesh features (`expo-bitchat` does not run in Expo Go)

### Installation

```bash
npm install
```

Optional live odds:

```bash
cp .env.example .env.local
# set EXPO_PUBLIC_ODDS_API_KEY in .env.local
```

If no Odds API key is set, the app shows labeled sample events.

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
- ethers for local signing
- expo-bitchat 0.1.0 for Bluetooth mesh transport

## Tests

```bash
npm test
npx tsc --noEmit
```

## Mesh notes

MeshBet currently uses `expo-bitchat@0.1.0`. Upstream Bitchat has moved well beyond that snapshot, including later BLE, Nostr, and wipe hardening. This app keeps compatibility with the published 0.1.0 JS API, preserves `senderPeerID`, and separates transport dispatch from MeshBet bet/stream message types.

Broadcast mesh chat is visible to nearby compatible clients. Treat event-room chat as public to people in Bluetooth range.

## License

MIT

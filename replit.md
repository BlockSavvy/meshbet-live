# MeshBet Live - React Native (Expo)

An offline-first viewing-party app for mesh chat and free fan picks scored with points. Built with Expo, NativeWind, and the reusable `mesh-kit` module.

## Overview

This is an Expo React Native application. It features:
- Expo SDK 54 with New Architecture enabled
- NativeWind (Tailwind CSS for React Native) styling
- Expo Router (file-based routing)
- React Native Reanimated for animations
- Cyberpunk/Neon design theme
- Signed free fan picks over mesh chat
- Responsive Web Design with PWA support

## Services

- `lib/services/deviceKey.ts` — local secp256k1 key for mesh message authenticity
- `lib/services/picks.ts` — free pick'em, confirmed results, points, streaks, and leaderboards
- `lib/services/sportsData.ts` — event schedules and scores
- `lib/services/bitchat.ts` — mesh-kit session wrapper
- `modules/mesh-kit` — Bluetooth mesh transport

## Tabs

- Lobby, Live Events, Picks (center), Mesh, Profile

Play picks are free. There is no currency of any kind.

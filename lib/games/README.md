# Mesh games layer

App-agnostic TypeScript games engine for nearby play. It sits outside `modules/mesh-kit` and can be extracted with that module as a reusable template.

## Pieces

- `lib/sync/eventLog.ts` — hybrid-clock event log. Merges are idempotent by `eventId` and reorder-safe by `(lamport, wallMs, peerId)`.
- `lib/games/engine.ts` — challenges, sessions, turn checks, timeouts/forfeit, rematch, and bot turns.
- `lib/games/registry.ts` — installed game pack.
- `lib/games/packs/*` — original games that plug into `GameDefinition`.

## Adding a game

1. Implement `GameDefinition` in `lib/games/packs/`.
2. Register it in `GAME_PACK`.
3. Keep scoring in points only. Do not add currency, balances, or payout math.

## Mesh contract

Host apps should send signed mesh-kit envelopes:

- `GAME_CHALLENGE`
- `GAME_ACCEPT`
- `GAME_DECLINE`
- `GAME_EVENT`
- `GAME_FORFEIT`
- `GAME_REMATCH`

The engine never talks to Bluetooth directly. The host maps peers, signs envelopes, and feeds verified payloads into `GamesEngine`.

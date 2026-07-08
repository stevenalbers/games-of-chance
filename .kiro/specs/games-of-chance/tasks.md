# Implementation Plan: Games of Chance — Live Multiplayer Web Suite (MVP: Coin Toss)

## Overview

Implement the monorepo scaffold, shared types, PartyKit server (room engine + CoinTossPlugin), and React client (lobby, pick widget, result display, leaderboard) in TypeScript. The MVP delivers a fully functional coin-toss game loop: create room → join → host starts round → players pick → result broadcasts → scores update → repeat.

---

## Tasks

- [x] 1. Scaffold pnpm monorepo and configure workspaces
  - Create `package.json` at repo root with `pnpm` workspaces pointing to `packages/*`
  - Create `packages/shared/`, `packages/client/`, `packages/server/` directories with their own `package.json` files
  - Configure cross-package dependencies: `client` and `server` both depend on `shared`
  - Add `partykit.json` at repo root with server entry point and Pages domain CORS origin
  - Add root-level `tsconfig.json` and per-package `tsconfig.json` files with project references
  - _Requirements: 1.1, 1.5, 15.2, 15.3_

- [x] 2. Implement shared types package
  - [x] 2.1 Create core shared TypeScript types
    - Write `packages/shared/src/types.ts` exporting `GameType`, `RoomConfig`, `Player`, `RoundPhase`, `RoundState`, `GameLeaderboardEntry`, `SessionLeaderboardEntry`, `RoomState`, `ClientMessage`, `ServerMessage`
    - Write `packages/shared/src/games/coin-toss/types.ts` exporting `CoinSide`, `CoinTossPick`, `CoinTossResult`
    - Write `packages/shared/src/index.ts` re-exporting all public types
    - Verify `RoomState` includes both `gameLeaderboard` and `sessionLeaderboard` fields
    - Verify `RoomConfig` includes `placementPoints: number[]` defaulting to `[10, 5, 3, 1, 1, 1, 1, 0, 0, 0]`
    - _Requirements: 1.2, 1.3, 1.4, 16.1, 16.2, 16.3_

  - [x] 2.2 Create `GamePlugin` interface in shared package
    - Write `packages/shared/src/GamePlugin.ts` with the `GamePlugin<TPick, TResult>` interface including `validatePick`, `resolveRound`, `scoreRound`, `computeGameLeaderboard`, and `pickWindowMs`
    - Export from `packages/shared/src/index.ts`
    - _Requirements: 1.2, 16.4_

- [x] 3. Implement server package — GameRegistry and CoinTossPlugin
  - [x] 3.1 Implement `GameRegistry`
    - Write `packages/server/src/games/GameRegistry.ts` with `register`, `lookup`, and `list` methods
    - Export a singleton `registry` instance
    - Throw `Error("Unknown gameType: …")` from `lookup` when plugin is not registered
    - _Requirements: 2.5_

  - [ ]* 3.2 Write unit tests for `GameRegistry`
    - Test `register` + `lookup` round-trip
    - Test `lookup` throws for unknown game type
    - Test `list` returns registered keys
    - _Requirements: 2.5_

  - [x] 3.3 Implement `CoinTossPlugin`
    - Write `packages/server/src/games/coin-toss/CoinTossPlugin.ts`
    - `validatePick`: accept only `{ side: "HEADS" | "TAILS" }`, reject everything else
    - `resolveRound`: use `Math.random()` server-side; result independent of picks; include `flippedAt: Date.now()`
    - `scoreRound`: award 1 to connected players whose pick matches outcome, 0 to all others
    - `computeGameLeaderboard`: rank connected players by correct-pick count descending, 1-indexed, tied players get equal rank
    - Set `pickWindowMs = 10_000`
    - Register plugin with `registry` in the module initializer
    - _Requirements: 2.5, 9.2, 9.3, 9.5, 16.6_

  - [ ]* 3.4 Write property test for `CoinTossPlugin.resolveRound` (Property CT-1)
    - **Property CT-1: Fair Coin** — for any picks dictionary, `resolveRound` returns `"HEADS"` or `"TAILS"` and outcome is a valid `CoinSide`
    - **Validates: Requirements 9.3**

  - [ ]* 3.5 Write property test for `CoinTossPlugin.scoreRound` (Property CT-2)
    - **Property CT-2: Scoring 0 or 1 Per Player** — for any `(picks, result, players)` triple, every score delta is exactly 0 or 1; correct pickers always score 1, incorrect or absent pickers always score 0
    - **Validates: Requirements 9.5**

  - [ ]* 3.6 Write property test for `CoinTossPlugin.validatePick` (Property CT-3)
    - **Property CT-3: Validation Exclusivity** — for any arbitrary value, `validatePick` returns `true` if and only if the value is `{ side: "HEADS" }` or `{ side: "TAILS" }`
    - **Validates: Requirements 8.6**

- [ ] 4. Implement server package — `GameRoom` PartyServer (core room engine)
  - [x] 4.1 Implement room state initialization and `onStart`
    - Write `packages/server/src/room.ts` implementing `PartyServer`
    - Initialize `LiveRoomState` with default `RoomConfig` (gameType `"coin-toss"`, `maxPlayers: 10`, `placementPoints` default)
    - Initialize `sessionLeaderboard` as empty array; `gameLeaderboard` as empty array
    - Load any persisted config from `this.party.storage` on `onStart` (stub — log and continue if empty)
    - Register `CoinTossPlugin` via `registry` on startup
    - _Requirements: 2.5, 5.1, 16.5_

  - [ ] 4.2 Implement `onConnect`, `onClose`, and `broadcastState`
    - `onConnect`: send full `STATE_SYNC` to the newly connected client immediately
    - `onClose`: mark player `connected: false`; if disconnected player was host, start 60-second promotion timer; check if disconnection unblocks round resolution (all remaining connected players have picked)
    - `broadcastState`: serialize `RoomState` and call `this.party.broadcast`
    - _Requirements: 3.4, 3.5, 4.3, 8.7, 13.3, 15.3_

  - [ ]* 4.3 Write property test for broadcast atomicity (Property 7)
    - **Property 7: Broadcast Atomicity** — for any state mutation, all connected clients in the in-memory test harness receive an identical `STATE_SYNC` payload for that state version
    - **Validates: Requirements 4.2, 4.3, 6.2, 10.1, 10.2**

  - [ ] 4.4 Implement `JOIN` message handler
    - Parse `JOIN` payload; enforce `maxPlayers` limit (return `ERROR { ROOM_FULL }` if exceeded)
    - If no host exists and role is `"host"`, assign host role; otherwise demote to `"player"`
    - Add player to `state.players`; broadcast state
    - _Requirements: 2.5, 3.1, 3.2, 3.3, 4.1, 4.2, 5.2_

  - [ ]* 4.5 Write property test for host uniqueness (Property 3)
    - **Property 3: Host Uniqueness** — for any sequence of JOIN messages (with varied roles) and disconnections, exactly one connected player holds `"host"` at any time when the room is non-empty
    - **Validates: Requirements 3.1, 3.2, 3.3**

  - [ ] 4.6 Implement `START_ROUND` message handler and `beginRound`
    - Guard: reject with `ERROR { NOT_HOST }` if sender is not host
    - Guard: reject with `ERROR { WRONG_PHASE }` if phase is not `LOBBY` or `RESULT`
    - `beginRound`: set phase to `PICKING`, increment `roundNumber`, reset picks, set `pickDeadlineMs = now() + plugin.pickWindowMs`, broadcast state, schedule `resolveRound` after `pickWindowMs`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 12.2, 12.3_

  - [ ]* 4.7 Write property test for authorization guards (Property 8)
    - **Property 8: Authorization Guards** — for any non-host sender, `START_ROUND` returns `ERROR { NOT_HOST }` and room state is unchanged
    - **Validates: Requirements 6.3**

  - [ ] 4.8 Implement `SUBMIT_PICK` message handler
    - Guard: reject with `ERROR { WRONG_PHASE }` if phase is not `PICKING`
    - Guard: reject with `ERROR { DEADLINE_PASSED }` if `currentTime() > pickDeadlineMs`
    - Guard: reject with `ERROR { INVALID_PICK }` if `plugin.validatePick` returns false
    - Guard: silently ignore if player already has an acknowledged pick (pick immutability)
    - Record pick, send `PICK_ACK` to sender
    - If all connected players have submitted, call `scheduleResolve(0)` immediately
    - _Requirements: 7.2, 7.3, 8.3, 8.5, 8.6, 8.7_

  - [ ]* 4.9 Write property test for pick window enforcement (Property 9)
    - **Property 9: Pick Window Enforcement** — for any `SUBMIT_PICK` received when `currentTime > pickDeadlineMs`, server returns `ERROR { DEADLINE_PASSED }` and no pick is recorded
    - **Validates: Requirements 7.3**

  - [ ]* 4.10 Write property test for phase guard on SUBMIT_PICK (Property 13)
    - **Property 13: Phase Guard — SUBMIT_PICK Outside PICKING** — for any `SUBMIT_PICK` when `phase ≠ "PICKING"`, server returns `ERROR { WRONG_PHASE }` and no pick is recorded
    - **Validates: Requirements 7.3, 8.3**

  - [ ]* 4.11 Write property test for pick immutability (Property 2 / CT-4)
    - **Property 2: Pick Immutability** — for any player who has received a `PICK_ACK`, subsequent `SUBMIT_PICK` messages leave the stored pick unchanged
    - **Validates: Requirements 8.5**

  - [ ] 4.12 Implement `resolveRound` and score accumulation
    - Idempotency guard: if phase is not `PICKING`, return immediately without changes
    - Transition to `RESOLVING`, broadcast state
    - Call `plugin.resolveRound(picks)` to get result
    - Call `plugin.scoreRound(picks, result, players)` to get per-player deltas
    - Accumulate deltas into `state.gameScores`
    - Transition to `RESULT`, set `resolvedAt`, broadcast state
    - Call `plugin.computeGameLeaderboard(players, gameScores)` and store result
    - _Requirements: 9.1, 9.2, 9.4, 9.5, 10.1, 10.2, 11.1, 11.2, 11.3, 11.4_

  - [ ]* 4.13 Write property test for phase ordering (Property 6)
    - **Property 6: Phase Ordering** — for any valid room execution, phase transitions follow only `LOBBY → PICKING → RESOLVING → RESULT → PICKING | LOBBY`; no invalid transition occurs
    - **Validates: Requirements 5.4, 6.1, 9.1, 12.3**

  - [ ]* 4.14 Write property test for `resolveRound` idempotency guard (Property 14)
    - **Property 14: resolveRound Idempotency Guard** — for any call to `resolveRound` when `phase ≠ "PICKING"`, room state remains unchanged
    - **Validates: Requirements 9.6**

  - [ ]* 4.15 Write property test for game score monotonicity (Property 4)
    - **Property 4: Game Score Monotonicity** — for any sequence of rounds, no player's `gameScores[playerId]` ever decreases within a single game
    - **Validates: Requirements 11.1**

  - [ ]* 4.16 Write property test for leaderboard rank-1 consistency (Property 5)
    - **Property 5: Game Leaderboard Rank-1 Consistency** — for any `GameLeaderboardEntry[]`, the player assigned rank 1 holds the maximum (or tied-maximum) game score
    - **Validates: Requirements 11.2**

  - [ ]* 4.17 Write property test for leaderboard tie rank equality (Property 12)
    - **Property 12: Leaderboard Tie Rank Equality** — for any two players with identical scores, they are assigned equal rank values
    - **Validates: Requirements 11.3**

  - [ ]* 4.18 Write property test for connected-players-only leaderboard (Property 11)
    - **Property 11: Game Leaderboard Connected-Players Only** — for any roster with mixed connected/disconnected players, the game leaderboard contains entries only for `connected: true` players
    - **Validates: Requirements 11.4**

  - [ ]* 4.19 Write property test for disconnection safety during PICKING (Property 10)
    - **Property 10: Disconnection Safety** — in `PICKING` phase, when all remaining connected players have submitted picks, a player disconnecting SHALL NOT block round resolution
    - **Validates: Requirements 8.7**

- [ ] 5. Checkpoint — server unit tests pass
  - Ensure all server-side unit and property tests pass, ask the user if questions arise.

- [ ] 6. Implement client package — project setup and Zustand store
  - [x] 6.1 Scaffold Vite + React 18 + TypeScript + Tailwind CSS client
    - Initialize `packages/client` with Vite using `react-ts` template
    - Install and configure Tailwind CSS, `partysocket`, `zustand`, `framer-motion`
    - Add `PARTYKIT_HOST` environment variable support via `import.meta.env.VITE_PARTYKIT_HOST`
    - Configure `vite.config.ts` to produce a static asset bundle suitable for Cloudflare Pages
    - _Requirements: 1.1, 14.1, 15.1, 15.4_

  - [x] 6.2 Implement Zustand store (`useGameStore`)
    - Write `packages/client/src/store/useGameStore.ts`
    - State fields: `roomId`, `playerId`, `playerName`, `role`, `connectionStatus`, `roomState`
    - Actions: `connect`, `submitPick`, `startRound`, `setAutoMode` (stub)
    - `connectionStatus` transitions: `"connecting"` → `"connected"` / `"disconnected"` / `"error"`
    - _Requirements: 13.6_

  - [ ] 6.3 Implement `usePartySocket` hook
    - Write `packages/client/src/hooks/usePartySocket.ts`
    - Instantiate `PartySocket` with `host` and `room` params
    - Wire `message` events to Zustand store dispatch (handle `STATE_SYNC`, `PICK_ACK`, `ERROR`)
    - Sync `connectionStatus` from socket open/close/error events
    - Expose `send` for outgoing `ClientMessage` payloads
    - _Requirements: 13.1, 13.2, 13.3, 13.6_

  - [ ]* 6.4 Write property test for reconnection backoff sequence (Property 16)
    - **Property 16: Reconnection Backoff Sequence** — for any sequence of reconnection attempts, the delay sequence starts at 500 ms, doubles each attempt, and is capped at 30 000 ms
    - **Validates: Requirements 13.2**

- [ ] 7. Implement client package — routing and entry views
  - [ ] 7.1 Implement app router and entry point
    - Write `packages/client/src/App.tsx` with client-side routing (React Router or equivalent)
    - Routes: `/create` (room creation), `/:roomId` (join/game view)
    - _Requirements: 2.1, 2.3_

  - [ ] 7.2 Implement room creation page (`/create`)
    - Generate UUID v4 `roomId` client-side on mount
    - Render shareable URL containing `roomId` and a "Copy Link" button
    - Render host name input (non-empty required) and "Create Room" button
    - On submit: call `store.connect(roomId, name, "host")`
    - Hardcode `gameType = "coin-toss"` — no selection UI for MVP
    - _Requirements: 2.1, 2.2, 2.4, 4.1_

  - [ ] 7.3 Implement join page (`/:roomId`)
    - Pre-populate `roomId` from URL param
    - Render player name input (non-empty required) and "Join Room" button
    - On submit: call `store.connect(roomId, name, "player")`
    - _Requirements: 2.3, 4.1_

- [ ] 8. Implement client package — LobbyView
  - [ ] 8.1 Implement `LobbyView` component
    - Write `packages/client/src/views/LobbyView.tsx`
    - Display connected player list (names, `connected` badge)
    - Display shareable room URL with copy button
    - Render "Start Round" button only when `role === "host"` and `phase === "LOBBY"` or `"RESULT"`
    - On "Start Round" click: call `store.startRound()` which sends `START_ROUND`
    - _Requirements: 5.2, 5.3, 6.1, 12.1_

  - [ ] 8.2 Implement `ConnectionStatus` component
    - Write `packages/client/src/components/ConnectionStatus.tsx`
    - Display `"connecting" | "connected" | "disconnected" | "error"` derived from `useGameStore`
    - _Requirements: 13.6_

- [ ] 9. Implement client package — coin toss game UI
  - [ ] 9.1 Implement `PickWidget` component
    - Write `packages/client/src/games/coin-toss/PickWidget.tsx`
    - Render Heads and Tails buttons (minimum 64 px tap height, full-width on mobile)
    - Enable buttons only during `PICKING` phase before pick is submitted
    - Disable buttons immediately after `SUBMIT_PICK` is sent (optimistic lock)
    - Show `PickLockIndicator` once pick is acknowledged (`PICK_ACK` received)
    - Show countdown timer derived from `pickDeadlineMs - Date.now()`, updated every 100ms
    - On button click: call `store.submitPick({ side: "HEADS" | "TAILS" })`
    - _Requirements: 7.1, 7.4, 8.1, 8.2, 8.4, 14.2_

  - [ ] 9.2 Implement `ResultDisplay` component
    - Write `packages/client/src/games/coin-toss/ResultDisplay.tsx`
    - Display outcome (`"HEADS"` / `"TAILS"`) prominently
    - List players who guessed correctly and each player's score delta (`+1` / `+0`)
    - Stack vertically on mobile viewports (outcome → winner list → score deltas)
    - _Requirements: 10.3, 10.4, 14.4_

  - [ ] 9.3 Implement `CoinFlipAnimation` component (placeholder)
    - Write `packages/client/src/games/coin-toss/CoinFlipAnimation.tsx`
    - For MVP: render a simple visual placeholder (static coin face or CSS transition) that shows `"HEADS"` or `"TAILS"` side based on `result.outcome`
    - Accept `onAnimationComplete` callback; fire it after a brief timeout to transition to `ResultDisplay`
    - Animation synchronization via `flippedAt` is stubbed (post-MVP polish per Requirement A)
    - _Requirements: 10.3_

  - [ ] 9.4 Implement `CoinTossContainer` and `GameView`
    - Write `packages/client/src/games/coin-toss/CoinTossContainer.tsx`
    - Render `PickWidget` during `PICKING` phase
    - Render `CoinFlipAnimation` during `RESOLVING` and `RESULT` phases, then `ResultDisplay` after animation completes
    - Write `packages/client/src/views/GameView.tsx` as the shared shell that renders `CoinTossContainer`, `LobbyView` (player list + host controls), and `Leaderboard`
    - _Requirements: 5.2, 5.3, 10.3, 10.4_

- [ ] 10. Implement client package — leaderboard
  - [ ] 10.1 Implement `Leaderboard` component
    - Write `packages/client/src/components/Leaderboard.tsx`
    - Render `gameLeaderboard` entries: rank, player name, game score
    - Re-render on every `STATE_SYNC` update
    - No horizontal scrolling on 375 px+ viewports
    - _Requirements: 11.5, 11.6, 14.3_

  - [ ]* 10.2 Write property test for leaderboard entry completeness (Property 18)
    - **Property 18: Leaderboard Entry Completeness** — for any leaderboard entry, the rendered output contains the player's name, cumulative score, and rank
    - **Validates: Requirements 11.6**

- [ ] 11. Checkpoint — full client + server integration
  - Ensure all tests pass and the full room lifecycle works end-to-end (create room → join → round → results → next round). Ask the user if questions arise.

- [ ] 12. Implement deployment configuration
  - [ ] 12.1 Configure `partykit.json` and Cloudflare Pages build settings
    - Set `main` in `partykit.json` to the compiled server entry point
    - Set `serve` to `packages/client/dist` for Cloudflare Pages co-hosting
    - Configure `compatibilityDate` and allowed origins for CORS
    - Add `VITE_PARTYKIT_HOST` to the client build environment
    - _Requirements: 15.2, 15.3, 15.4, 15.5_

  - [ ] 12.2 Verify end-to-end build pipeline
    - Run `pnpm -r build` and confirm all packages compile without type errors
    - Confirm `packages/client/dist` contains a valid static bundle
    - Confirm `packages/server` entry point is resolvable by `partykit.json`
    - _Requirements: 1.6, 15.1, 15.2_

- [ ] 13. Final checkpoint — all tests pass
  - Ensure all unit, property, and integration tests pass. Ask the user if questions arise.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP iteration
- Each task references specific requirements for traceability
- Property tests use `fast-check` as the PBT library; unit tests use `vitest`
- Coin flip animation (Requirement A) and auto-mode (Requirement B) are explicitly deferred to post-MVP
- Session leaderboard population (Requirement H) is deferred; the data structure is stubbed in tasks 2.1 and 4.1
- `PartySocket` handles reconnection backoff natively — client code configures initial delay, max delay; Property 16 validates the sequence

---

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["2.1", "2.2"] },
    { "id": 1, "tasks": ["3.1", "3.3", "6.1"] },
    { "id": 2, "tasks": ["3.2", "3.4", "3.5", "3.6", "4.1", "6.2"] },
    { "id": 3, "tasks": ["4.2", "4.4", "4.6", "4.8", "4.12", "6.3"] },
    { "id": 4, "tasks": ["4.3", "4.5", "4.7", "4.9", "4.10", "4.11", "4.13", "4.14", "4.15", "4.16", "4.17", "4.18", "4.19", "6.4", "7.1"] },
    { "id": 5, "tasks": ["7.2", "7.3", "8.2"] },
    { "id": 6, "tasks": ["8.1", "9.1", "9.2", "9.3"] },
    { "id": 7, "tasks": ["9.4", "10.1"] },
    { "id": 8, "tasks": ["10.2", "12.1"] },
    { "id": 9, "tasks": ["12.2"] }
  ]
}
```

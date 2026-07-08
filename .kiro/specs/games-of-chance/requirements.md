# Requirements Document

## Introduction

Games of Chance is a live multiplayer, browser-based game suite built for mobile-first responsive play. Players join a shared room via a URL, submit picks before a deadline, and receive simultaneous real-time results. For MVP, the only game is **coin toss** (Heads or Tails). The architecture is built on a monorepo (pnpm workspaces) with a React/Vite frontend hosted on Cloudflare Pages and a PartyKit PartyServer backend hosted via `@cloudflare/partykit`.

The core loop under validation: **join room → host starts round → players pick → result broadcasts → scores update → repeat**.

---

## Glossary

- **System**: The Games of Chance application as a whole (frontend + backend).
- **PartyServer**: The `@cloudflare/partykit` Durable Object server that holds live room state and manages WebSocket connections.
- **Client**: The React frontend application running in a player's browser.
- **Room**: A game session identified by a unique Room ID, managed by a single PartyServer instance.
- **Room_ID**: A high-entropy unique identifier (UUID v4 or equivalent) that identifies a room.
- **Host**: The player who created the room and holds the "host" role; controls round start.
- **Player**: A connected participant in a room who submits picks and accumulates score.
- **Emcee**: Synonym for Host.
- **GamePlugin**: A server-side module that implements `validatePick`, `resolveRound`, `scoreRound`, and `computeGameLeaderboard` for a specific game type.
- **CoinTossPlugin**: The `GamePlugin` implementation for the coin toss game.
- **Pick**: A player's selection for the current round (for coin toss: `"HEADS"` or `"TAILS"`).
- **Pick_Window**: The time interval during which players may submit picks, bounded by a deadline.
- **Round**: One complete cycle of PICKING → RESOLVING → RESULT.
- **Phase**: The current state of a room's round state machine; one of `LOBBY`, `PICKING`, `RESOLVING`, `RESULT`.
- **Game**: A single instance of a game type played from start to finish within a room. A room session may contain multiple games.
- **Game_Leaderboard**: The ranked list of players within a single game, sorted by game-specific score. Owned and computed by the GamePlugin. Resets when a new game starts.
- **Session_Leaderboard**: The ranked list of players across all games played in a room session, sorted by cumulative placement points. Owned by the room engine. Persists in the lobby between games.
- **Placement_Points**: Points awarded to players based on their final rank in a completed game (e.g. 1st→10, 2nd→5). Applied by the room engine using the room's placement points table; game-type agnostic.
- **Score**: Within a game: a player's game-specific tally (e.g. correct picks). Within a session: a player's cumulative placement points across completed games.
- **STATE_SYNC**: The server message type that carries the full `RoomState` payload to all connected clients.
- **PICK_ACK**: The server message confirming a player's pick was accepted.
- **PartySocket**: The `partysocket` WebSocket client that provides automatic reconnection.
- **GameRegistry**: The server-side registry that maps game type strings to `GamePlugin` instances.
- **Zustand_Store**: The client-side state store (`useGameStore`) that holds local session state.
- **CoinSide**: An enumerated value; either `"HEADS"` or `"TAILS"`.

---

## Requirements

### Requirement 1: Monorepo Project Scaffolding

**User Story:** As a developer, I want a pnpm workspace monorepo with `shared`, `client`, and `server` packages, so that I can develop, type-check, and deploy each layer independently while sharing types.

#### Acceptance Criteria

1. THE System SHALL be structured as a pnpm workspace monorepo containing at least three packages: `shared`, `client`, and `server`.
2. THE `shared` package SHALL export all shared TypeScript types (`RoomState`, `RoomConfig`, `Player`, `RoundState`, `GameLeaderboardEntry`, `SessionLeaderboardEntry`, `ClientMessage`, `ServerMessage`, `GamePlugin`).
3. THE `client` package SHALL depend on `shared` for all shared types and SHALL NOT redefine types already declared in `shared`.
4. THE `server` package SHALL depend on `shared` for all shared types and SHALL NOT redefine types already declared in `shared`.
5. THE System SHALL include a `partykit.json` deployment configuration file at the repository root.
6. WHEN a developer runs the workspace build command, THE System SHALL compile all packages without type errors.

---

### Requirement 2: Room Creation and Shareable URL

**User Story:** As a host, I want to create a room and share a URL with players, so that anyone with the link can join without an account.

#### Acceptance Criteria

1. WHEN a host navigates to the create-room entry point, THE Client SHALL generate a unique Room_ID and display a shareable URL containing that Room_ID.
2. THE Room_ID SHALL have sufficient entropy to be unguessable (UUID v4 format or equivalent minimum 128-bit entropy).
3. WHEN a player navigates to a shareable room URL, THE Client SHALL automatically populate the join flow with the Room_ID from the URL.
4. THE System SHALL hardcode the game type as `"coin-toss"` for all rooms in MVP (no game selection UI required).
5. WHEN the host creates a room, THE PartyServer SHALL register the `CoinTossPlugin` for that Room_ID via the `GameRegistry`.

---

### Requirement 3: Host and Player Role Assignment

**User Story:** As the first person to set up a room, I want to be assigned the host role, so that I control when rounds start.

#### Acceptance Criteria

1. WHEN a client joins a room with `role: "host"`, THE PartyServer SHALL assign the host role to that connection if no host is currently present in the room.
2. WHEN a client joins a room with `role: "host"` and a host already exists, THE PartyServer SHALL demote the joining client to `role: "player"`.
3. THE PartyServer SHALL ensure exactly one connected player holds the `"host"` role at any time in a room.
4. WHEN the host disconnects, THE PartyServer SHALL promote the first remaining connected player to the host role within 60 seconds if the original host has not reconnected.
5. WHEN the host disconnects, THE PartyServer SHALL suspend the pick deadline timer until a host is present again.
6. THE Client SHALL display host-only controls (start round button) exclusively to the player whose role is `"host"`.

---

### Requirement 4: Player Name Entry and Presence

**User Story:** As a player, I want to enter my name when joining, so that others can identify me on the leaderboard and player list.

#### Acceptance Criteria

1. WHEN a player joins a room, THE Client SHALL require the player to enter a non-empty display name before connecting.
2. WHEN a player successfully joins, THE PartyServer SHALL add the player to the room's player roster with the provided name and broadcast a STATE_SYNC to all connected clients.
3. WHEN a player disconnects, THE PartyServer SHALL mark that player as `connected: false` and broadcast a STATE_SYNC to all remaining connected clients.
4. WHILE a player is connected, THE Client SHALL display that player's name in the player list visible to all participants.
5. THE PartyServer SHALL accept player names as ephemeral display strings with no account or authentication requirement.

---

### Requirement 5: Lobby Phase and Pre-Round State

**User Story:** As a host, I want to see all joined players in a lobby before starting, so that I can confirm everyone is present.

#### Acceptance Criteria

1. WHEN a room is first created, THE PartyServer SHALL initialize the room in the `LOBBY` phase.
2. WHILE the room is in the `LOBBY` phase, THE Client SHALL display the current player list and a shareable room URL to all connected clients.
3. WHILE the room is in the `LOBBY` phase, THE Client SHALL display a "Start Round" button exclusively to the Host.
4. THE PartyServer SHALL accept `START_ROUND` messages only when the room phase is `LOBBY` or `RESULT`.

---

### Requirement 6: Host Manually Starts a Round

**User Story:** As a host, I want to manually start each round, so that I control pacing and everyone is ready before picks begin.

#### Acceptance Criteria

1. WHEN the Host sends a `START_ROUND` message and the room phase is `LOBBY` or `RESULT`, THE PartyServer SHALL transition the room phase to `PICKING`, increment the round number, reset picks to empty, and set `pickDeadlineMs` to the current time plus `CoinTossPlugin.pickWindowMs` (10 000 ms).
2. WHEN the room transitions to `PICKING`, THE PartyServer SHALL broadcast a STATE_SYNC to all connected clients simultaneously.
3. WHEN a non-host player sends a `START_ROUND` message, THE PartyServer SHALL respond with `ERROR { code: "NOT_HOST" }` to the sender only and SHALL NOT change room state.
4. WHEN the Host sends a `START_ROUND` message while the room phase is `PICKING` or `RESOLVING`, THE PartyServer SHALL respond with `ERROR { code: "WRONG_PHASE" }` to the sender only and SHALL NOT change room state.

---

### Requirement 7: Pick Window with Deadline Countdown

**User Story:** As a player, I want to see a countdown timer during the pick window, so that I know how much time I have to submit my pick.

#### Acceptance Criteria

1. WHILE the room phase is `PICKING`, THE Client SHALL display a countdown derived from `pickDeadlineMs` minus the current client time.
2. WHEN `pickDeadlineMs` is reached on the server, THE PartyServer SHALL close the pick window and proceed to round resolution regardless of how many picks have been submitted.
3. WHEN a `SUBMIT_PICK` message is received after `pickDeadlineMs`, THE PartyServer SHALL respond with `ERROR { code: "DEADLINE_PASSED" }` to the sender only and SHALL NOT record the pick.
4. WHILE the room phase is `PICKING`, THE Client SHALL enable the pick controls and SHALL disable them immediately after the player submits a pick.

---

### Requirement 8: Player Submits a Coin Toss Pick

**User Story:** As a player, I want to pick Heads or Tails during the pick window, so that I can participate in the round.

#### Acceptance Criteria

1. WHILE the room phase is `PICKING`, THE Client SHALL present a Heads button and a Tails button as the pick interface.
2. WHEN a player selects Heads or Tails, THE Client SHALL send `SUBMIT_PICK { pick: { side: "HEADS" | "TAILS" } }` to the PartyServer.
3. WHEN a valid pick is received by the PartyServer during the `PICKING` phase within the deadline, THE PartyServer SHALL record the pick for that player and respond with a `PICK_ACK` message to the sender.
4. WHEN the PartyServer sends a `PICK_ACK`, THE Client SHALL lock the pick buttons for that player for the remainder of the round.
5. WHEN the PartyServer receives a second `SUBMIT_PICK` from a player who already has an acknowledged pick in the current round, THE PartyServer SHALL silently ignore the message (first pick is immutable once ACK'd).
6. WHEN the PartyServer receives a `SUBMIT_PICK` with a pick value other than `"HEADS"` or `"TAILS"`, THE PartyServer SHALL respond with `ERROR { code: "INVALID_PICK" }` to the sender only.
7. WHEN all connected players have submitted picks before the deadline, THE PartyServer SHALL immediately proceed to round resolution without waiting for the deadline.

---

### Requirement 9: Server Resolves Round via CoinTossPlugin

**User Story:** As a player, I want the coin flip outcome to be determined fairly server-side, so that no client can influence or predict the result.

#### Acceptance Criteria

1. WHEN the pick window closes (deadline fires or all picks received), THE PartyServer SHALL transition the room phase to `RESOLVING` and broadcast a STATE_SYNC to all connected clients.
2. WHEN the room phase is `RESOLVING`, THE PartyServer SHALL call `CoinTossPlugin.resolveRound(picks)` to determine the outcome.
3. THE CoinTossPlugin SHALL determine the `CoinTossResult` outcome (`"HEADS"` or `"TAILS"`) using server-side randomness independent of the submitted picks.
4. WHEN `CoinTossPlugin.resolveRound` returns a result, THE PartyServer SHALL call `CoinTossPlugin.scoreRound(picks, result, players)` to compute per-player score deltas.
5. THE CoinTossPlugin SHALL award exactly 1 point to each connected player whose pick matches the outcome and 0 points to all others (including players who did not submit a pick).
6. IF the room phase is not `PICKING` when `resolveRound` is triggered, THEN THE PartyServer SHALL abort resolution without modifying room state (idempotency guard).

---

### Requirement 10: Result Broadcast to All Clients Simultaneously

**User Story:** As a player, I want everyone to see the result at the same moment, so that the reveal feels shared and fair.

#### Acceptance Criteria

1. WHEN the PartyServer completes round resolution, THE PartyServer SHALL transition the room phase to `RESULT` and broadcast a single STATE_SYNC to all connected clients simultaneously.
2. THE STATE_SYNC broadcast for a `RESULT` phase SHALL include the complete updated `RoomState`: phase, round result (`outcome`), all score deltas applied to `Player.score`, and the updated leaderboard.
3. WHEN the Client receives a STATE_SYNC with phase `RESULT`, THE Client SHALL display the coin toss outcome prominently.
4. WHEN the Client receives a STATE_SYNC with phase `RESULT`, THE Client SHALL display which players picked correctly and each player's score delta for that round.

---

### Requirement 11: Score Update and Game Leaderboard

**User Story:** As a player, I want to see a ranked leaderboard after each round, so that I know how I'm doing relative to others within this game.

#### Acceptance Criteria

1. WHEN a round resolves, THE PartyServer SHALL add each player's score delta to their game-scope score (game scores SHALL NOT decrease within a game).
2. WHEN a round resolves, THE PartyServer SHALL call `CoinTossPlugin.computeGameLeaderboard` to produce a ranked `GameLeaderboardEntry[]` sorted by game score descending, with 1-indexed ranks.
3. WHEN two or more players are tied in game score, THE PartyServer SHALL assign them equal rank values in the game leaderboard.
4. THE Game_Leaderboard SHALL include only currently connected players.
5. WHEN the Client receives an updated STATE_SYNC, THE Client SHALL re-render the game leaderboard to reflect current rankings.
6. THE Game_Leaderboard SHALL display each entry's player name, game score, and rank.

---

### Requirement 16: Two-Tier Leaderboard Data Structure (MVP Stub)

**User Story:** As a developer, I want the shared types and server state to include both a game leaderboard and a session leaderboard from day one, so that adding session tracking post-MVP does not require a structural refactor.

#### Acceptance Criteria

1. THE `shared` package SHALL export `GameLeaderboardEntry` and `SessionLeaderboardEntry` as distinct types with the fields defined in the design document.
2. THE `RoomState` type SHALL include both `gameLeaderboard: GameLeaderboardEntry[]` and `sessionLeaderboard: SessionLeaderboardEntry[]` fields.
3. THE `RoomConfig` type SHALL include a `placementPoints: number[]` field with a default value of `[10, 5, 3, 1, 1, 1, 1, 0, 0, 0]`.
4. THE `GamePlugin` interface SHALL include a `computeGameLeaderboard(players, gameScores)` method signature.
5. THE PartyServer SHALL initialize `sessionLeaderboard` as an empty array on room creation and SHALL NOT populate it until a game ends (post-MVP behavior).
6. THE `CoinTossPlugin` SHALL implement `computeGameLeaderboard` returning players ranked by correct picks descending.

---

### Requirement 12: Host Starts Next Round

**User Story:** As a host, I want to start another round after seeing the results, so that the group can keep playing.

#### Acceptance Criteria

1. WHEN the room phase is `RESULT`, THE Client SHALL display the "Start Round" button to the Host.
2. WHEN the Host sends `START_ROUND` while the room phase is `RESULT`, THE PartyServer SHALL begin a new round as specified in Requirement 6.1.
3. THE PartyServer SHALL accept `START_ROUND` from both `LOBBY` and `RESULT` phases; no other phase transition to `PICKING` is permitted.

---

### Requirement 13: WebSocket Reconnection and State Resync

**User Story:** As a player, I want to reconnect and resume the game if my connection drops, so that a brief network interruption doesn't remove me from the session.

#### Acceptance Criteria

1. THE Client SHALL use `PartySocket` for all WebSocket communication to the PartyServer.
2. WHEN the WebSocket connection drops, THE Client SHALL attempt to reconnect using exponential backoff: initial delay 500 ms, doubling each attempt, capped at 30 000 ms.
3. WHEN a reconnection is established, THE PartyServer SHALL send a full STATE_SYNC to the reconnected client immediately upon connection.
4. WHEN a player reconnects during the `PICKING` phase, THE Client SHALL restore the pick interface with the correct deadline countdown derived from the received `pickDeadlineMs`.
5. WHEN a player reconnects during the `RESULT` phase, THE Client SHALL display the current round results and leaderboard from the received STATE_SYNC.
6. THE Client SHALL display a connection status indicator showing `"connecting"`, `"connected"`, `"disconnected"`, or `"error"` states.

---

### Requirement 14: Mobile-First Responsive Layout

**User Story:** As a player on a mobile device, I want a usable interface without horizontal scrolling or tiny touch targets, so that I can play comfortably on my phone.

#### Acceptance Criteria

1. THE Client SHALL implement a mobile-first responsive layout using Tailwind CSS utility classes.
2. THE PickWidget Heads and Tails buttons SHALL have a minimum tap target height of 64 px on mobile viewports.
3. THE Client layout SHALL NOT require horizontal scrolling on viewports 375 px wide or wider.
4. WHEN the room is in `RESULT` phase on a mobile viewport, THE Client SHALL render the outcome label, player results, and leaderboard in a vertically stacked layout.

---

### Requirement 15: Cloudflare Pages and PartyKit Deployment Pipeline

**User Story:** As a developer, I want a working deployment pipeline to Cloudflare Pages and PartyKit, so that the app is accessible on the public internet.

#### Acceptance Criteria

1. THE `client` package SHALL be buildable to a static asset bundle suitable for deployment to Cloudflare Pages using `vite build`.
2. THE `server` package SHALL be deployable to `@cloudflare/partykit` using `npx partykit deploy` with the `partykit.json` configuration.
3. THE `partykit.json` configuration file SHALL specify the server entry point and the Cloudflare Pages domain origin for CORS.
4. WHEN deployed, THE Client SHALL connect to the correct PartyKit host via the `PARTYKIT_HOST` environment variable resolved at build time.
5. THE System SHALL restrict REST endpoint CORS to the configured Cloudflare Pages domain origin.

---

---

## Post-MVP Requirements (Out of Scope for MVP)

> The following requirements are intentionally deferred. They MUST NOT be included in MVP task planning or implementation.

### Post-MVP Requirement A: Coin Flip Animation

**Deferred because:** Placeholder UI is sufficient to validate the core loop. Framer Motion 3D CSS animation and `flippedAt` animation sync add polish without affecting correctness.

#### Acceptance Criteria (Post-MVP)

1. WHEN a STATE_SYNC with phase `RESULT` is received, THE Client SHALL play a 3D CSS `rotateY` coin flip animation synchronized to `result.flippedAt` across all clients.
2. WHEN a client reconnects and receives a `RESULT` state with a past `flippedAt`, THE Client SHALL skip the animation and display the result face immediately.
3. THE CoinTossResult SHALL include a `flippedAt` Unix millisecond timestamp for animation synchronization.

---

### Post-MVP Requirement B: Auto-Mode Timer

**Deferred because:** Host manually starts rounds for MVP. Auto-mode adds scheduling complexity without validating the core loop.

#### Acceptance Criteria (Post-MVP)

1. WHEN the Host sends `SET_AUTO_MODE { enabled: true, intervalMs }`, THE PartyServer SHALL automatically begin a new round after `intervalMs` milliseconds following each `RESULT` phase.
2. WHEN auto-mode is enabled and the host disconnects, THE PartyServer SHALL suspend the auto-timer.

---

### Post-MVP Requirement C: Round History and Session Persistence

**Deferred because:** In-memory session scores are sufficient for MVP. Durable Object KV persistence and round history add durability without affecting prototype validation.

#### Acceptance Criteria (Post-MVP)

1. THE PartyServer SHALL persist `RoomState` to Durable Object KV storage (`this.party.storage`) so that state survives a cold start.
2. THE PartyServer SHALL maintain a round history log of the last N resolved rounds including picks, result, and scores.

---

### Post-MVP Requirement D: Leaderboard Streaks

**Deferred because:** Basic score ranking is sufficient for MVP.

#### Acceptance Criteria (Post-MVP)

1. THE Leaderboard SHALL track and display each player's current consecutive correct-pick streak.

---

### Post-MVP Requirement E: Game Selection UI

**Deferred because:** Coin toss is hardcoded for MVP. A selection UI is only needed when a second game type exists.

#### Acceptance Criteria (Post-MVP)

1. WHEN a host navigates to the create-room entry point, THE Client SHALL display a list of available game types sourced from `GameRegistry.list()`.
2. WHEN the host selects a game type and creates a room, THE PartyServer SHALL register the corresponding plugin for that room.

---

### Post-MVP Requirement F: Kick Player

**Deferred because:** Room management polish is out of scope for prototype validation.

#### Acceptance Criteria (Post-MVP)

1. WHEN the Host sends `KICK_PLAYER { playerId }`, THE PartyServer SHALL remove the specified player from the room and prevent immediate rejoin.

---

### Post-MVP Requirement H: Session Leaderboard Population and Display

**Deferred because:** The data structures are stubbed in MVP (Requirement 16). Population logic and UI require game end flow and multi-game sessions, which are out of scope for the prototype.

#### Acceptance Criteria (Post-MVP)

1. WHEN a host ends a game (via an `END_GAME` message), THE PartyServer SHALL call `plugin.computeGameLeaderboard` to get the final rankings, apply `placementPoints` to each player's `sessionPoints`, increment `gamesPlayed`, and broadcast an updated STATE_SYNC with both leaderboards.
2. THE Client SHALL display the `sessionLeaderboard` in the lobby between games, showing each player's cumulative session points, games played, and rank.
3. THE Client SHALL provide a way to view the session leaderboard during a game (e.g. via a menu or overlay), without interrupting the game flow.
4. WHEN two or more players are tied in session points, THE PartyServer SHALL use `gamesPlayed` as a secondary tiebreaker (fewer games = higher rank, rewarding consistency). Further tiebreakers are TBD.
5. THE `placementPoints` table SHALL be configurable by the host at room creation time, with the default table `[10, 5, 3, 1, 1, 1, 1, 0, 0, 0]` pre-filled.

---

### Post-MVP Requirement G: UI Polish and Animation Details

**Deferred because:** Functional correctness takes priority over aesthetic polish for the prototype.

#### Acceptance Criteria (Post-MVP)

1. WHERE Framer Motion is available, THE Client SHALL use spring-physics animations for transitions between game phases.
2. THE Leaderboard on mobile SHALL render as a bottom-sheet panel that slides up from the bottom of the viewport.

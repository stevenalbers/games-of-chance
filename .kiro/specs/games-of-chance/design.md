# Design Document: Games of Chance — Live Multiplayer Web Suite

## Overview

A suite of live multiplayer, browser-based games of chance built for mobile-first responsive play. Players join a shared room, make their picks, and watch a live animated result on a shared game board. The architecture is intentionally extensible so additional games (coin toss, dice, roulette, card draws, etc.) can be added without structural changes.

The system is designed around a room/session model with real-time state synchronization via `@cloudflare/partykit`. A designated room host (Emcee) controls the game flow — manually triggering rounds or enabling an auto-timer mode. All connected players see the same game state in real time.

Each game's detailed design is documented in its own file:
`.kiro/specs/games-of-chance/{game-name}/design.md`

See the [Coin Toss design](./coin-toss/design.md) as the reference implementation.

---

## Tech Stack

### Frontend: React + TypeScript + Vite

- **React 18** with TypeScript — component-driven, mobile-first UI
- **Vite** — fast HMR, small bundles, tree-shakes unused game plugins
- **Zustand** — lightweight client state for local UI state
- **Framer Motion** — animation library for game-specific visual effects
- **Tailwind CSS** — responsive utility-first styling

### Backend: @cloudflare/partykit

- **`@cloudflare/partykit`** — PartyServer runtime built on Cloudflare Durable Objects
- Each `PartyServer` instance holds a room's live state in memory and broadcasts updates via WebSocket
- `this.party.storage` (Durable Object KV) for leaderboard and session persistence — no separate database needed
- **`partysocket`** — companion client package providing `PartySocket`, a WebSocket wrapper with automatic reconnection

### Hosting: Cloudflare Pages + @cloudflare/partykit

- **Cloudflare Pages** for the React frontend (CDN-distributed, generous free tier)
- **`@cloudflare/partykit`** for the backend (`npx partykit deploy` deploys the PartyServer)
- `partykit.json` is used for deployment configuration

---

## Architecture

### High-Level System Diagram

```mermaid
graph TD
    subgraph Browser["Browser Clients"]
        C1["Player 1\n(PartySocket)"]
        C2["Player 2\n(PartySocket)"]
        CN["Player N\n(PartySocket)"]
        H["Host / Emcee\n(PartySocket)"]
    end

    subgraph CF["Cloudflare Edge"]
        PS["PartyServer\n(Durable Object)\nGameRoom"]
        KV["Durable Object KV\n(Persisted State)"]
        GR["GameRegistry\n(plugin lookup)"]
    end

    subgraph Pages["Cloudflare Pages"]
        FE["React Frontend\n(Vite bundle)"]
    end

    H -- "WebSocket" --> PS
    C1 -- "WebSocket" --> PS
    C2 -- "WebSocket" --> PS
    CN -- "WebSocket" --> PS

    PS --> KV
    PS --> GR
    FE --> C1
    FE --> C2
    FE --> CN
    FE --> H
```

### Room Lifecycle

```mermaid
sequenceDiagram
    participant H as Host (Emcee)
    participant S as PartyServer (GameRoom)
    participant P1 as Player 1
    participant P2 as Player 2

    H->>S: JOIN { role: "host", name, gameType }
    S-->>H: STATE_SYNC (phase: LOBBY)

    P1->>S: JOIN { role: "player", name }
    S-->>H: STATE_SYNC (players updated)
    S-->>P1: STATE_SYNC (phase: LOBBY)

    P2->>S: JOIN { role: "player", name }
    S-->>H: STATE_SYNC (players updated)
    S-->>P1: STATE_SYNC (players updated)
    S-->>P2: STATE_SYNC (phase: LOBBY)

    H->>S: START_ROUND
    S-->>H: STATE_SYNC (phase: PICKING)
    S-->>P1: STATE_SYNC (phase: PICKING)
    S-->>P2: STATE_SYNC (phase: PICKING)

    P1->>S: SUBMIT_PICK { pick: ... }
    S-->>P1: PICK_ACK
    P2->>S: SUBMIT_PICK { pick: ... }
    S-->>P2: PICK_ACK

    Note over S: All picks in — resolve immediately (or deadline fires)

    S->>S: resolveRound() via GamePlugin
    S-->>H: STATE_SYNC (phase: RESULT, result, scores)
    S-->>P1: STATE_SYNC (phase: RESULT, result, scores)
    S-->>P2: STATE_SYNC (phase: RESULT, result, scores)

    Note over H: Manual mode: host triggers next round
    Note over S: Auto mode: timer fires after interval
```

### Game Selection Flow

```mermaid
sequenceDiagram
    participant H as Host (Browser)
    participant FE as React Frontend
    participant S as PartyServer
    participant GR as GameRegistry

    H->>FE: Navigate to /create
    FE-->>H: Show game selection UI (list of registered gameTypes)

    H->>FE: Select game type (e.g. "coin-toss")
    H->>FE: Click "Create Room"

    FE->>S: POST /parties/main/{roomId} (REST — set gameType in storage)
    S->>GR: lookup("coin-toss") → CoinTossPlugin
    GR-->>S: Plugin loaded and registered for room

    H->>S: JOIN { role: "host", name }
    S-->>H: STATE_SYNC (room.gameType = "coin-toss", phase: LOBBY)

    Note over FE: GameView dynamically loads coin-toss UI bundle
    FE-->>H: Render game-specific UI
```

### Component Architecture

```mermaid
graph TD
    App["App (Router)"]

    App --> LV["LobbyView"]
    App --> GV["GameView"]

    LV --> RL["RoomLink (share URL)"]
    LV --> PL["PlayerList (presence)"]
    LV --> GM["GameModeSelector (host only)"]

    GV --> LB["Leaderboard"]
    GV --> HC["HostControls (start / auto-mode)"]
    GV --> GC["GameContainer (dynamic)"]

    GC --> GP["GamePlugin UI\n(loaded per gameType)"]

    GP --> PW["PickWidget (game-specific)"]
    GP --> RD["ResultDisplay (game-specific)"]
    GP --> GA["GameAnimation (game-specific)"]

    GV --> ER["ErrorBanner"]
    GV --> CS["ConnectionStatus"]
```

---

## Components and Interfaces

### Shared TypeScript Types

```typescript
// packages/shared/src/types.ts

type GameType = string  // e.g. "coin-toss", "dice-roll" — extensible registry

interface RoomConfig {
  roomId: string
  gameType: GameType
  maxPlayers: number
  autoMode: boolean
  autoRoundIntervalMs: number
  placementPoints: number[]  // index 0 = 1st place points, index 1 = 2nd, etc.
                             // default: [10, 5, 3, 1, 1, 1, 1, 0, 0, 0]
}

interface Player {
  id: string
  name: string
  role: "host" | "player"
  connected: boolean
}

type RoundPhase =
  | "LOBBY"
  | "PICKING"
  | "RESOLVING"
  | "RESULT"
  | "BETWEEN_ROUNDS"

interface RoundState {
  phase: RoundPhase
  roundNumber: number
  pickDeadlineMs: number | null
  picks: Record<string, unknown>   // playerId → game-specific pick (opaque to core)
  result: unknown | null           // game-specific result (opaque to core)
  resolvedAt: number | null
}

// ── Two-tier leaderboard ───────────────────────────────────────────────────

/**
 * Game leaderboard: tracks score within a single game instance.
 * Owned and populated by the GamePlugin. Resets when a new game starts.
 * The plugin defines what "score" means for its game (rounds won, points, etc.)
 */
interface GameLeaderboardEntry {
  playerId: string
  playerName: string
  score: number        // game-specific score (e.g. correct picks in coin toss)
  rank: number         // 1-indexed rank within this game, plugin-determined
}

/**
 * Session leaderboard: tracks cumulative placement points across all games
 * played in this room session. Owned by the room engine, not the plugin.
 * Updated when a game ends by applying the room's placementPoints table
 * to the final game rankings.
 */
interface SessionLeaderboardEntry {
  playerId: string
  playerName: string
  sessionPoints: number   // cumulative placement points across all games
  gamesPlayed: number     // how many games this player has participated in
  rank: number            // 1-indexed rank in the session
}

interface RoomState {
  room: RoomConfig
  players: Player[]
  round: RoundState
  gameLeaderboard: GameLeaderboardEntry[]      // current game standings
  sessionLeaderboard: SessionLeaderboardEntry[] // cross-game session standings
}

type ClientMessage =
  | { type: "JOIN";          payload: { name: string; role: "host" | "player" } }
  | { type: "SUBMIT_PICK";   payload: { pick: unknown } }
  | { type: "START_ROUND";   payload?: never }
  | { type: "SET_AUTO_MODE"; payload: { enabled: boolean; intervalMs: number } }
  | { type: "KICK_PLAYER";   payload: { playerId: string } }

type ServerMessage =
  | { type: "STATE_SYNC"; payload: RoomState }
  | { type: "PICK_ACK";   payload: { playerId: string } }
  | { type: "ERROR";      payload: { code: string; message: string } }
```

### GamePlugin Interface

The game registry pattern decouples game-specific logic from the room engine. Each game registers a plugin; the room engine calls into the plugin without knowing any game-specific details:

```typescript
// packages/server/src/games/GamePlugin.ts

interface GamePlugin<TPick = unknown, TResult = unknown> {
  gameType: GameType

  /** Validate a player's pick before accepting it */
  validatePick(pick: unknown): pick is TPick

  /** Compute the round result server-side */
  resolveRound(picks: Record<string, TPick>): TResult

  /** Determine which players scored this round and by how much */
  scoreRound(
    picks: Record<string, TPick>,
    result: TResult,
    players: Player[]
  ): Record<string, number>  // playerId → game-score points earned this round

  /**
   * Produce the final ranked game leaderboard when the host ends the game
   * (or a win condition is met). The room engine uses this ranking to award
   * session placement points — it does not interpret the scores themselves.
   *
   * Tiebreaker logic is plugin-defined (e.g. streaks, speed, head-to-head).
   */
  computeGameLeaderboard(
    players: Player[],
    gameScores: Record<string, number>
  ): GameLeaderboardEntry[]

  /** How long the pick window stays open (ms) */
  pickWindowMs: number
}
```

### Session Placement Points

When a game ends, the room engine applies the room's `placementPoints` table to the final `GameLeaderboardEntry` rankings to update `SessionLeaderboardEntry.sessionPoints`. The table is game-agnostic — the room only needs the ranked order, not the game scores.

```
Default placementPoints table (10 players):
  Rank 1  → 10 pts
  Rank 2  →  5 pts
  Rank 3  →  3 pts
  Rank 4–7 → 1 pt
  Rank 8–10 → 0 pts

Tied players share the points for the tied ranks (averaged or lowest, TBD post-MVP).
```

This is the only information that flows from a game into the session — the lobby never knows about rounds, picks, or game-specific scores.

### GameRegistry

```typescript
// packages/server/src/games/GameRegistry.ts

class GameRegistry {
  private plugins = new Map<GameType, GamePlugin>()

  register(plugin: GamePlugin): void {
    this.plugins.set(plugin.gameType, plugin)
  }

  lookup(gameType: GameType): GamePlugin {
    const plugin = this.plugins.get(gameType)
    if (!plugin) throw new Error(`Unknown gameType: ${gameType}`)
    return plugin
  }

  list(): GameType[] {
    return Array.from(this.plugins.keys())
  }
}

export const registry = new GameRegistry()
```

### PartyServer Room Class

```typescript
// packages/server/src/room.ts
import type { Party, PartyServer, PartyConnection, PartyRequest } from "@cloudflare/partykit/server"

export default class GameRoom implements PartyServer {
  readonly party: Party

  constructor(party: Party) {
    this.party = party
  }

  async onStart() {
    // Load persisted state from this.party.storage on cold start
  }

  async onConnect(connection: PartyConnection) {
    // Send current STATE_SYNC to newly connected client
  }

  async onMessage(message: string, sender: PartyConnection) {
    const msg: ClientMessage = JSON.parse(message)
    await this.handleMessage(sender, msg)
  }

  async onClose(connection: PartyConnection) {
    // Mark player disconnected, check host promotion, check round unblocking
  }

  private broadcastState() {
    const payload: ServerMessage = { type: "STATE_SYNC", payload: this.state }
    this.party.broadcast(JSON.stringify(payload))
  }
}
```

### Client-Side State (Zustand Store)

```typescript
// packages/client/src/store/useGameStore.ts
interface ClientStore {
  roomId: string | null
  playerId: string | null
  playerName: string | null
  role: "host" | "player" | null
  connectionStatus: "connecting" | "connected" | "disconnected" | "error"
  roomState: RoomState | null
  connect: (roomId: string, name: string, role: "host" | "player") => void
  submitPick: (pick: unknown) => void
  startRound: () => void
  setAutoMode: (enabled: boolean, intervalMs: number) => void
}
```

### Client: PartySocket Connection

```typescript
// packages/client/src/hooks/usePartySocket.ts
import PartySocket from "partysocket"

const socket = new PartySocket({
  host: PARTYKIT_HOST,  // e.g. "my-app.username.partykit.dev"
  room: roomId,
})

socket.addEventListener("message", (event) => {
  const msg: ServerMessage = JSON.parse(event.data)
  // dispatch to Zustand store
})
```

---

## Server-Side Algorithms

### Message Dispatch

```pascal
PROCEDURE handleMessage(connection, message)
  SWITCH message.type
    CASE "JOIN":
      IF count(state.players) >= state.room.maxPlayers THEN
        sendError(connection, "ROOM_FULL")
        RETURN
      END IF
      state.players[connection.id] ← createPlayer(connection.id, message.payload)
      broadcastState()

    CASE "SUBMIT_PICK":
      IF state.round.phase ≠ "PICKING" THEN sendError(connection, "WRONG_PHASE"); RETURN
      IF currentTime() > state.round.pickDeadlineMs THEN sendError(connection, "DEADLINE_PASSED"); RETURN
      IF NOT plugin.validatePick(message.payload.pick) THEN sendError(connection, "INVALID_PICK"); RETURN
      state.round.picks[connection.id] ← message.payload.pick
      sendPickAck(connection)
      IF allConnectedPlayersHavePicked() THEN scheduleResolve(0) END IF

    CASE "START_ROUND":
      IF connection.id ≠ hostId(state) THEN sendError(connection, "NOT_HOST"); RETURN
      IF state.round.phase ∉ {"LOBBY", "RESULT"} THEN sendError(connection, "WRONG_PHASE"); RETURN
      beginRound()

    CASE "SET_AUTO_MODE":
      IF connection.id ≠ hostId(state) THEN sendError(connection, "NOT_HOST"); RETURN
      state.room.autoMode ← message.payload.enabled
      state.room.autoRoundIntervalMs ← message.payload.intervalMs
      broadcastState()

    CASE "KICK_PLAYER":
      IF connection.id ≠ hostId(state) THEN sendError(connection, "NOT_HOST"); RETURN
      removePlayer(message.payload.playerId)
      broadcastState()
  END SWITCH
END PROCEDURE
```

### Round State Machine

```pascal
PROCEDURE beginRound()
  state.round ← {
    phase: "PICKING",
    roundNumber: state.round.roundNumber + 1,
    picks: {},
    result: null,
    pickDeadlineMs: now() + plugin.pickWindowMs
  }
  broadcastState()
  scheduleResolve(plugin.pickWindowMs)
END PROCEDURE

PROCEDURE resolveRound()
  IF state.round.phase ≠ "PICKING" THEN RETURN  // idempotency guard
  state.round.phase ← "RESOLVING"
  broadcastState()
  result ← plugin.resolveRound(state.round.picks)
  scores ← plugin.scoreRound(state.round.picks, result, state.players)
  FOR EACH (playerId, delta) IN scores
    state.gameScores[playerId] += delta   // accumulate within this game
  END FOR
  state.round ← { ...state.round, phase: "RESULT", result, resolvedAt: now() }
  state.gameLeaderboard ← plugin.computeGameLeaderboard(state.players, state.gameScores)
  broadcastState()
  IF state.room.autoMode THEN scheduleNextRound(state.room.autoRoundIntervalMs) END IF
END PROCEDURE

PROCEDURE endGame()
  // Called by host (post-MVP: or by a plugin win condition)
  // Apply placement points from final game ranking to session leaderboard
  FOR EACH entry IN state.gameLeaderboard
    points ← state.room.placementPoints[entry.rank - 1] ?? 0
    state.sessionScores[entry.playerId] += points
    state.sessionGamesPlayed[entry.playerId] += 1
  END FOR
  state.sessionLeaderboard ← computeSessionLeaderboard(state.players, state.sessionScores)
  // Reset game state for next game
  state.gameScores ← {}
  state.gameLeaderboard ← []
  state.round ← initialRoundState()
  broadcastState()
END PROCEDURE

PROCEDURE computeSessionLeaderboard(players, sessionScores)
  entries ← connectedPlayers(players).map(p →
    { playerId, playerName,
      sessionPoints: sessionScores[p.id] ?? 0,
      gamesPlayed: sessionGamesPlayed[p.id] ?? 0 })
  SORT entries BY sessionPoints DESCENDING
  entries[i].rank ← i + 1  // tied players get equal rank (post-MVP: tiebreaker TBD)
  RETURN entries
END PROCEDURE
```

---

## Formal Specifications (Core)

### `resolveRound`
- **Pre**: `phase = "PICKING"`, plugin registered for `gameType`
- **Post**: phase transitions `PICKING → RESOLVING → RESULT`; every player in `picks` gets game-score delta ≥ 0; `gameLeaderboard` recomputed by plugin

### `endGame`
- **Pre**: `phase = "RESULT"` or `LOBBY` (game must not be mid-round)
- **Post**: `placementPoints` applied to `sessionLeaderboard` for all players in `gameLeaderboard`; `gameScores` and `gameLeaderboard` reset to empty; `sessionLeaderboard` recomputed and broadcast

### `handleMessage`
- **Pre**: `connection.id` is a connected player; `message` is a valid `ClientMessage`
- **Post**: mutations only if all guards pass; guard failures send `ERROR` to sender only; every successful mutation calls `broadcastState()`

### `computeSessionLeaderboard`
- **Pre**: `players` map is non-empty; `sessionScores` contains entries for all players who have played at least one game
- **Post**: returns entries for connected players only; rank is 1-indexed; sorted by `sessionPoints` descending; players with 0 games played included with 0 points

---

## Data Models

### Server-Side In-Memory State

```typescript
// Lives in the PartyServer instance (in memory during a session)
interface LiveRoomState {
  config: RoomConfig
  players: Record<string, Player>
  round: RoundState

  // Game-scoped (reset each time a new game starts)
  gameScores: Record<string, number>        // playerId → score within current game
  gameLeaderboard: GameLeaderboardEntry[]   // plugin-computed, updated each round

  // Session-scoped (accumulates across all games in this room)
  sessionScores: Record<string, number>           // playerId → placement points total
  sessionGamesPlayed: Record<string, number>      // playerId → games participated in
  sessionLeaderboard: SessionLeaderboardEntry[]   // updated when a game ends
}
```

### Persisted Room State (Durable Object KV — post-MVP)

```typescript
interface PersistedRoomState {
  config: RoomConfig
  players: Record<string, Player>
  currentRound: RoundState
  gameScores: Record<string, number>
  sessionScores: Record<string, number>
  sessionGamesPlayed: Record<string, number>
  history: GameHistoryEntry[]   // completed games this session
  createdAt: number
  lastActivityAt: number
}

interface GameHistoryEntry {
  gameType: GameType
  finalGameLeaderboard: GameLeaderboardEntry[]
  placementPointsAwarded: Record<string, number>
  endedAt: number
}
```

---

## Error Handling

| Condition | Server Response | Client Recovery |
|---|---|---|
| WebSocket drop | — | Exponential backoff reconnect (500ms→1s→2s→4s→max 30s); on reconnect server sends full `STATE_SYNC` |
| Room full | `ERROR { ROOM_FULL }` | Show "Room is full" with retry option |
| Deadline missed | `ERROR { DEADLINE_PASSED }` | Show "You missed the window" |
| Host disconnects | Room pauses; auto-timer suspended | Host has 60s to reconnect; else first connected player promoted |
| Invalid pick | `ERROR { INVALID_PICK }` | Client-side validation prevents this; server rejects silently |
| Unknown gameType | `ERROR { UNKNOWN_GAME_TYPE }` | Show error; cannot start rounds |
| Wrong phase | `ERROR { WRONG_PHASE }` | Client UI should prevent this; server rejects silently |
| Not host | `ERROR { NOT_HOST }` | Client UI should prevent this; server rejects silently |

---

## Security Considerations

- **Room IDs**: Unguessable (UUID v4 or high-entropy alphanumeric). No login system required.
- **Host role**: Assigned server-side. If a second "host" attempts to join, they are demoted to "player".
- **Input validation**: All `ClientMessage` payloads validated server-side via `plugin.validatePick()` and message type guards.
- **Rate limiting**: One pick per player per round, enforced server-side.
- **No PII**: Player names are ephemeral display strings. No accounts, no email.
- **CORS**: REST endpoints (room creation) restrict `Origin` to the Pages domain.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Single Active Round

*For any* room state, at most one round is active at any given time (i.e., `phase ∈ {PICKING, RESOLVING}` is true for at most one round simultaneously).

**Validates: Requirements 6.1, 9.1**

---

### Property 2: Pick Immutability

*For any* player who has received a `PICK_ACK` for the current round, subsequent `SUBMIT_PICK` messages from that player SHALL leave the stored pick unchanged.

**Validates: Requirements 8.5**

---

### Property 3: Host Uniqueness

*For any* sequence of player joins and disconnects, exactly one connected player holds the `"host"` role at any time (when the room is non-empty).

**Validates: Requirements 3.1, 3.2, 3.3**

---

### Property 4: Game Score Monotonicity

*For any* sequence of rounds with any outcomes, no player's game-scope score (`gameScores[playerId]`) ever decreases between rounds within a single game.

**Validates: Requirements 11.1**

---

### Property 5: Game Leaderboard Rank-1 Consistency

*For any* array of game leaderboard entries, the player assigned rank 1 always holds the maximum (or tied-maximum) game score.

**Validates: Requirements 11.2**

---

### Property 6: Phase Ordering

*For any* room, phase transitions follow only the permitted DAG: `LOBBY → PICKING → RESOLVING → RESULT → PICKING | LOBBY`. No other phase transition is valid.

**Validates: Requirements 5.4, 6.1, 9.1, 12.3**

---

### Property 7: Broadcast Atomicity

*For any* state mutation that triggers a broadcast, all connected clients receive an identical `STATE_SYNC` payload for that state version — no client receives a different or stale version.

**Validates: Requirements 4.2, 4.3, 6.2, 10.1, 10.2**

---

### Property 8: Authorization Guards

*For any* non-host player, sending `START_ROUND` SHALL return `ERROR { code: "NOT_HOST" }` to the sender only, with no change to room state.

**Validates: Requirements 6.3**

---

### Property 9: Pick Window Enforcement

*For any* `SUBMIT_PICK` message received when `currentTime > pickDeadlineMs`, the PartyServer SHALL return `ERROR { code: "DEADLINE_PASSED" }` and SHALL NOT record the pick.

**Validates: Requirements 7.3**

---

### Property 10: Disconnection Safety

*For any* room in `PICKING` phase where all remaining connected players have submitted picks, a player disconnecting SHALL NOT block round resolution.

**Validates: Requirements 8.7**

---

### Property 11: Game Leaderboard Connected-Players Only

*For any* player roster containing a mix of `connected: true` and `connected: false` players, the computed game leaderboard SHALL contain entries only for `connected: true` players.

**Validates: Requirements 11.4**

---

### Property 12: Leaderboard Tie Rank Equality

*For any* two players with identical scores in either leaderboard, they SHALL be assigned equal rank values.

**Validates: Requirements 11.3**

---

### Property 13: Phase Guard — SUBMIT_PICK Outside PICKING

*For any* `SUBMIT_PICK` message received when `phase ≠ "PICKING"`, the PartyServer SHALL return `ERROR { code: "WRONG_PHASE" }` and SHALL NOT record the pick.

**Validates: Requirements 7.3, 8.3**

---

### Property 14: resolveRound Idempotency Guard

*For any* call to `resolveRound` when `phase ≠ "PICKING"`, the room state SHALL remain unchanged (no score updates, no phase transition, no broadcast).

**Validates: Requirements 9.6**

---

### Property 15: State Resync on Connect

*For any* room state at the time a client connects (or reconnects), the PartyServer SHALL immediately send a `STATE_SYNC` containing the complete current `RoomState` to that client.

**Validates: Requirements 13.3**

---

### Property 16: Reconnection Backoff Sequence

*For any* sequence of reconnection attempts after a WebSocket drop, the delay between attempts SHALL follow exponential backoff starting at 500 ms, doubling each attempt, capped at 30 000 ms.

**Validates: Requirements 13.2**

---

### Property 17: Room_ID Uniqueness

*For any* two independently generated Room_IDs, they SHALL NOT be equal (collisions are statistically negligible with UUID v4 entropy of ≥ 128 bits).

**Validates: Requirements 2.1, 2.2**

---

### Property 18: Leaderboard Entry Completeness

*For any* leaderboard entry, the rendered output SHALL contain the player's name, cumulative score, and rank.

**Validates: Requirements 11.6**

---

### Property 19: Session Points Monotonicity

*For any* sequence of completed games, no player's `sessionPoints` ever decreases.

**Validates: Requirements 16.2**

---

### Property 20: Placement Points Isolation

*For any* game that ends, the session leaderboard update SHALL be derived exclusively from the final `gameLeaderboard` rankings and the `placementPoints` table — never from game-specific scores directly.

**Validates: Requirements 16.1**

---

## Performance Considerations

- **Current scale**: 10 players/room — trivial for a single Durable Object process.
- **Broadcast cost**: Full state broadcast on every change. Acceptable at 10 players; switch to delta/patch at 100+.
- **Bundle size**: Target <150KB gzipped initial bundle. Vite tree-shakes unused game plugins on the client.
- **Scaling**: `PartyServer` creates one Durable Object per `roomId` — rooms scale horizontally automatically.

---

## Testing Strategy

### Unit Tests (Vitest)
- Room message dispatch: phase guards, auth guards, pick deadline enforcement
- `computeLeaderboard`: sort order, rank assignment, disconnected player exclusion
- `GameRegistry`: plugin registration, lookup, unknown gameType errors
- Game-specific tests live in each game's own test file

### Property-Based Tests (fast-check)
- Leaderboard rank 1 always has max score (for any array of players)
- Score monotonicity: no player score decreases after any round
- Phase invariant: after `resolveRound`, phase is never `"PICKING"`
- Game-specific properties are documented in each game's design file

### E2E Tests (Playwright)
- Full room lifecycle: create → join → round → leaderboard
- Host manual start and auto-mode timer
- Player reconnect mid-game recovers full state
- Room full rejection
- Simultaneous picks from multiple tabs

### WebSocket Protocol Tests (@cloudflare/partykit test utilities)
- In-memory `PartyServer` for testing without a real network

---

## Project Structure

```
games-of-chance/
├── packages/
│   ├── shared/
│   │   └── src/types.ts               # Shared types (RoomState, messages, GamePlugin)
│   ├── client/
│   │   └── src/
│   │       ├── components/            # Shared UI components (lobby, leaderboard, etc.)
│   │       ├── games/                 # Per-game UI components (loaded dynamically)
│   │       │   └── {game-name}/       # One folder per game
│   │       ├── store/
│   │       │   └── useGameStore.ts
│   │       ├── hooks/
│   │       │   └── usePartySocket.ts
│   │       └── views/
│   │           ├── LobbyView.tsx
│   │           └── GameView.tsx       # Renders game-specific UI via plugin pattern
│   └── server/
│       └── src/
│           ├── room.ts                # PartyServer main class
│           └── games/
│               ├── GamePlugin.ts      # Interface
│               ├── GameRegistry.ts    # Registry + lookup
│               └── {game-name}/       # One folder per game plugin
├── .kiro/
│   └── specs/
│       └── games-of-chance/
│           ├── design.md              # This file — core architecture only
│           ├── requirements.md
│           ├── tasks.md
│           └── {game-name}/
│               └── design.md          # Game-specific design
├── partykit.json
└── package.json
```

---

## Dependencies

### Frontend

| Package | Version | Purpose |
|---|---|---|
| `react` | `^18.3` | UI framework |
| `react-dom` | `^18.3` | DOM rendering |
| `typescript` | `^5.5` | Type safety |
| `vite` | `^5.4` | Build tool |
| `tailwindcss` | `^3.4` | Responsive styling |
| `framer-motion` | `^11` | Animation library |
| `zustand` | `^4.5` | Client state management |
| `partysocket` | `^1.0` | PartySocket WebSocket client |

### Backend

| Package | Version | Purpose |
|---|---|---|
| `@cloudflare/partykit` | `^0.0.x` | PartyServer runtime (Cloudflare Durable Objects) |

### Dev / Testing

| Package | Version | Purpose |
|---|---|---|
| `vitest` | `^1.6` | Unit test runner |
| `fast-check` | `^3.20` | Property-based testing |
| `@playwright/test` | `^1.46` | E2E browser testing |

---

## Future Architecture Considerations

### Plugin-Owned State Machines

The current room engine owns the round-based state machine (`LOBBY → PICKING → RESOLVING → RESULT`). This works well for all games of chance likely to be built in the near term — coin toss, dice, roulette, card draws — which are all naturally discrete and round-shaped.

If a future game doesn't fit the round model (e.g. a continuous real-time game, a persistent betting pool, or a game with player-driven pacing), the architecture would benefit from inverting this ownership: the core room engine would manage only connection-level state, and each plugin would own its own state machine entirely.

The layering would look like:

```
Core Room Engine
  └── manages: connections, player roster, host role, persistence, broadcast
  └── session state: WAITING | ACTIVE | ENDED

  GamePlugin (base contract)
    └── onSessionStart(), onSessionEnd()
    └── onMessage(connection, message) → delegates all game messages to plugin
    └── getState() → opaque game state merged into broadcast

  RoundBasedPlugin (extends GamePlugin — a "game class")
    └── owns: LOBBY → PICKING → RESOLVING → RESULT state machine
    └── owns: validatePick(), resolveRound(), scoreRound(), auto-mode timer

  CoinTossPlugin (extends RoundBasedPlugin)
    └── coin-specific logic only
```

The `ClientMessage` protocol would split: `JOIN` and `KICK_PLAYER` stay as core messages; all game-specific messages (`START_ROUND`, `SUBMIT_PICK`, `SET_AUTO_MODE`, etc.) become plugin-owned and are delegated via a generic `GAME_ACTION` envelope or direct plugin dispatch.

**Trigger for this refactor**: when a concrete non-round-based game is added to scope. The right abstraction will be apparent from that game's actual requirements rather than speculated up front. The current `GamePlugin` interface already uses `unknown` for picks and results, so the seam exists — it just needs to be deepened at that point.

**Estimated refactor cost**: roughly a focused day of work once a working implementation exists. The main complexity is in the shared types layer — `RoomState.round` would become `RoomState.gameState: unknown`, requiring per-game type packages or a discriminated union approach on the client side.

### Game Classes

The `RoundBasedPlugin` intermediate class above is the seed of a "game classes" concept — a library of reusable state machine templates that new games can extend rather than implement from scratch:

| Class | State Machine | Example Games |
|---|---|---|
| `RoundBasedPlugin` | LOBBY → PICKING → RESOLVING → RESULT | Coin toss, dice roll, roulette |
| `RealTimePlugin` _(future)_ | Plugin-defined, continuous | Reaction games, live auctions |
| `TurnBasedPlugin` _(future)_ | Player-ordered turns | Card games, board games |

New games in an established class would only need to provide their pick/result types and resolution logic — the state machine, timing, and broadcast patterns come from the class.

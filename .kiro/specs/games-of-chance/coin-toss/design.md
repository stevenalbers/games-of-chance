# Design Document: Coin Toss Game

> This document covers the coin-toss-specific design.
> For the shared room engine, GamePlugin interface, networking, and state management, see the
> [base architecture design](..//design.md).

## Overview

The coin toss game is the reference implementation of the `GamePlugin` contract. Up to 10 players join a shared room, each picks Heads or Tails, and the host (Emcee) triggers a flip. A live 3D coin flip animation plays on every client simultaneously, revealing the result. Players who picked correctly score a point. The host can run rounds manually or enable auto-timer mode.

---

## Coin Toss Types

```typescript
// packages/shared/src/games/coin-toss/types.ts

type CoinSide = "HEADS" | "TAILS"

interface CoinTossPick {
  side: CoinSide
}

interface CoinTossResult {
  outcome: CoinSide
  flippedAt: number  // Unix ms timestamp — used to sync animation start
}
```

---

## CoinTossPlugin Implementation

```typescript
// packages/server/src/games/coin-toss/CoinTossPlugin.ts
import type { GamePlugin } from "../GamePlugin"
import type { CoinTossPick, CoinTossResult } from "@games-of-chance/shared"

export const CoinTossPlugin: GamePlugin<CoinTossPick, CoinTossResult> = {
  gameType: "coin-toss",
  pickWindowMs: 10_000,  // 10-second pick window

  validatePick(pick: unknown): pick is CoinTossPick {
    return (
      typeof pick === "object" &&
      pick !== null &&
      "side" in pick &&
      (pick.side === "HEADS" || pick.side === "TAILS")
    )
  },

  resolveRound(_picks: Record<string, CoinTossPick>): CoinTossResult {
    // Outcome is independent of picks — fair coin, server-side randomness
    const outcome: CoinSide = Math.random() < 0.5 ? "HEADS" : "TAILS"
    return { outcome, flippedAt: Date.now() }
  },

  scoreRound(
    picks: Record<string, CoinTossPick>,
    result: CoinTossResult,
    players: Player[]
  ): Record<string, number> {
    const scores: Record<string, number> = {}
    for (const player of players) {
      if (!player.connected) continue
      const pick = picks[player.id]
      scores[player.id] = pick?.side === result.outcome ? 1 : 0
    }
    return scores
  },
}
```

### Key Invariants for CoinTossPlugin

- `resolveRound` result is independent of submitted picks (fair flip — cannot be influenced)
- `validatePick` accepts only `"HEADS"` or `"TAILS"` — no other values pass
- `scoreRound` awards exactly 1 point for a correct pick, 0 for incorrect or missing pick
- A player who did not submit a pick scores 0 (no penalty, no bonus)

---

## Coin Toss Component Tree

```mermaid
graph TD
    GV["GameView (shared shell)"]
    GV --> CTC["CoinTossContainer"]

    CTC --> PW["PickWidget"]
    CTC --> CFA["CoinFlipAnimation"]
    CTC --> RD["ResultDisplay"]

    PW --> HB["HeadsButton"]
    PW --> TB["TailsButton"]
    PW --> PL["PickLockIndicator (shows after pick submitted)"]

    CFA --> C3D["3D CSS Coin (front=Heads, back=Tails)"]
    CFA --> FX["Framer Motion spring animation"]

    RD --> OL["OutcomeLabel (Heads / Tails)"]
    RD --> WL["WinnersList (players who picked correctly)"]
    RD --> SD["ScoreDelta (+1 / 0 per player)"]
```

### Component Responsibilities

#### `CoinTossContainer`
- Reads `roomState.round` from Zustand store
- Renders `PickWidget` during `PICKING` phase
- Renders `CoinFlipAnimation` during `RESOLVING` and `RESULT` phases
- Renders `ResultDisplay` once animation completes

#### `PickWidget`
- Displays Heads and Tails buttons
- Disabled after pick is submitted (locked in)
- Shows a countdown timer tied to `pickDeadlineMs`
- Sends `SUBMIT_PICK { pick: { side } }` on button click

#### `CoinFlipAnimation`
- Receives `result.outcome` and `result.flippedAt` from `RoundState`
- Uses `result.flippedAt` to synchronize animation start across all clients
- 3D CSS `rotateY` transform with Framer Motion spring physics
- Lands on Heads face or Tails face based on `outcome`
- Fires an `onAnimationComplete` callback to trigger `ResultDisplay`

#### `ResultDisplay`
- Shows outcome prominently (Heads / Tails)
- Lists players who guessed correctly
- Shows +1 / 0 score delta per player
- Fades in after `CoinFlipAnimation` completes

---

## Sequence: Coin Toss Round (Client Perspective)

```mermaid
sequenceDiagram
    participant P as Player (Browser)
    participant S as Zustand Store
    participant WS as PartySocket
    participant SV as PartyServer

    Note over P: phase = PICKING
    P->>S: submitPick({ side: "HEADS" })
    S->>WS: send SUBMIT_PICK { pick: { side: "HEADS" } }
    WS->>SV: SUBMIT_PICK
    SV-->>WS: PICK_ACK
    WS-->>S: dispatch PICK_ACK
    S-->>P: PickLockIndicator shown

    Note over SV: All picks in (or deadline fires)
    SV->>SV: CoinTossPlugin.resolveRound()
    SV-->>WS: STATE_SYNC (phase: RESULT, result: { outcome: "TAILS", flippedAt })
    WS-->>S: dispatch STATE_SYNC
    S-->>P: CoinFlipAnimation starts (synced to flippedAt)

    Note over P: Animation lands on TAILS
    P-->>P: ResultDisplay shown (+0 for this player)
```

---

## Coin-Toss-Specific Pseudocode

### Pick Validation

```pascal
FUNCTION validateCoinPick(pick)
  INPUT: pick (any value)
  OUTPUT: boolean

  IF pick IS NOT object OR pick IS NULL THEN
    RETURN false
  END IF
  IF pick.side ∉ { "HEADS", "TAILS" } THEN
    RETURN false
  END IF
  RETURN true
END FUNCTION
```

### Round Resolution

```pascal
FUNCTION resolveCoinRound(picks)
  INPUT: picks (Record<playerId, CoinTossPick>)
  OUTPUT: CoinTossResult

  // Outcome is independent of picks
  rand ← random() in [0.0, 1.0)
  outcome ← IF rand < 0.5 THEN "HEADS" ELSE "TAILS"
  RETURN { outcome: outcome, flippedAt: now() }
END FUNCTION
```

### Score Calculation

```pascal
FUNCTION scoreCoinRound(picks, result, players)
  INPUT: picks, result, players
  OUTPUT: Record<playerId, score delta>

  scores ← {}
  FOR EACH player IN connectedPlayers(players)
    pick ← picks[player.id]
    IF pick IS NOT NULL AND pick.side = result.outcome THEN
      scores[player.id] ← 1
    ELSE
      scores[player.id] ← 0
    END IF
  END FOR
  RETURN scores
END FUNCTION
```

---

## Animation Synchronization

All clients receive `result.flippedAt` in the `STATE_SYNC` message. The animation start is offset from `flippedAt` so every client begins the flip at the same wall-clock moment, regardless of when they process the message:

```pascal
PROCEDURE startAnimation(result)
  delay ← max(0, result.flippedAt - now())
  wait(delay)
  beginCoinFlipAnimation(result.outcome)
END PROCEDURE
```

If a client reconnects mid-round and receives a `RESULT` state with a past `flippedAt`, `delay` is 0 and the animation plays immediately, landing directly on the result face.

---

## Correctness Properties (Coin Toss)

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do.*

### Property CT-1: Fair Coin

*For any* set of submitted picks, `CoinTossPlugin.resolveRound` outcome is uniformly distributed over `{"HEADS", "TAILS"}` and is not influenced by the content or distribution of those picks.

**Validates: Requirements 9.3**

---

### Property CT-2: Scoring 0 or 1 Per Player

*For any* `(picks, result, players)` triple, `CoinTossPlugin.scoreRound` awards exactly 1 point to each connected player whose pick matches the outcome and 0 points to all others (including players who did not pick).

**Validates: Requirements 9.5**

---

### Property CT-3: Validation Exclusivity

*For any* value, `CoinTossPlugin.validatePick` returns `true` if and only if the value is an object with `side` equal to `"HEADS"` or `"TAILS"`. All other values return `false`.

**Validates: Requirements 8.6**

---

### Property CT-4: No Pick Mutation

*For any* player who has received a `PICK_ACK` in the current round, the stored pick for that player cannot change for the remainder of that round.

**Validates: Requirements 8.5**

---

### Property CT-5: Score Floor

*For any* coin toss round, no connected player receives a negative score delta.

**Validates: Requirements 9.5**

---

## Property-Based Test Examples (fast-check)

```typescript
import fc from "fast-check"
import { CoinTossPlugin } from "../CoinTossPlugin"

const coinSideArb = fc.constantFrom("HEADS", "TAILS")
const coinPickArb = coinSideArb.map(side => ({ side }))

// Property 1: resolveRound always returns a valid CoinSide
fc.assert(fc.property(
  fc.dictionary(fc.string(), coinPickArb),
  (picks) => {
    const result = CoinTossPlugin.resolveRound(picks)
    return result.outcome === "HEADS" || result.outcome === "TAILS"
  }
))

// Property 2: scoreRound only awards 0 or 1 per player
fc.assert(fc.property(
  fc.dictionary(fc.string(), coinPickArb),
  coinSideArb.map(outcome => ({ outcome, flippedAt: Date.now() })),
  fc.array(fc.record({ id: fc.string(), connected: fc.boolean(), score: fc.nat() })),
  (picks, result, players) => {
    const scores = CoinTossPlugin.scoreRound(picks, result, players as Player[])
    return Object.values(scores).every(delta => delta === 0 || delta === 1)
  }
))

// Property 3: validatePick accepts only HEADS or TAILS
fc.assert(fc.property(
  fc.anything(),
  (pick) => {
    const valid = CoinTossPlugin.validatePick(pick)
    if (valid) {
      return (pick as any).side === "HEADS" || (pick as any).side === "TAILS"
    }
    return true  // invalid picks just return false — always acceptable
  }
))

// Property 4: correct pickers always score 1, incorrect always score 0
fc.assert(fc.property(
  coinSideArb,
  coinSideArb,
  fc.string(),
  (pickedSide, outcome, playerId) => {
    const picks = { [playerId]: { side: pickedSide } }
    const result = { outcome, flippedAt: Date.now() }
    const players = [{ id: playerId, connected: true, score: 0, name: "P", role: "player" as const }]
    const scores = CoinTossPlugin.scoreRound(picks, result, players)
    const expected = pickedSide === outcome ? 1 : 0
    return scores[playerId] === expected
  }
))
```

---

## Error Cases (Coin Toss Specific)

| Condition | Server Response | Notes |
|---|---|---|
| Pick value is not `"HEADS"` or `"TAILS"` | `ERROR { INVALID_PICK }` | e.g. `"EDGE"`, `null`, `42` all rejected |
| Pick submitted after deadline | `ERROR { DEADLINE_PASSED }` | Standard core error; no coin-toss-specific behaviour |
| Pick submitted twice in same round | Second pick silently ignored (first pick is immutable once ACK'd) | Core pick immutability rule |

---

## Mobile Layout Notes

- Heads and Tails buttons are large tap targets (min 64px height), full-width on mobile
- Coin animation is centered, sized to 40vmin so it fits portrait and landscape
- Result display stacks vertically: outcome label → winner list → score deltas
- Leaderboard slides up from the bottom as a bottom sheet on mobile

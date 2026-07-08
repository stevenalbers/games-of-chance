import { describe, it, expect } from "vitest"
import { coinTossPlugin } from "./CoinTossPlugin.js"
import type { Player } from "@games-of-chance/shared"
import type { CoinTossPick, CoinTossResult } from "@games-of-chance/shared"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makePlayer(id: string, connected = true): Player {
  return { id, name: `Player ${id}`, role: "player", connected }
}

// ---------------------------------------------------------------------------
// validatePick
// ---------------------------------------------------------------------------

describe("CoinTossPlugin.validatePick", () => {
  it("accepts { side: 'HEADS' }", () => {
    expect(coinTossPlugin.validatePick({ side: "HEADS" })).toBe(true)
  })

  it("accepts { side: 'TAILS' }", () => {
    expect(coinTossPlugin.validatePick({ side: "TAILS" })).toBe(true)
  })

  it("rejects null", () => {
    expect(coinTossPlugin.validatePick(null)).toBe(false)
  })

  it("rejects a plain string", () => {
    expect(coinTossPlugin.validatePick("HEADS")).toBe(false)
  })

  it("rejects an object with an invalid side", () => {
    expect(coinTossPlugin.validatePick({ side: "EDGE" })).toBe(false)
  })

  it("rejects an object missing the side property", () => {
    expect(coinTossPlugin.validatePick({})).toBe(false)
  })

  it("rejects undefined", () => {
    expect(coinTossPlugin.validatePick(undefined)).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// resolveRound
// ---------------------------------------------------------------------------

describe("CoinTossPlugin.resolveRound", () => {
  it("returns a result with outcome HEADS or TAILS", () => {
    const result = coinTossPlugin.resolveRound({})
    expect(["HEADS", "TAILS"]).toContain(result.outcome)
  })

  it("sets flippedAt to a recent timestamp", () => {
    const before = Date.now()
    const result = coinTossPlugin.resolveRound({})
    const after = Date.now()
    expect(result.flippedAt).toBeGreaterThanOrEqual(before)
    expect(result.flippedAt).toBeLessThanOrEqual(after)
  })

  it("outcome is independent of the supplied picks", () => {
    // Run 20 times; all should return a valid CoinSide regardless of picks shape
    for (let i = 0; i < 20; i++) {
      const result = coinTossPlugin.resolveRound({
        p1: { side: "HEADS" },
        p2: { side: "TAILS" },
      } as Record<string, CoinTossPick>)
      expect(["HEADS", "TAILS"]).toContain(result.outcome)
    }
  })
})

// ---------------------------------------------------------------------------
// scoreRound
// ---------------------------------------------------------------------------

describe("CoinTossPlugin.scoreRound", () => {
  it("awards 1 to a player whose pick matches the outcome", () => {
    const players = [makePlayer("p1")]
    const picks: Record<string, CoinTossPick> = { p1: { side: "HEADS" } }
    const result: CoinTossResult = { outcome: "HEADS", flippedAt: Date.now() }

    const scores = coinTossPlugin.scoreRound(picks, result, players)
    expect(scores["p1"]).toBe(1)
  })

  it("awards 0 to a player whose pick does not match the outcome", () => {
    const players = [makePlayer("p1")]
    const picks: Record<string, CoinTossPick> = { p1: { side: "TAILS" } }
    const result: CoinTossResult = { outcome: "HEADS", flippedAt: Date.now() }

    const scores = coinTossPlugin.scoreRound(picks, result, players)
    expect(scores["p1"]).toBe(0)
  })

  it("awards 0 to a player who did not submit a pick", () => {
    const players = [makePlayer("p1")]
    const picks: Record<string, CoinTossPick> = {}
    const result: CoinTossResult = { outcome: "HEADS", flippedAt: Date.now() }

    const scores = coinTossPlugin.scoreRound(picks, result, players)
    expect(scores["p1"]).toBe(0)
  })

  it("skips disconnected players entirely", () => {
    const players = [makePlayer("p1", false)]
    const picks: Record<string, CoinTossPick> = { p1: { side: "HEADS" } }
    const result: CoinTossResult = { outcome: "HEADS", flippedAt: Date.now() }

    const scores = coinTossPlugin.scoreRound(picks, result, players)
    expect(scores["p1"]).toBeUndefined()
  })

  it("handles a mix of correct, incorrect, and missing picks", () => {
    const players = [makePlayer("winner"), makePlayer("loser"), makePlayer("absent")]
    const picks: Record<string, CoinTossPick> = {
      winner: { side: "TAILS" },
      loser: { side: "HEADS" },
      // absent has no pick
    }
    const result: CoinTossResult = { outcome: "TAILS", flippedAt: Date.now() }

    const scores = coinTossPlugin.scoreRound(picks, result, players)
    expect(scores["winner"]).toBe(1)
    expect(scores["loser"]).toBe(0)
    expect(scores["absent"]).toBe(0)
  })
})

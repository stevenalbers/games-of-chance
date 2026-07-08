import { describe, it, expect, beforeEach } from "vitest"
import { GameRegistry } from "./GameRegistry.js"
import type { GamePlugin, Player, GameLeaderboardEntry } from "@games-of-chance/shared"

// Minimal stub plugin for testing the registry
function makeStubPlugin(gameType: string): GamePlugin {
  return {
    gameType,
    pickWindowMs: 5_000,
    validatePick: (pick: unknown): pick is unknown => pick !== null,
    resolveRound: (_picks: Record<string, unknown>) => ({}),
    scoreRound: (
      _picks: Record<string, unknown>,
      _result: unknown,
      _players: Player[]
    ): Record<string, number> => ({}),
    computeGameLeaderboard: (
      _players: Player[],
      _gameScores: Record<string, number>
    ): GameLeaderboardEntry[] => [],
  }
}

describe("GameRegistry", () => {
  let registry: GameRegistry

  beforeEach(() => {
    registry = new GameRegistry()
  })

  it("registers a plugin and looks it up by gameType", () => {
    const plugin = makeStubPlugin("test-game")
    registry.register(plugin)

    const found = registry.lookup("test-game")
    expect(found).toBe(plugin)
  })

  it("throws for an unknown gameType", () => {
    expect(() => registry.lookup("does-not-exist")).toThrowError(
      "Unknown gameType: does-not-exist"
    )
  })

  it("list() returns the keys of all registered plugins", () => {
    expect(registry.list()).toEqual([])

    registry.register(makeStubPlugin("game-a"))
    registry.register(makeStubPlugin("game-b"))

    expect(registry.list()).toEqual(["game-a", "game-b"])
  })

  it("overwrites an existing plugin when registered under the same gameType", () => {
    const first = makeStubPlugin("dupe-game")
    const second = makeStubPlugin("dupe-game")
    registry.register(first)
    registry.register(second)

    expect(registry.lookup("dupe-game")).toBe(second)
    expect(registry.list()).toHaveLength(1)
  })
})

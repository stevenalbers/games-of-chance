// packages/server/src/games/coin-toss/CoinTossPlugin.ts
// Requirements: 2.5, 9.2, 9.3, 9.5, 16.6

import type { GamePlugin, Player, GameLeaderboardEntry } from "@games-of-chance/shared"
import type { CoinSide, CoinTossPick, CoinTossResult } from "@games-of-chance/shared"
import { registry } from "../GameRegistry.js"

export const coinTossPlugin: GamePlugin<CoinTossPick, CoinTossResult> = {
  gameType: "coin-toss",

  pickWindowMs: 10_000,

  validatePick(pick: unknown): pick is CoinTossPick {
    return (
      typeof pick === "object" &&
      pick !== null &&
      "side" in pick &&
      ((pick as { side: unknown }).side === "HEADS" ||
        (pick as { side: unknown }).side === "TAILS")
    )
  },

  resolveRound(_picks: Record<string, CoinTossPick>): CoinTossResult {
    // Outcome is independent of picks — fair coin, server-side randomness (Req 9.3)
    const outcome: CoinSide = Math.random() < 0.5 ? "HEADS" : "TAILS"
    return { outcome, flippedAt: Date.now() }
  },

  scoreRound(
    picks: Record<string, CoinTossPick>,
    result: CoinTossResult,
    players: Player[]
  ): Record<string, number> {
    // Award 1 to connected players whose pick matches outcome, 0 to all others (Req 9.5)
    const scores: Record<string, number> = {}
    for (const player of players) {
      if (!player.connected) continue
      const pick = picks[player.id]
      scores[player.id] = pick?.side === result.outcome ? 1 : 0
    }
    return scores
  },

  computeGameLeaderboard(
    players: Player[],
    gameScores: Record<string, number>
  ): GameLeaderboardEntry[] {
    // Only connected players are included (Req 16.6, 11.4)
    const connected = players.filter((p) => p.connected)

    // Sort descending by score
    const sorted = connected.slice().sort((a, b) => {
      const scoreA = gameScores[a.id] ?? 0
      const scoreB = gameScores[b.id] ?? 0
      return scoreB - scoreA
    })

    // Dense ranking: tied players get equal rank, 1-indexed (Req 11.3)
    const entries: GameLeaderboardEntry[] = []
    let currentRank = 1
    for (let i = 0; i < sorted.length; i++) {
      const player = sorted[i]!
      if (i > 0) {
        const prevPlayer = sorted[i - 1]!
        const prevScore = gameScores[prevPlayer.id] ?? 0
        const currScore = gameScores[player.id] ?? 0
        if (currScore < prevScore) {
          currentRank = i + 1
        }
      }
      entries.push({
        playerId: player.id,
        playerName: player.name,
        score: gameScores[player.id] ?? 0,
        rank: currentRank,
      })
    }

    return entries
  },
}

// Auto-register on import (Req 2.5)
registry.register(coinTossPlugin)

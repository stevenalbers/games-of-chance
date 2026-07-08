// packages/shared/src/GamePlugin.ts
// Requirement 1.2: GamePlugin interface lives in the shared package so both
// server plugins and client-side introspection can depend on the same contract.

import type { GameType, Player, GameLeaderboardEntry } from "./types.js"

export interface GamePlugin<TPick = unknown, TResult = unknown> {
  gameType: GameType

  /** Validate a player's pick before accepting it */
  validatePick(pick: unknown): pick is TPick

  /** Compute the round result server-side */
  resolveRound(picks: Record<string, TPick>): TResult

  /**
   * Determine which players scored this round and by how much.
   * Returns a map of playerId → game-score points earned this round.
   */
  scoreRound(
    picks: Record<string, TPick>,
    result: TResult,
    players: Player[]
  ): Record<string, number>

  /**
   * Produce the final ranked game leaderboard.
   * Called after each round and when a game ends.
   * Tiebreaker logic is plugin-defined.
   * Requirement 16.4: only connected players are included.
   */
  computeGameLeaderboard(
    players: Player[],
    gameScores: Record<string, number>
  ): GameLeaderboardEntry[]

  /** How long the pick window stays open (ms) */
  pickWindowMs: number
}

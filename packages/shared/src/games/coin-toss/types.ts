// Coin Toss game-specific types

export type CoinSide = "HEADS" | "TAILS"

export interface CoinTossPick {
  side: CoinSide
}

export interface CoinTossResult {
  outcome: CoinSide
  flippedAt: number
}

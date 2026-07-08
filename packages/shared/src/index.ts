// packages/shared/src/index.ts — public surface of @games-of-chance/shared

export type {
  GameType,
  RoomConfig,
  Player,
  RoundPhase,
  RoundState,
  GameLeaderboardEntry,
  SessionLeaderboardEntry,
  RoomState,
  ClientMessage,
  ServerMessage,
} from "./types.js"

export type { GamePlugin } from "./GamePlugin.js"

export type { CoinSide, CoinTossPick, CoinTossResult } from "./games/coin-toss/types.js"

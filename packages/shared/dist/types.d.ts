export type GameType = string;
export interface RoomConfig {
    roomId: string;
    gameType: GameType;
    maxPlayers: number;
    autoMode: boolean;
    autoRoundIntervalMs: number;
    /** index 0 = 1st place points, index 1 = 2nd, etc.
     *  default: [10, 5, 3, 1, 1, 1, 1, 0, 0, 0] */
    placementPoints: number[];
}
export interface Player {
    id: string;
    name: string;
    role: "host" | "player";
    connected: boolean;
}
export type RoundPhase = "LOBBY" | "PICKING" | "RESOLVING" | "RESULT" | "BETWEEN_ROUNDS";
export interface RoundState {
    phase: RoundPhase;
    roundNumber: number;
    pickDeadlineMs: number | null;
    picks: Record<string, unknown>;
    result: unknown | null;
    resolvedAt: number | null;
}
export interface GameLeaderboardEntry {
    playerId: string;
    playerName: string;
    score: number;
    rank: number;
}
export interface SessionLeaderboardEntry {
    playerId: string;
    playerName: string;
    sessionPoints: number;
    gamesPlayed: number;
    rank: number;
}
export interface RoomState {
    room: RoomConfig;
    players: Player[];
    round: RoundState;
    gameLeaderboard: GameLeaderboardEntry[];
    sessionLeaderboard: SessionLeaderboardEntry[];
}
export type ClientMessage = {
    type: "JOIN";
    payload: {
        name: string;
        role: "host" | "player";
    };
} | {
    type: "SUBMIT_PICK";
    payload: {
        pick: unknown;
    };
} | {
    type: "START_ROUND";
    payload?: never;
} | {
    type: "SET_AUTO_MODE";
    payload: {
        enabled: boolean;
        intervalMs: number;
    };
} | {
    type: "KICK_PLAYER";
    payload: {
        playerId: string;
    };
};
export type ServerMessage = {
    type: "STATE_SYNC";
    payload: RoomState;
} | {
    type: "PICK_ACK";
    payload: {
        playerId: string;
    };
} | {
    type: "ERROR";
    payload: {
        code: string;
        message: string;
    };
};
//# sourceMappingURL=types.d.ts.map
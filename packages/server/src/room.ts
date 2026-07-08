// packages/server/src/room.ts — PartyKit GameRoom server entry point
// Requirements: 2.5, 5.1, 16.5

import type * as Party from "partykit/server"
import type {
  RoomConfig,
  Player,
  RoundState,
  GameLeaderboardEntry,
  SessionLeaderboardEntry,
  RoomState,
  ServerMessage,
  ClientMessage,
} from "@games-of-chance/shared"
import { registry } from "./games/GameRegistry.js"

// ---------------------------------------------------------------------------
// Server-side in-memory state (not serialized to clients directly)
// ---------------------------------------------------------------------------

interface LiveRoomState {
  config: RoomConfig
  players: Record<string, Player>
  round: RoundState

  // Game-scoped: reset each game
  gameScores: Record<string, number>
  gameLeaderboard: GameLeaderboardEntry[]

  // Session-scoped: accumulates across games (stubbed for MVP — Req H deferred)
  sessionScores: Record<string, number>
  sessionGamesPlayed: Record<string, number>
  sessionLeaderboard: SessionLeaderboardEntry[]
}

// ---------------------------------------------------------------------------
// GameRoom
// ---------------------------------------------------------------------------

export default class GameRoom implements Party.Server {
  readonly party: Party.Room

  state: LiveRoomState

  constructor(party: Party.Room) {
    this.party = party

    const defaultConfig: RoomConfig = {
      roomId: party.id,
      gameType: "coin-toss",
      maxPlayers: 10,
      autoMode: false,
      autoRoundIntervalMs: 10_000,
      placementPoints: [10, 5, 3, 1, 1, 1, 1, 0, 0, 0],
    }

    const defaultRound: RoundState = {
      phase: "LOBBY",
      roundNumber: 0,
      pickDeadlineMs: null,
      picks: {},
      result: null,
      resolvedAt: null,
    }

    this.state = {
      config: defaultConfig,
      players: {},
      round: defaultRound,
      gameScores: {},
      gameLeaderboard: [],
      sessionScores: {},
      sessionGamesPlayed: {},
      sessionLeaderboard: [],
    }
  }

  // -------------------------------------------------------------------------
  // onStart — called once when the room worker starts (Req 5.1, 2.5)
  // -------------------------------------------------------------------------

  async onStart() {
    // Import CoinTossPlugin to trigger auto-registration with registry (Req 2.5)
    await import("./games/coin-toss/CoinTossPlugin.js")

    // Stub: try to load persisted config from storage, log and continue if empty (Req 16.5)
    try {
      const stored = await this.party.storage.get<Partial<RoomConfig>>("config")
      if (stored) {
        this.state.config = { ...this.state.config, ...stored }
        console.log("[GameRoom] Loaded persisted config from storage:", stored)
      } else {
        console.log("[GameRoom] No persisted config found, using defaults")
      }
    } catch (e) {
      console.log("[GameRoom] Error loading persisted config, using defaults:", e)
    }

    console.log(
      "[GameRoom] Started room",
      this.party.id,
      "| registered games:",
      registry.list(),
    )
  }

  // -------------------------------------------------------------------------
  // onConnect — send full STATE_SYNC to the newly connected client (Req 3.4, 4.3, 15.3)
  // -------------------------------------------------------------------------

  async onConnect(connection: Party.Connection) {
    this.sendState(connection)
  }

  // -------------------------------------------------------------------------
  // onClose — mark player disconnected; handle host promotion and round unblocking
  // Requirements: 3.5, 4.3, 8.7, 13.3
  // -------------------------------------------------------------------------

  async onClose(connection: Party.Connection) {
    const player = this.state.players[connection.id]
    if (!player) return

    player.connected = false

    // Host promotion: if the host disconnects, start a 60-second timer
    // to promote the next connected player (Req 3.5)
    if (player.role === "host") {
      const hostId = connection.id
      setTimeout(() => {
        const stillDisconnected = this.state.players[hostId]
        if (stillDisconnected && !stillDisconnected.connected) {
          const nextHost = Object.values(this.state.players).find(
            (p) => p.connected && p.role !== "host",
          )
          if (nextHost) {
            nextHost.role = "host"
            this.broadcastState()
          }
        }
      }, 60_000)
    }

    // Check if this disconnection unblocks round resolution:
    // if all remaining connected players have already picked, resolve immediately (Req 8.7)
    if (this.state.round.phase === "PICKING") {
      const connectedPlayers = Object.values(this.state.players).filter((p) => p.connected)
      const allPicked =
        connectedPlayers.length > 0 &&
        connectedPlayers.every((p) => this.state.round.picks[p.id] !== undefined)
      if (allPicked) {
        this.scheduleResolve(0)
      }
    }

    this.broadcastState()
  }

  // -------------------------------------------------------------------------
  // onMessage — parse incoming client message and dispatch (Req 4.1, 4.2)
  // -------------------------------------------------------------------------

  async onMessage(message: string, sender: Party.Connection) {
    let msg: ClientMessage
    try {
      msg = JSON.parse(message) as ClientMessage
    } catch {
      return // ignore malformed messages
    }
    await this.handleMessage(sender, msg)
  }

  // -------------------------------------------------------------------------
  // handleMessage — switch on message type
  // -------------------------------------------------------------------------

  private async handleMessage(connection: Party.Connection, msg: ClientMessage) {
    switch (msg.type) {
      case "JOIN":
        this.handleJoin(connection, msg.payload)
        break
      case "START_ROUND":
        this.handleStartRound(connection)
        break
      case "SUBMIT_PICK":
        await this.handleSubmitPick(connection, msg.payload)
        break
      default:
        // Other message types handled in their respective tasks
        break
    }
  }

  // -------------------------------------------------------------------------
  // handleJoin — enforce maxPlayers, assign role, add player (Req 2.5, 3.1–3.3, 4.1–4.2, 5.2)
  // -------------------------------------------------------------------------

  private handleJoin(
    connection: Party.Connection,
    payload: { name: string; role: "host" | "player" },
  ) {
    // Check maxPlayers limit (only count connected players)
    const connectedCount = Object.values(this.state.players).filter((p) => p.connected).length
    if (connectedCount >= this.state.config.maxPlayers) {
      this.sendError(connection, "ROOM_FULL", "Room is full")
      return
    }

    // Determine actual role: host only if no host exists and role is "host"
    const hasHost = Object.values(this.state.players).some(
      (p) => p.connected && p.role === "host",
    )
    const role: "host" | "player" =
      !hasHost && payload.role === "host" ? "host" : "player"

    // Add or update player
    this.state.players[connection.id] = {
      id: connection.id,
      name: payload.name,
      role,
      connected: true,
    }

    this.broadcastState()
  }

  // -------------------------------------------------------------------------
  // handleStartRound — validate host authority and phase, then begin round
  // Requirements: 6.1, 6.2, 6.3, 6.4, 12.2, 12.3
  // -------------------------------------------------------------------------

  private handleStartRound(connection: Party.Connection) {
    const player = this.state.players[connection.id]

    // Guard: only host may start a round (Req 6.3)
    if (!player || player.role !== "host") {
      this.sendError(connection, "NOT_HOST", "Only the host can start a round")
      return
    }

    // Guard: round can only be started from LOBBY or RESULT phase (Req 6.1)
    const phase = this.state.round.phase
    if (phase !== "LOBBY" && phase !== "RESULT") {
      this.sendError(connection, "WRONG_PHASE", "Cannot start round from current phase")
      return
    }

    this.beginRound()
  }

  // -------------------------------------------------------------------------
  // beginRound — transition to PICKING, arm deadline, broadcast, schedule resolve
  // Requirements: 6.2, 6.4, 12.2, 12.3
  // -------------------------------------------------------------------------

  private beginRound() {
    const plugin = registry.lookup(this.state.config.gameType)
    const now = Date.now()

    this.state.round = {
      phase: "PICKING",
      roundNumber: this.state.round.roundNumber + 1,
      pickDeadlineMs: now + plugin.pickWindowMs,
      picks: {},
      result: null,
      resolvedAt: null,
    }

    this.broadcastState()

    // Schedule automatic resolution after the pick window (Req 6.4, 12.2)
    this.scheduleResolve(plugin.pickWindowMs)
  }

  // -------------------------------------------------------------------------
  // handleSubmitPick — process a player's pick submission
  // Requirements: 7.2, 7.3, 8.3, 8.5, 8.6, 8.7
  // -------------------------------------------------------------------------

  private async handleSubmitPick(
    connection: Party.Connection,
    payload: { pick: unknown },
  ) {
    // Phase guard (Req 8.3)
    if (this.state.round.phase !== "PICKING") {
      this.sendError(connection, "WRONG_PHASE", "Not in PICKING phase")
      return
    }

    // Deadline guard (Req 7.3)
    const deadline = this.state.round.pickDeadlineMs
    if (deadline !== null && Date.now() > deadline) {
      this.sendError(connection, "DEADLINE_PASSED", "Pick window has closed")
      return
    }

    // Pick immutability: silently ignore if already picked (Req 8.5)
    if (this.state.round.picks[connection.id] !== undefined) {
      return
    }

    // Validate pick via plugin (Req 8.6)
    const plugin = registry.lookup(this.state.config.gameType)
    if (!plugin.validatePick(payload.pick)) {
      this.sendError(connection, "INVALID_PICK", "Invalid pick value")
      return
    }

    // Record pick and send ACK (Req 7.2)
    this.state.round.picks[connection.id] = payload.pick
    this.sendPickAck(connection)

    // Check if all connected players have submitted (Req 8.7)
    const connectedPlayers = Object.values(this.state.players).filter((p) => p.connected)
    const allPicked =
      connectedPlayers.length > 0 &&
      connectedPlayers.every((p) => this.state.round.picks[p.id] !== undefined)

    if (allPicked) {
      this.scheduleResolve(0)
    }
  }

  // -------------------------------------------------------------------------
  // broadcastState — serialize RoomState and broadcast to all connections (Req 4.2, 4.3)
  // -------------------------------------------------------------------------

  broadcastState() {
    const msg: ServerMessage = { type: "STATE_SYNC", payload: this.buildRoomState() }
    this.party.broadcast(JSON.stringify(msg))
  }

  // -------------------------------------------------------------------------
  // sendState — send STATE_SYNC to a single connection
  // -------------------------------------------------------------------------

  private sendState(connection: Party.Connection) {
    const msg: ServerMessage = { type: "STATE_SYNC", payload: this.buildRoomState() }
    connection.send(JSON.stringify(msg))
  }

  // -------------------------------------------------------------------------
  // buildRoomState — convert LiveRoomState to the public RoomState shape
  // -------------------------------------------------------------------------

  private buildRoomState(): RoomState {
    return {
      room: this.state.config,
      players: Object.values(this.state.players),
      round: this.state.round,
      gameLeaderboard: this.state.gameLeaderboard,
      sessionLeaderboard: this.state.sessionLeaderboard,
    }
  }

  // -------------------------------------------------------------------------
  // sendPickAck — send PICK_ACK to a single connection (used by SUBMIT_PICK handler)
  // -------------------------------------------------------------------------

  private sendPickAck(connection: Party.Connection) {
    const msg: ServerMessage = { type: "PICK_ACK", payload: { playerId: connection.id } }
    connection.send(JSON.stringify(msg))
  }

  // -------------------------------------------------------------------------
  // sendError — send an ERROR message to a single connection
  // -------------------------------------------------------------------------

  private sendError(connection: Party.Connection, code: string, message: string) {
    const msg: ServerMessage = { type: "ERROR", payload: { code, message } }
    connection.send(JSON.stringify(msg))
  }

  // -------------------------------------------------------------------------
  // scheduleResolve — schedule round resolution after a delay
  // -------------------------------------------------------------------------

  private scheduleResolve(delayMs: number) {
    setTimeout(() => {
      void this.resolveRound()
    }, delayMs)
  }

  // -------------------------------------------------------------------------
  // resolveRound — resolve picks, score the round, update leaderboard
  // Requirements: 9.1, 9.2, 9.4, 9.5, 10.1, 10.2, 11.1, 11.2, 11.3, 11.4
  // -------------------------------------------------------------------------

  private async resolveRound() {
    // Idempotency guard (Req 9.6)
    if (this.state.round.phase !== "PICKING") return

    // Transition to RESOLVING and broadcast (Req 9.1)
    this.state.round = { ...this.state.round, phase: "RESOLVING" }
    this.broadcastState()

    // Resolve the round via plugin (Req 9.2, 9.3)
    const plugin = registry.lookup(this.state.config.gameType)
    const picks = this.state.round.picks as Record<string, never>
    const result = plugin.resolveRound(picks)

    // Score the round (Req 9.4, 9.5)
    const players = Object.values(this.state.players)
    const deltas = plugin.scoreRound(picks, result, players)

    // Accumulate deltas into gameScores (Req 11.1 — scores never decrease)
    for (const [playerId, delta] of Object.entries(deltas)) {
      this.state.gameScores[playerId] = (this.state.gameScores[playerId] ?? 0) + delta
    }

    // Transition to RESULT with result and resolvedAt (Req 10.1)
    this.state.round = {
      ...this.state.round,
      phase: "RESULT",
      result,
      resolvedAt: Date.now(),
    }

    // Compute and store updated leaderboard (Req 11.2, 11.3, 11.4)
    this.state.gameLeaderboard = plugin.computeGameLeaderboard(
      Object.values(this.state.players),
      this.state.gameScores,
    )

    // Broadcast final RESULT state to all clients (Req 10.1, 10.2)
    this.broadcastState()
  }
}

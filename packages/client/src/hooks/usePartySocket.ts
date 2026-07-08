// packages/client/src/hooks/usePartySocket.ts
import { useEffect, useRef } from 'react'
import PartySocket from 'partysocket'
import { useGameStore } from '../store/useGameStore'
import type { ServerMessage } from '@games-of-chance/shared'

const PARTYKIT_HOST = import.meta.env.VITE_PARTYKIT_HOST ?? 'localhost:1999'

/**
 * Manages a PartySocket connection whose lifecycle is tied to the Zustand
 * store's `connectionStatus` field.
 *
 * - When `connectionStatus` transitions to `"connecting"` (via `store.connect()`),
 *   this hook creates a new `PartySocket` instance.
 * - Incoming server messages are dispatched to the store (`STATE_SYNC`,
 *   `PICK_ACK`, `ERROR`).
 * - Socket open / close / error events update `connectionStatus` in the store.
 * - The `send` function is registered with the store so `submitPick` and
 *   `startRound` can dispatch outgoing `ClientMessage` payloads.
 *
 * Requirements: 13.1, 13.2, 13.3, 13.6
 */
export function usePartySocket() {
  const roomId = useGameStore(s => s.roomId)
  const playerName = useGameStore(s => s.playerName)
  const role = useGameStore(s => s.role)
  const connectionStatus = useGameStore(s => s.connectionStatus)

  const _setConnectionStatus = useGameStore(s => s._setConnectionStatus)
  const _setRoomState = useGameStore(s => s._setRoomState)
  const _setPlayerId = useGameStore(s => s._setPlayerId)
  const _setSendFn = useGameStore(s => s._setSendFn)

  const socketRef = useRef<PartySocket | null>(null)

  useEffect(() => {
    // Only connect when store.connect() was called (status transitions to "connecting")
    // and all required connection parameters are present.
    if (connectionStatus !== 'connecting' || !roomId || !playerName || !role) return

    // Close any stale socket from a previous session before creating a new one.
    if (socketRef.current) {
      socketRef.current.close()
      socketRef.current = null
    }

    // PartySocket wraps ReconnectingWebSocket which provides exponential
    // backoff reconnection natively (initial: 500 ms, doubling, capped at
    // 30 000 ms) — satisfying Requirement 13.2 without extra configuration.
    const socket = new PartySocket({
      host: PARTYKIT_HOST,
      room: roomId,
    })

    socketRef.current = socket

    // `socket.id` is a stable client-generated ID available immediately after
    // construction. Seed the store with it; the server may confirm or replace
    // it via PICK_ACK payloads.
    _setPlayerId(socket.id)

    // Register the send function so store actions (submitPick, startRound,
    // setAutoMode) can dispatch outgoing messages without a direct socket ref.
    _setSendFn((msg: string) => socket.send(msg))

    // --- Socket lifecycle events ---

    socket.addEventListener('open', () => {
      _setConnectionStatus('connected')

      // Send JOIN immediately after the connection is established so the
      // server can register this player in the room.
      const joinMsg = JSON.stringify({
        type: 'JOIN',
        payload: { name: playerName, role },
      })
      socket.send(joinMsg)
    })

    socket.addEventListener('close', () => {
      _setConnectionStatus('disconnected')
    })

    socket.addEventListener('error', () => {
      _setConnectionStatus('error')
    })

    // --- Incoming server message handler ---

    socket.addEventListener('message', (event: MessageEvent) => {
      let msg: ServerMessage
      try {
        msg = JSON.parse(event.data as string) as ServerMessage
      } catch {
        // Ignore malformed frames
        return
      }

      switch (msg.type) {
        case 'STATE_SYNC':
          // Full room state snapshot — replace store's roomState entirely.
          _setRoomState(msg.payload)
          break

        case 'PICK_ACK':
          // Server confirmed the pick and echoes back the authoritative
          // playerId it assigned to this connection.
          _setPlayerId(msg.payload.playerId)
          break

        case 'ERROR':
          // Surface server errors to the console; UI components can derive
          // error display from roomState or a future error slice in the store.
          console.error(
            '[usePartySocket] Server error:',
            msg.payload.code,
            msg.payload.message,
          )
          break
      }
    })

    // Cleanup: close the socket when the component unmounts or the effect
    // re-runs (e.g. the user navigates away or reconnects with new params).
    return () => {
      socket.close()
      socketRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // `_setConnectionStatus`, `_setRoomState`, `_setPlayerId`, `_setSendFn`
    // are stable Zustand setters — intentionally omitted to avoid re-creating
    // the socket on every render. The meaningful dependencies are the values
    // that identify the target room and trigger a new connection.
  }, [connectionStatus, roomId, playerName, role]) // eslint-disable-line react-hooks/exhaustive-deps

  return { socket: socketRef.current }
}

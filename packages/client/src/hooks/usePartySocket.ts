// packages/client/src/hooks/usePartySocket.ts
import { useEffect, useRef } from 'react'
import PartySocket from 'partysocket'
import { useGameStore } from '../store/useGameStore'
import type { ServerMessage } from '@games-of-chance/shared'

const PARTYKIT_HOST = import.meta.env.VITE_PARTYKIT_HOST ?? 'localhost:1999'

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
    // Only initiate a new connection when explicitly triggered via store.connect()
    // Do NOT re-run when connectionStatus changes to 'connected'/'disconnected' —
    // that would tear down the socket we just created.
    if (connectionStatus !== 'connecting' || !roomId || !playerName || !role) return

    // If a socket already exists, close it before opening a new one
    if (socketRef.current) {
      socketRef.current.close()
      socketRef.current = null
    }

    const socket = new PartySocket({
      host: PARTYKIT_HOST,
      room: roomId,
    })

    socketRef.current = socket
    _setPlayerId(socket.id)
    _setSendFn((msg: string) => socket.send(msg))

    socket.addEventListener('open', () => {
      _setConnectionStatus('connected')
      socket.send(JSON.stringify({
        type: 'JOIN',
        payload: { name: playerName, role },
      }))
    })

    socket.addEventListener('close', () => {
      // Only mark disconnected if this is still the active socket
      if (socketRef.current === socket) {
        _setConnectionStatus('disconnected')
      }
    })

    socket.addEventListener('error', () => {
      if (socketRef.current === socket) {
        _setConnectionStatus('error')
      }
    })

    socket.addEventListener('message', (event: MessageEvent) => {
      let msg: ServerMessage
      try {
        msg = JSON.parse(event.data as string) as ServerMessage
      } catch {
        return
      }

      switch (msg.type) {
        case 'STATE_SYNC':
          _setRoomState(msg.payload)
          break
        case 'PICK_ACK':
          _setPlayerId(msg.payload.playerId)
          break
        case 'ERROR':
          console.error('[usePartySocket] Server error:', msg.payload.code, msg.payload.message)
          break
      }
    })

    // Cleanup only on unmount — NOT on every connectionStatus change
    return () => {
      socket.close()
      socketRef.current = null
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, playerName, role]) // intentionally excludes connectionStatus

  return { socket: socketRef.current }
}

// packages/client/src/store/useGameStore.ts
import { create } from 'zustand'
import type { RoomState } from '@games-of-chance/shared'

interface ClientStore {
  // State
  roomId: string | null
  playerId: string | null
  playerName: string | null
  role: 'host' | 'player' | null
  connectionStatus: 'connecting' | 'connected' | 'disconnected' | 'error'
  roomState: RoomState | null

  // Internal: reference to send function from the socket hook
  _sendFn: ((msg: string) => void) | null

  // Public actions
  connect: (roomId: string, name: string, role: 'host' | 'player') => void
  submitPick: (pick: unknown) => void
  startRound: () => void
  setAutoMode: (enabled: boolean, intervalMs: number) => void

  // Internal actions used by usePartySocket hook
  _setConnectionStatus: (status: 'connecting' | 'connected' | 'disconnected' | 'error') => void
  _setRoomState: (state: RoomState) => void
  _setPlayerId: (id: string) => void
  _setSendFn: (fn: (msg: string) => void) => void
}

export const useGameStore = create<ClientStore>((set, get) => ({
  // Initial state
  roomId: null,
  playerId: null,
  playerName: null,
  role: null,
  connectionStatus: 'disconnected',
  roomState: null,
  _sendFn: null,

  // Public actions

  /**
   * Store connection intent — sets roomId, playerName, role, and transitions
   * connectionStatus to "connecting". Actual socket creation is handled by
   * the usePartySocket hook, which reads these values from the store.
   */
  connect: (roomId, name, role) => {
    set({
      roomId,
      playerName: name,
      role,
      connectionStatus: 'connecting',
      // Reset transient state from any previous session
      playerId: null,
      roomState: null,
    })
  },

  /**
   * Send a SUBMIT_PICK message via the active socket connection.
   */
  submitPick: (pick) => {
    const { _sendFn } = get()
    if (!_sendFn) return
    _sendFn(JSON.stringify({ type: 'SUBMIT_PICK', payload: { pick } }))
  },

  /**
   * Send a START_ROUND message via the active socket connection.
   * Only meaningful when the caller is the room host.
   */
  startRound: () => {
    const { _sendFn } = get()
    if (!_sendFn) return
    _sendFn(JSON.stringify({ type: 'START_ROUND' }))
  },

  /**
   * Stub — sends SET_AUTO_MODE to the server.
   * Auto-mode logic is deferred to post-MVP.
   */
  setAutoMode: (enabled, intervalMs) => {
    const { _sendFn } = get()
    if (!_sendFn) return
    _sendFn(JSON.stringify({ type: 'SET_AUTO_MODE', payload: { enabled, intervalMs } }))
  },

  // Internal actions (called by usePartySocket hook)

  _setConnectionStatus: (status) => set({ connectionStatus: status }),

  _setRoomState: (state) => set({ roomState: state }),

  _setPlayerId: (id) => set({ playerId: id }),

  _setSendFn: (fn) => set({ _sendFn: fn }),
}))

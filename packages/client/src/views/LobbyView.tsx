// packages/client/src/views/LobbyView.tsx
import { useState, useCallback } from 'react'
import { useGameStore } from '../store/useGameStore'
import { ConnectionStatus } from '../components/ConnectionStatus'

export function LobbyView() {
  const roomState = useGameStore(s => s.roomState)
  const role = useGameStore(s => s.role)
  const startRound = useGameStore(s => s.startRound)
  const [copied, setCopied] = useState(false)

  if (!roomState) return null

  const { players, round, room } = roomState
  const phase = round.phase
  const canStartRound = role === 'host' && (phase === 'LOBBY' || phase === 'RESULT')
  const shareableUrl = `${window.location.origin}/${room.roomId}`

  const handleCopyLink = useCallback(async () => {
    await navigator.clipboard.writeText(shareableUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }, [shareableUrl])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">Lobby</h2>
        <ConnectionStatus />
      </div>

      {/* Room link */}
      <div className="space-y-2">
        <label className="text-sm text-gray-400">Share this link</label>
        <div className="flex gap-2">
          <input
            type="text"
            readOnly
            value={shareableUrl}
            className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm truncate"
          />
          <button
            type="button"
            onClick={handleCopyLink}
            className="bg-gray-700 hover:bg-gray-600 px-4 py-2 rounded-lg text-sm whitespace-nowrap transition-colors"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </div>

      {/* Player list */}
      <div className="space-y-2">
        <h3 className="text-sm text-gray-400">Players ({players.filter(p => p.connected).length}/{room.maxPlayers})</h3>
        <ul className="space-y-2">
          {players.map(player => (
            <li key={player.id} className="flex items-center justify-between bg-gray-800 rounded-lg px-3 py-2">
              <span className="font-medium">
                {player.name}
                {player.role === 'host' && (
                  <span className="ml-2 text-xs text-yellow-400">(host)</span>
                )}
              </span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${player.connected ? 'bg-green-900 text-green-300' : 'bg-gray-700 text-gray-400'}`}>
                {player.connected ? 'online' : 'offline'}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Start Round button — host only, LOBBY or RESULT phase */}
      {canStartRound && (
        <button
          type="button"
          onClick={startRound}
          className="w-full bg-indigo-600 hover:bg-indigo-500 py-4 rounded-xl font-bold text-lg transition-colors"
        >
          {phase === 'RESULT' ? 'Start Next Round' : 'Start Round'}
        </button>
      )}
    </div>
  )
}

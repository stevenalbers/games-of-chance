// packages/client/src/views/GameView.tsx
import { useGameStore } from '../store/useGameStore'
import { LobbyView } from './LobbyView'
import { CoinTossContainer } from '../games/coin-toss/CoinTossContainer'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { Leaderboard } from '../components/Leaderboard'

export function GameView() {
  const roomState = useGameStore(s => s.roomState)
  const connectionStatus = useGameStore(s => s.connectionStatus)

  if (connectionStatus !== 'connected' || !roomState) {
    return (
      <main className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
        <div className="text-center space-y-4">
          <ConnectionStatus />
          <p className="text-gray-400">Connecting to room…</p>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-950 text-white">
      <div className="max-w-lg mx-auto px-4 py-6 space-y-6">
        {/* Game area — coin toss UI */}
        <CoinTossContainer />

        {/* Lobby panel — player list, share URL, host controls */}
        <LobbyView />

        {/* Leaderboard */}
        <Leaderboard />
      </div>
    </main>
  )
}

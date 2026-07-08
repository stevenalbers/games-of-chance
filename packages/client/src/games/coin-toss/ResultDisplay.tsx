// packages/client/src/games/coin-toss/ResultDisplay.tsx
import { useGameStore } from '../../store/useGameStore'
import type { CoinTossResult, CoinTossPick } from '@games-of-chance/shared'

export function ResultDisplay() {
  const roomState = useGameStore(s => s.roomState)

  if (!roomState) return null

  const { round, players } = roomState
  if (round.phase !== 'RESULT' || !round.result) return null

  const result = round.result as CoinTossResult
  const picks = round.picks as Record<string, CoinTossPick>

  const isHeads = result.outcome === 'HEADS'

  return (
    <div className="flex flex-col items-center gap-6">
      {/* Outcome */}
      <div className="text-center space-y-2">
        <div className="text-6xl">{isHeads ? '🪙' : '🌙'}</div>
        <h2 className="text-4xl font-bold">{result.outcome}</h2>
        <p className="text-gray-400">Round {round.roundNumber} result</p>
      </div>

      {/* Player results — vertically stacked on mobile */}
      <div className="w-full max-w-sm space-y-2">
        <h3 className="text-sm text-gray-400 font-medium">Players</h3>
        {players
          .filter(p => p.connected)
          .map(player => {
            const pick: CoinTossPick | undefined = picks[player.id]
            const correct = pick?.side === result.outcome
            return (
              <div
                key={player.id}
                className={`flex items-center justify-between rounded-lg px-3 py-3 ${
                  correct ? 'bg-green-900/50 border border-green-700' : 'bg-gray-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{player.name}</span>
                  {pick && (
                    <span className="text-xs text-gray-400">{pick.side}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {correct && (
                    <span className="text-green-400 text-sm">✓ Correct</span>
                  )}
                  <span
                    className={`font-bold ${
                      correct ? 'text-green-400' : 'text-gray-500'
                    }`}
                  >
                    {correct ? '+1' : '+0'}
                  </span>
                </div>
              </div>
            )
          })}
      </div>
    </div>
  )
}

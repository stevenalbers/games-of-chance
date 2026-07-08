// packages/client/src/components/Leaderboard.tsx
import { useGameStore } from '../store/useGameStore'

export function Leaderboard() {
  const gameLeaderboard = useGameStore(s => s.roomState?.gameLeaderboard ?? [])

  if (gameLeaderboard.length === 0) return null

  return (
    <div className="space-y-3">
      <h3 className="font-bold text-lg">Leaderboard</h3>
      <div className="overflow-hidden rounded-xl border border-gray-700">
        <table className="w-full text-sm" aria-label="Game leaderboard">
          <thead>
            <tr className="bg-gray-800 text-gray-400">
              <th className="py-2 px-3 text-left w-10">#</th>
              <th className="py-2 px-3 text-left">Player</th>
              <th className="py-2 px-3 text-right">Score</th>
            </tr>
          </thead>
          <tbody>
            {gameLeaderboard.map((entry, i) => {
              const isFirst = entry.rank === 1
              return (
                <tr
                  key={entry.playerId}
                  className={[
                    'border-t border-gray-700',
                    isFirst ? 'bg-yellow-900/20' : i % 2 === 0 ? 'bg-gray-900' : 'bg-gray-850',
                  ].join(' ')}
                >
                  <td className="py-2 px-3 font-bold">
                    {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `${entry.rank}`}
                  </td>
                  <td className="py-2 px-3 font-medium truncate max-w-[180px]">
                    {entry.playerName}
                  </td>
                  <td className="py-2 px-3 text-right font-bold tabular-nums">
                    {entry.score}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

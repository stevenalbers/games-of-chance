// packages/client/src/games/coin-toss/CoinTossContainer.tsx
import { useState, useEffect } from 'react'
import { useGameStore } from '../../store/useGameStore'
import { PickWidget } from './PickWidget'
import { CoinFlipAnimation } from './CoinFlipAnimation'
import { ResultDisplay } from './ResultDisplay'
import type { CoinTossResult } from '@games-of-chance/shared'

export function CoinTossContainer() {
  const roomState = useGameStore(s => s.roomState)
  const [animationDone, setAnimationDone] = useState(false)

  const phase = roomState?.round.phase
  const result = roomState?.round.result as CoinTossResult | null

  // Reset animation flag when a new round starts (phase goes back to PICKING)
  useEffect(() => {
    if (phase === 'PICKING') {
      setAnimationDone(false)
    }
  }, [phase])

  if (!roomState) return null

  if (phase === 'PICKING') {
    return <PickWidget />
  }

  if (phase === 'RESOLVING' || phase === 'RESULT') {
    if (!animationDone && result) {
      return (
        <CoinFlipAnimation
          result={result}
          onAnimationComplete={() => setAnimationDone(true)}
        />
      )
    }
    if (animationDone) {
      return <ResultDisplay />
    }
    // RESOLVING with no result yet — show a spinner
    return (
      <div className="flex flex-col items-center py-8 gap-4">
        <div
          className="w-16 h-16 rounded-full bg-yellow-400 animate-spin"
          style={{ animationDuration: '0.6s' }}
        />
        <p className="text-gray-400">Resolving…</p>
      </div>
    )
  }

  // LOBBY / BETWEEN_ROUNDS — no game UI, LobbyView handles it
  return null
}

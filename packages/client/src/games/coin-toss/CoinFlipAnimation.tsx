import { useEffect } from 'react'
import type { CoinTossResult } from '@games-of-chance/shared'

interface CoinFlipAnimationProps {
  result: CoinTossResult
  onAnimationComplete: () => void
}

/**
 * MVP placeholder for the coin flip animation.
 * Displays the outcome label and fires onAnimationComplete after a brief delay.
 * Full 3D CSS animation with flippedAt sync is deferred to post-MVP (Req A).
 */
export function CoinFlipAnimation({ result, onAnimationComplete }: CoinFlipAnimationProps) {
  useEffect(() => {
    const timer = setTimeout(onAnimationComplete, 1500)
    return () => clearTimeout(timer)
  }, [onAnimationComplete])

  const isHeads = result.outcome === 'HEADS'

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-8">
      {/* Spinning coin placeholder using CSS animation */}
      <div
        className="w-24 h-24 rounded-full flex items-center justify-center text-4xl
                   bg-yellow-400 shadow-lg animate-spin"
        style={{ animationDuration: '0.6s', animationIterationCount: 3 }}
      >
        {isHeads ? '🪙' : '🌙'}
      </div>
      <p className="text-gray-400 text-sm animate-pulse">Flipping…</p>
    </div>
  )
}

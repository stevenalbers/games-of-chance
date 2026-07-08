// packages/client/src/games/coin-toss/PickWidget.tsx
import { useState, useEffect, useCallback } from 'react'
import type { CoinSide, CoinTossPick } from '@games-of-chance/shared'
import { useGameStore } from '../../store/useGameStore'

function useCountdown(deadlineMs: number | null): number {
  const [remaining, setRemaining] = useState(0)

  useEffect(() => {
    if (deadlineMs === null) {
      setRemaining(0)
      return
    }

    const tick = () => {
      const r = Math.max(0, deadlineMs - Date.now())
      setRemaining(r)
    }
    tick()
    const id = setInterval(tick, 100)
    return () => clearInterval(id)
  }, [deadlineMs])

  return remaining
}

/** Narrow an unknown pick record value to CoinTossPick if valid */
function toCoinTossPick(value: unknown): CoinTossPick | null {
  if (
    typeof value === 'object' &&
    value !== null &&
    'side' in value &&
    ((value as Record<string, unknown>)['side'] === 'HEADS' ||
      (value as Record<string, unknown>)['side'] === 'TAILS')
  ) {
    return value as CoinTossPick
  }
  return null
}

export function PickWidget() {
  const roomState = useGameStore(s => s.roomState)
  const playerId = useGameStore(s => s.playerId)
  const submitPick = useGameStore(s => s.submitPick)

  // Optimistic lock: set immediately when SUBMIT_PICK is sent, cleared on phase change
  const [pickSent, setPickSent] = useState<CoinSide | null>(null)

  const phase = roomState?.round.phase
  const deadlineMs = roomState?.round.pickDeadlineMs ?? null
  const picks = roomState?.round.picks ?? {}

  // Pick acknowledged when server has recorded this player's pick
  const rawPick = playerId != null ? picks[playerId] : undefined
  const ackedPick = rawPick !== undefined ? toCoinTossPick(rawPick) : null

  const remaining = useCountdown(deadlineMs)
  const seconds = Math.ceil(remaining / 1000)

  const isPicking = phase === 'PICKING'
  const buttonsDisabled = !isPicking || pickSent !== null

  // Reset optimistic lock when round phase leaves PICKING
  useEffect(() => {
    if (phase !== 'PICKING') {
      setPickSent(null)
    }
  }, [phase])

  const handlePick = useCallback(
    (side: CoinSide) => {
      if (buttonsDisabled) return
      setPickSent(side)
      submitPick({ side })
    },
    [buttonsDisabled, submitPick],
  )

  // Only render during PICKING phase (or LOBBY so the widget can mount)
  if (!isPicking && phase !== 'LOBBY') return null

  return (
    <div className="space-y-4">
      {/* Countdown timer */}
      {isPicking && (
        <div className="text-center">
          <span
            className={`text-3xl font-bold tabular-nums ${
              seconds <= 3 ? 'text-red-400' : 'text-white'
            }`}
            aria-live="polite"
            aria-label={`${seconds} seconds to pick`}
          >
            {seconds}s
          </span>
          <p className="mt-1 text-sm text-gray-400">to pick</p>
        </div>
      )}

      {/* Pick lock indicator — shown once PICK_ACK is received */}
      {ackedPick !== null && (
        <div
          className="flex items-center justify-center gap-2 font-medium text-green-400"
          role="status"
          aria-live="polite"
        >
          <span aria-hidden="true">✓</span>
          <span>Pick locked in: {ackedPick.side}</span>
        </div>
      )}

      {/* Heads / Tails buttons — hidden once pick is acknowledged */}
      {ackedPick === null && (
        <div className="grid grid-cols-2 gap-4">
          {(['HEADS', 'TAILS'] as const).map(side => (
            <button
              key={side}
              type="button"
              onClick={() => handlePick(side)}
              disabled={buttonsDisabled}
              aria-pressed={pickSent === side}
              className={[
                'min-h-[64px] w-full rounded-xl font-bold text-lg transition-all',
                pickSent === side
                  ? 'bg-indigo-500 ring-2 ring-indigo-300'
                  : 'bg-gray-700 hover:bg-gray-600',
                'disabled:cursor-not-allowed disabled:opacity-50',
              ].join(' ')}
            >
              {side === 'HEADS' ? '🪙 Heads' : '🌙 Tails'}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

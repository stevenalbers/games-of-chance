// packages/client/src/components/ConnectionStatus.tsx
import { useGameStore } from '../store/useGameStore'

const STATUS_STYLES = {
  connecting: { dot: 'bg-yellow-400 animate-pulse', text: 'Connecting…', textColor: 'text-yellow-400' },
  connected: { dot: 'bg-green-400', text: 'Connected', textColor: 'text-green-400' },
  disconnected: { dot: 'bg-gray-400', text: 'Disconnected', textColor: 'text-gray-400' },
  error: { dot: 'bg-red-400', text: 'Connection error', textColor: 'text-red-400' },
} as const

export function ConnectionStatus() {
  const status = useGameStore(s => s.connectionStatus)
  const { dot, text, textColor } = STATUS_STYLES[status]

  return (
    <div className="flex items-center gap-2 text-sm" role="status" aria-label={`Connection status: ${text}`}>
      <span className={`w-2 h-2 rounded-full ${dot}`} aria-hidden="true" />
      <span className={textColor}>{text}</span>
    </div>
  )
}

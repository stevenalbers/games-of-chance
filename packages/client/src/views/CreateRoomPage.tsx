import { useState, useCallback } from 'react'
import { useGameStore } from '../store/useGameStore'
import { GameView } from './GameView'

function generateRoomId(): string {
  return crypto.randomUUID()
}

export function CreateRoomPage() {
  const [roomId] = useState(generateRoomId)
  const [name, setName] = useState('')
  const [copied, setCopied] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const connect = useGameStore(s => s.connect)

  const shareableUrl = `${window.location.origin}/${roomId}`

  const handleCopyLink = useCallback(async () => {
    await navigator.clipboard.writeText(shareableUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }, [shareableUrl])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    connect(roomId, name.trim(), 'host')
    setSubmitted(true)
  }

  // Once submitted, hand off to GameView (handles connecting state itself)
  if (submitted) {
    return <GameView />
  }

  return (
    <main className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <h1 className="text-3xl font-bold text-center">Create Room</h1>

        {/* Shareable URL */}
        <div className="space-y-2">
          <label className="text-sm text-gray-400">Room Link</label>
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
              {copied ? 'Copied!' : 'Copy Link'}
            </button>
          </div>
        </div>

        {/* Host name form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="name" className="text-sm text-gray-400">Your Name</label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Enter your name"
              required
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-3 text-base"
            />
          </div>
          <button
            type="submit"
            disabled={!name.trim()}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed py-3 rounded-lg font-semibold text-base transition-colors"
          >
            Create Room
          </button>
        </form>
      </div>
    </main>
  )
}

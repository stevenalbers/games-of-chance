import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useGameStore } from '../store/useGameStore'
import { GameView } from './GameView'

export function JoinRoomPage() {
  const { roomId } = useParams<{ roomId: string }>()
  const [name, setName] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const connect = useGameStore(s => s.connect)
  const connectionStatus = useGameStore(s => s.connectionStatus)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !roomId) return
    connect(roomId, name.trim(), 'player')
    setSubmitted(true)
  }

  // Once the user has submitted their name, hand off to GameView
  // (GameView handles the connecting/connected/error states itself)
  if (submitted) {
    return <GameView />
  }

  return (
    <main className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <h1 className="text-3xl font-bold text-center">Join Room</h1>
        <p className="text-center text-gray-400 text-sm">Room ID: {roomId}</p>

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
            disabled={!name.trim() || connectionStatus === 'connecting'}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed py-3 rounded-lg font-semibold text-base transition-colors"
          >
            {connectionStatus === 'connecting' ? 'Connecting…' : 'Join Room'}
          </button>
        </form>
      </div>
    </main>
  )
}

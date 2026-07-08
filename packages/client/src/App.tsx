import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { usePartySocket } from './hooks/usePartySocket'
import { CreateRoomPage } from './views/CreateRoomPage'
import { JoinRoomPage } from './views/JoinRoomPage'

function AppRoutes() {
  // Mount the PartySocket hook at the top level so it persists across routes
  usePartySocket()

  return (
    <Routes>
      <Route path="/create" element={<CreateRoomPage />} />
      <Route path="/:roomId" element={<JoinRoomPage />} />
      <Route path="/" element={<Navigate to="/create" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}

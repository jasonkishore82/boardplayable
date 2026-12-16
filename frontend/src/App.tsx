import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { ConsentBanner } from './components/ConsentBanner'
import { RedirectIfAuthed, RequireAuth } from './auth/RequireAuth'
import { AssetsBuildPage } from './features/assets/AssetsBuildPage'
import { BankPage } from './features/bank/BankPage'
import { FriendsPage } from './features/friends/FriendsPage'
import { GameRoute } from './features/games/GameRoute'
import { GamesPage } from './features/games/GamesPage'
import { MyProfilePage } from './features/profile/MyProfilePage'
import { ProfilePage } from './features/profile/ProfilePage'
import { missingEnv } from './lib/env'
import { AuthPage } from './pages/auth/AuthPage'
import { FinishSignUpPage } from './pages/auth/FinishSignUpPage'
import { LegalPage } from './pages/legal/LegalPage'
import { SetupNotice } from './pages/SetupNotice'
import { AppShell } from './shell/AppShell'

export function App() {
  if (missingEnv.length) return <SetupNotice missing={missingEnv} />

  return (
    <AuthProvider>
      <Routes>
        <Route element={<RedirectIfAuthed />}>
          <Route path="/sign-in" element={<AuthPage />} />
        </Route>
        <Route path="/finish-signup" element={<FinishSignUpPage />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />

        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route path="/games" element={<GamesPage />} />
            <Route path="/games/:gameId" element={<GameRoute />} />
            <Route path="/friends/:friendId?" element={<FriendsPage />} />
            <Route path="/bank/:section?" element={<BankPage />} />
            <Route path="/profile" element={<MyProfilePage />} />
            <Route path="/settings" element={<ProfilePage />} />
            <Route path="/assets_build" element={<AssetsBuildPage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/games" replace />} />
      </Routes>
      <ConsentBanner />
    </AuthProvider>
  )
}

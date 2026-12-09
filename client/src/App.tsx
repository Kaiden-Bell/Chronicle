import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { RequireAuth } from './auth/RequireAuth'
import { AppShell } from './components/layout/AppShell'
import { PlaythroughIndex, PlaythroughRoute } from './components/playthrough/PlaythroughRoute'
import { AuthPage } from './pages/AuthPage'
import { CollectionsPage } from './pages/CollectionsPage'
import { CurrentRedirect } from './pages/CurrentRedirect'
import { EditEventPage } from './pages/EditEventPage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { HomePage } from './pages/HomePage'
import { JournalPage } from './pages/JournalPage'
import { LibraryPage } from './pages/LibraryPage'
import { NewPlaythroughPage } from './pages/NewPlaythroughPage'
import { ObjectivesPage } from './pages/ObjectivesPage'
import { PlaythroughsPage } from './pages/PlaythroughsPage'
import { ProgressPage } from './pages/ProgressPage'
import { RecapPage } from './pages/RecapPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { SettingsPage } from './pages/SettingsPage'
import { TimelinePage } from './pages/TimelinePage'
import { TrackingPage } from './pages/TrackingPage'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/signin" element={<AuthPage mode="signin" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="playthroughs" element={<PlaythroughsPage />} />
          <Route path="playthroughs/new" element={<NewPlaythroughPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="current/:section" element={<CurrentRedirect />} />

          <Route path="p/:id" element={<PlaythroughRoute />}>
            <Route index element={<PlaythroughIndex />} />
            <Route path="journal" element={<JournalPage />} />
            <Route path="objectives" element={<ObjectivesPage />} />
            <Route path="collections" element={<CollectionsPage />} />
            <Route path="progress" element={<ProgressPage />} />
            <Route path="timeline" element={<TimelinePage />} />
            <Route path="events/:eventId" element={<EditEventPage />} />
            <Route path="recap" element={<RecapPage />} />
            <Route path="tracking" element={<TrackingPage />} />
          </Route>

          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </>
  )
}

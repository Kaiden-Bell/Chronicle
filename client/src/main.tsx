import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'
import { AuthProvider } from './auth/AuthProvider'
import { setSessionUser } from './auth/session'
import { ServiceError, SessionExpiredError } from './data'
import './styles/index.css'

/**
 * When the server says the session is gone (expired, or signed out in another
 * tab), drop every cached query and clear the session so RequireAuth sends the
 * user to /signin.
 */
function onError(err: unknown) {
  if (!(err instanceof SessionExpiredError)) return
  setSessionUser(queryClient, null)
}

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      // Validation/permission errors won't fix themselves; only retry network-ish failures.
      retry: (count, err) => !(err instanceof ServiceError) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)

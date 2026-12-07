import { type FormEvent, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { Brand } from '../components/layout/Brand'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Field'
import { ErrorNote } from '../components/ui/bits'
import { DEMO_EMAIL, dataSource } from '../data'

/** Sign in (Fig 2) and its register variant. */
export function AuthPage({ mode }: { mode: 'signin' | 'register' }) {
  const { user, signIn, register } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [showReset, setShowReset] = useState(false)

  if (user) return <Navigate to={from} replace />

  const isSignIn = mode === 'signin'

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (isSignIn) await signIn({ email, password })
      else await register({ email, password, displayName })
      navigate(from, { replace: true })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-bg sm:p-6">
      <div className="auth-bg relative grid min-h-screen w-full max-w-[1100px] items-center gap-12 overflow-hidden px-6 py-14 sm:min-h-[640px] sm:px-14 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <Brand size="xl" />
          <p className="mt-6 font-display text-2xl text-ink-soft italic">Return to the stories you left behind.</p>
        </div>

        <div className="w-full max-w-[370px] lg:justify-self-end">
          <h1 className="font-display text-5xl font-medium text-ink">{isSignIn ? 'Sign in' : 'Create account'}</h1>
          <p className="eyebrow mt-1.5 text-ink-soft/80">{isSignIn ? 'To your Chronicle' : 'Begin your Chronicle'}</p>

          <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-4" noValidate>
            {!isSignIn && (
              <Field label="Display name">
                {(id) => <Input id={id} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="What should we call you?" autoComplete="nickname" required />}
              </Field>
            )}
            <Field label="Email">
              {(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email" autoComplete="email" required />}
            </Field>
            <Field label="Password">
              {(id) => (
                <Input
                  id={id}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSignIn ? 'Enter your password' : 'At least 15 characters'}
                  autoComplete={isSignIn ? 'current-password' : 'new-password'}
                  required
                />
              )}
            </Field>
            {isSignIn && (
              <div className="-mt-2 text-right">
                <button type="button" onClick={() => setShowReset((v) => !v)} className="text-xs text-ink-soft underline underline-offset-2 hover:text-ink">
                  Forgot password?
                </button>
                {showReset && (
                  <p className="mt-2 text-left text-xs text-muted">
                    {dataSource === 'mock' ? 'Password resets arrive with the real backend. For now, any password works.' : 'Password reset is coming soon.'}
                  </p>
                )}
              </div>
            )}

            <ErrorNote error={error} />

            <Button type="submit" variant="gold" size="lg" disabled={busy} className="mt-2 w-full">
              {busy ? 'One moment…' : isSignIn ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <div className="mt-5 text-center">
            <Link
              to={isSignIn ? '/register' : '/signin'}
              state={location.state}
              className="inline-block border-b-2 border-gold/80 pb-0.5 font-display text-lg text-ink hover:text-gold-bright"
            >
              {isSignIn ? 'Create account' : 'I already have an account'}
            </Link>
          </div>

          {isSignIn && dataSource === 'mock' && (
            <p className="mt-8 text-center text-xs text-muted">
              Demo account:{' '}
              <button type="button" className="text-gold-bright underline underline-offset-2" onClick={() => { setEmail(DEMO_EMAIL); setPassword('demo') }}>
                {DEMO_EMAIL}
              </button>{' '}
              (any password)
            </p>
          )}
          <p className="mt-4 text-center font-display text-[0.95rem] tracking-wide text-ink-soft/80 italic">
            Resume your playthroughs, timelines, and tracked objectives.
          </p>
        </div>
      </div>
    </div>
  )
}

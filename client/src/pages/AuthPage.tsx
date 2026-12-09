import { type FormEvent, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { AuthLayout, AuthSwitchLink } from '../components/layout/AuthLayout'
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
    <AuthLayout title={isSignIn ? 'Sign in' : 'Create account'} eyebrow={isSignIn ? 'To your Chronicle' : 'Begin your Chronicle'}>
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
            <Link to="/forgot-password" state={{ ...(location.state as object | null), email }} className="text-xs text-ink-soft underline underline-offset-2 hover:text-ink">
              Forgot password?
            </Link>
          </div>
        )}

        <ErrorNote error={error} />

        <Button type="submit" variant="gold" size="lg" disabled={busy} className="mt-2 w-full">
          {busy ? 'One moment…' : isSignIn ? 'Sign in' : 'Create account'}
        </Button>
      </form>

      <AuthSwitchLink to={isSignIn ? '/register' : '/signin'} state={location.state}>
        {isSignIn ? 'Create account' : 'I already have an account'}
      </AuthSwitchLink>

      {isSignIn && dataSource === 'mock' && (
        <p className="mt-8 text-center text-xs text-muted">
          Demo account:{' '}
          <button type="button" className="text-gold-bright underline underline-offset-2" onClick={() => { setEmail(DEMO_EMAIL); setPassword('demo') }}>
            {DEMO_EMAIL}
          </button>{' '}
          (any password)
        </p>
      )}
    </AuthLayout>
  )
}

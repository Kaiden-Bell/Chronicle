import { type FormEvent, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { AuthLayout, AuthSwitchLink } from '../components/layout/AuthLayout'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Field'
import { ErrorNote } from '../components/ui/bits'
import { ServiceError } from '../data'

const MIN_PASSWORD = 15

/** Choose a new password from a reset link (/reset-password?token=…). */
export function ResetPasswordPage() {
  const { resetPassword } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  // Keep the token in memory only, then take it out of the address bar so it
  // doesn't linger in history or get copied along with the URL.
  const [token] = useState(() => params.get('token') ?? '')
  useEffect(() => {
    if (params.has('token')) navigate(pathname, { replace: true })
  }, [params, pathname, navigate])

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`)
    if (password !== confirm) return setError('The passwords don’t match.')
    setBusy(true)
    setError(null)
    try {
      await resetPassword({ token, password })
      navigate('/', { replace: true })
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  if (!token) {
    return (
      <AuthLayout title="Reset password" eyebrow="Recover your Chronicle">
        <p className="mt-8 text-sm text-ink-soft">
          This page needs the link from a reset request. <Link to="/forgot-password" className="text-gold-bright underline underline-offset-2">Request a new link</Link>.
        </p>
        <AuthSwitchLink to="/signin">Back to sign in</AuthSwitchLink>
      </AuthLayout>
    )
  }

  // A rejected link won't work on retry; offer a fresh one instead.
  const linkFailed = error instanceof ServiceError && /reset link/i.test(error.message)

  return (
    <AuthLayout title="New password" eyebrow="Recover your Chronicle">
      <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-4" noValidate>
        <p className="text-sm text-ink-soft">Choosing a new password signs you out on every other device.</p>
        <Field label="New password">
          {(id) => (
            <Input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 15 characters" autoComplete="new-password" autoFocus required />
          )}
        </Field>
        <Field label="Confirm new password">
          {(id) => <Input id={id} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type it again" autoComplete="new-password" required />}
        </Field>
        <ErrorNote error={error} />
        {linkFailed && (
          <Link to="/forgot-password" className="-mt-2 text-sm text-gold-bright underline underline-offset-2">
            Request a new link
          </Link>
        )}
        <Button type="submit" variant="gold" size="lg" disabled={busy || linkFailed} className="mt-2 w-full">
          {busy ? 'One moment…' : 'Set new password'}
        </Button>
      </form>
      <AuthSwitchLink to="/signin">Back to sign in</AuthSwitchLink>
    </AuthLayout>
  )
}

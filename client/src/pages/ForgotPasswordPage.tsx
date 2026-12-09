import { type FormEvent, useState } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { AuthLayout, AuthSwitchLink } from '../components/layout/AuthLayout'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Field'
import { ErrorNote } from '../components/ui/bits'
import { dataSource } from '../data'

/** Ask for a password reset link. */
export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth()
  const location = useLocation()
  // Sign in passes along whatever was typed in its email field.
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email ?? '')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await requestPasswordReset(email)
      setSentTo(email.trim())
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Reset password" eyebrow="Recover your Chronicle">
      {sentTo ? (
        <div role="status" className="panel mt-8 flex flex-col gap-3 p-5 text-sm text-ink-soft">
          <p>
            If an account uses <b className="font-medium text-ink">{sentTo}</b>, a reset link has been issued. It works once and expires in one hour.
          </p>
          <p className="text-xs text-muted">
            {dataSource === 'mock'
              ? 'Demo mode stores no passwords, so any password signs in.'
              : 'Chronicle doesn’t send email yet: the link is written to the server log.'}
          </p>
          <button type="button" onClick={() => setSentTo(null)} className="self-start text-xs text-ink-soft underline underline-offset-2 hover:text-ink">
            Use a different email
          </button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-4" noValidate>
          <p className="text-sm text-ink-soft">Enter the email you signed up with and we’ll issue a link to choose a new password.</p>
          <Field label="Email">
            {(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email" autoComplete="email" autoFocus required />}
          </Field>
          <ErrorNote error={error} />
          <Button type="submit" variant="gold" size="lg" disabled={busy} className="mt-2 w-full">
            {busy ? 'One moment…' : 'Send reset link'}
          </Button>
        </form>
      )}

      <AuthSwitchLink to="/signin" state={location.state}>
        Back to sign in
      </AuthSwitchLink>
    </AuthLayout>
  )
}

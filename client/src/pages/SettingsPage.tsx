import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth, useUser } from '../auth/useAuth'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Field'
import { ErrorNote } from '../components/ui/bits'
import { dataSource } from '../data'
import { useResetDemoData } from '../hooks/queries'

export function SettingsPage() {
  const user = useUser()
  const { updateUser, signOut } = useAuth()
  const navigate = useNavigate()
  const reset = useResetDemoData()
  const [name, setName] = useState(user.displayName)
  const [error, setError] = useState<unknown>(null)
  const [message, setMessage] = useState<string | null>(null)

  async function onSave(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setMessage(null)
    try {
      await updateUser({ displayName: name })
      setMessage('Profile saved.')
    } catch (err) {
      setError(err)
    }
  }

  function resetTo(mode: 'demo' | 'empty') {
    const prompt =
      mode === 'demo'
        ? 'Replace all of your games and playthroughs with the demo data?'
        : 'Delete all of your games and playthroughs? This cannot be undone.'
    if (!window.confirm(prompt)) return
    reset.mutate(mode, { onSuccess: () => navigate('/') })
  }

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-3xl gap-6">
        <form onSubmit={onSave} className="panel flex flex-col gap-4 p-6">
          <h2 className="font-display text-[1.6rem] text-ink">Profile</h2>
          <Field label="Display name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} required />}</Field>
          <Field label="Email">{(id) => <Input id={id} value={user.email} readOnly className="opacity-70" />}</Field>
          <ErrorNote error={error} />
          {message && (
            <p role="status" className="text-sm text-gold-bright">
              {message}
            </p>
          )}
          <Button type="submit" variant="gold" className="self-start" disabled={name === user.displayName}>
            Save
          </Button>
        </form>

        {dataSource === 'mock' && (
          <section className="panel flex flex-col gap-4 p-6">
            <div>
              <h2 className="font-display text-[1.6rem] text-ink">Data</h2>
              <p className="mt-1 text-sm text-muted">
                Mock mode: everything is stored in this browser only. Clearing site data removes it.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button variant="ghost" onClick={() => resetTo('demo')} disabled={reset.isPending}>
                Load demo data
              </Button>
              <Button variant="danger" onClick={() => resetTo('empty')} disabled={reset.isPending}>
                Clear all my data
              </Button>
            </div>
            <ErrorNote error={reset.error} />
          </section>
        )}

        <div>
          <Button
            variant="ghost"
            onClick={async () => {
              await signOut()
              navigate('/signin')
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
    </>
  )
}

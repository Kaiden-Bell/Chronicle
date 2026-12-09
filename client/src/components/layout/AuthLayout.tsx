import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Brand } from './Brand'

/** The full-page frame shared by sign in, register and password reset. */
export function AuthLayout({ title, eyebrow, children }: { title: string; eyebrow: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-bg sm:p-6">
      <div className="auth-bg relative grid min-h-screen w-full max-w-[1100px] items-center gap-12 overflow-hidden px-6 py-14 sm:min-h-[640px] sm:px-14 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <Brand size="xl" />
          <p className="mt-6 font-display text-2xl text-ink-soft italic">Return to the stories you left behind.</p>
        </div>

        <div className="w-full max-w-[370px] lg:justify-self-end">
          <h1 className="font-display text-5xl font-medium text-ink">{title}</h1>
          <p className="eyebrow mt-1.5 text-ink-soft/80">{eyebrow}</p>
          {children}
          <p className="mt-4 text-center font-display text-[0.95rem] tracking-wide text-ink-soft/80 italic">
            Resume your playthroughs, timelines, and tracked objectives.
          </p>
        </div>
      </div>
    </div>
  )
}

/** The underlined serif link under an auth form ("Create account", "Back to sign in"). */
export function AuthSwitchLink({ to, state, children }: { to: string; state?: unknown; children: ReactNode }) {
  return (
    <div className="mt-5 text-center">
      <Link to={to} state={state} className="inline-block border-b-2 border-gold/80 pb-0.5 font-display text-lg text-ink hover:text-gold-bright">
        {children}
      </Link>
    </div>
  )
}

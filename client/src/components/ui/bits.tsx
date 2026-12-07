import { CircleAlert, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { errorMessage } from '../../lib/errors'
import { Button } from './Button'

export function ProgressBar({ pct, className, label }: { pct: number; className?: string; label?: string }) {
  const value = Math.max(0, Math.min(100, pct))
  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-line-soft', className)}
    >
      <div className="h-full rounded-full bg-gradient-to-r from-gold to-gold-bright transition-[width] duration-500" style={{ width: `${value}%` }} />
    </div>
  )
}

/** Small outlined uppercase tag: PRIORITY, MISSING. */
export function Tag({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'gold' }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-[2px] border px-2 text-[0.625rem] uppercase tracking-[0.18em]',
        tone === 'gold' ? 'border-gold/50 text-gold-bright' : 'border-line text-muted',
      )}
    >
      {children}
    </span>
  )
}

/** Serif section heading with a short gold rule: "Recent Playthroughs", "Quick Actions". */
export function SectionTitle({ children, right, className, as: As = 'h2' }: { children: ReactNode; right?: ReactNode; className?: string; as?: 'h2' | 'h3' }) {
  return (
    <div className={cn('mb-4 flex items-end justify-between gap-4', className)}>
      <div>
        <As className="font-display text-[1.7rem] leading-tight font-medium text-ink">{children}</As>
        <span className="gold-rule mt-2 w-10" />
      </div>
      {right && <div className="shrink-0 pb-1">{right}</div>}
    </div>
  )
}

export function EmptyState({ title, children, action, className }: { title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('panel px-6 py-10 text-center', className)}>
      <p className="font-display text-2xl text-ink">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  )
}

export function ErrorNote({ error, className }: { error: unknown; className?: string }) {
  if (!error) return null
  return (
    <p role="alert" className={cn('flex items-start gap-2 text-sm text-danger', className)}>
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      {errorMessage(error)}
    </p>
  )
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <p className="py-16 text-center font-display text-lg italic text-muted">{label}</p>
}

/** A query that failed to load, with a way to try again. */
export function QueryError({ error, onRetry, className }: { error: unknown; onRetry: () => unknown; className?: string }) {
  return (
    <div role="alert" className={cn('panel px-6 py-10 text-center', className)}>
      <p className="font-display text-2xl text-ink">Couldn’t load this</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">{errorMessage(error)}</p>
      <Button variant="ghost" className="mt-6" onClick={() => void onRetry()}>
        <RotateCw className="size-4" />
        Try again
      </Button>
    </div>
  )
}

import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '../../lib/cn'

interface Props {
  back?: { to: string; label: string }
  eyebrow?: string
  title: ReactNode
  subtitle?: ReactNode
  aside?: ReactNode
  className?: string
}

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="mb-5 inline-flex items-center gap-2 text-sm text-ink-soft/80 transition-colors hover:text-ink">
      <ArrowLeft className="size-4" />
      {label}
    </Link>
  )
}

/** Breadcrumb, serif page title with gold rule, optional italic subtitle. */
export function PageHeader({ back, eyebrow, title, subtitle, aside, className }: Props) {
  return (
    <header className={cn('mb-9', className)}>
      {back && <BackLink {...back} />}
      {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-5xl leading-[1.05] font-medium text-ink sm:text-[3.6rem]">{title}</h1>
          <span className="gold-rule mt-4" />
        </div>
        {aside}
      </div>
      {subtitle && <p className="mt-5 max-w-xl font-display text-xl text-ink-soft italic">{subtitle}</p>}
    </header>
  )
}

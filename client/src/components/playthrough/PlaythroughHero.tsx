import { ChartColumn, Box, NotebookText, Play, Search, SlidersHorizontal, Target } from 'lucide-react'
import { Link, NavLink } from 'react-router'
import { cn } from '../../lib/cn'
import type { PlaythroughDetail } from '../../types/domain'
import { BackLink } from '../layout/PageHeader'
import { CoverImage } from '../ui/CoverImage'

/** Banner + tab strip at the top of the playthrough overview (Fig 5). */
export function PlaythroughHero({ pt }: { pt: PlaythroughDetail }) {
  const base = `/p/${pt.id}`
  const tabs = [
    { to: `${base}/journal`, label: 'Journal', icon: NotebookText, show: pt.trackers.includes('journal') },
    { to: `${base}/objectives`, label: 'Objectives', icon: Target, show: pt.trackers.includes('objectives') },
    { to: `${base}/collections`, label: 'Items', icon: Box, show: pt.trackers.includes('collections') },
    { to: `${base}/progress`, label: 'Progress', icon: ChartColumn, show: true },
  ].filter((t) => t.show)

  const tools = [
    { to: `${base}/recap`, label: 'Resume session', icon: Play },
    { to: `${base}/timeline`, label: 'Search timeline', icon: Search },
    { to: `${base}/tracking`, label: 'Customize tracking', icon: SlidersHorizontal },
  ]

  return (
    <div className="relative mb-8">
      <CoverImage
        title={pt.game.title}
        src={pt.game.coverUrl}
        className="absolute -top-12 -right-12 -z-10 h-[calc(100%+3rem)] w-[70%] opacity-80 [mask-image:linear-gradient(90deg,transparent,black_45%),linear-gradient(180deg,black_60%,transparent)] [mask-composite:intersect] max-lg:-top-8 max-sm:-right-4"
      />
      <BackLink to="/playthroughs" label="Playthroughs" />
      <h1 className="font-display text-5xl leading-[1.05] font-medium text-ink sm:text-[3.6rem]">{pt.game.title}</h1>
      <span className="gold-rule mt-3" />
      <p className="mt-4 font-display text-xl text-ink-soft italic">
        A record of your journey — {pt.name}
        {pt.character && <span className="text-muted not-italic"> · {pt.character}</span>}
      </p>

      <div className="mt-8 flex flex-wrap items-end justify-between gap-x-6 border-b border-line-soft">
        <nav aria-label="Playthrough sections" className="-mb-px flex gap-1 overflow-x-auto">
          {tabs.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 border-b-2 px-4 py-3 text-[0.9rem] whitespace-nowrap transition-colors',
                  isActive ? 'border-gold text-ink' : 'border-transparent text-ink-soft/80 hover:text-ink',
                )
              }
            >
              <Icon className="size-[18px]" strokeWidth={1.6} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex gap-1 pb-2">
          {tools.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} title={label} aria-label={label} className="grid size-9 place-items-center rounded-[2px] text-muted hover:bg-panel-hi/60 hover:text-gold-bright">
              <Icon className="size-[18px]" strokeWidth={1.6} />
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}

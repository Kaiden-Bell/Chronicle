import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { TemplateId, TrackingTemplate } from '../../types/domain'

interface Props {
  templates: TrackingTemplate[]
  value: TemplateId
  onChange: (id: TemplateId) => void
  /** compact = checkbox + summary (Fig 7); large = serif name + description (Fig 8). */
  variant: 'compact' | 'large'
}

export function TemplatePicker({ templates, value, onChange, variant }: Props) {
  return (
    <div role="radiogroup" aria-label="Tracking style" className="flex flex-col gap-2.5">
      {templates.map((t) => {
        const selected = t.id === value
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(t.id)}
            className={cn(
              'panel flex w-full items-center gap-4 px-4 text-left transition-colors',
              variant === 'compact' ? 'py-3.5' : 'py-4',
              selected ? 'border-gold/70! bg-panel-hi/70' : 'hover:border-line hover:bg-panel-hi/40',
            )}
          >
            {variant === 'compact' && (
              <span
                aria-hidden
                className={cn(
                  'grid size-5 shrink-0 place-items-center rounded-[2px] border',
                  selected ? 'border-gold/80 bg-gold/75 text-bg' : 'border-line bg-field/60',
                )}
              >
                {selected && <Check className="size-3.5" strokeWidth={3} />}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className={cn('block text-ink', variant === 'large' ? 'font-display text-[1.6rem] leading-tight' : 'text-[0.95rem]')}>{t.name}</span>
              <span className="block text-xs text-muted">{variant === 'large' ? t.description : t.summary}</span>
            </span>
            {variant === 'large' && selected && <Check aria-hidden className="size-5 text-gold" />}
          </button>
        )
      })}
    </div>
  )
}

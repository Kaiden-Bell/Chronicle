import { cn } from '../../lib/cn'

export type ButtonVariant = 'gold' | 'gold-soft' | 'ghost' | 'quiet' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

/** Shared button classes so <Button> and <ButtonLink> look identical. */
export function buttonClass(variant: ButtonVariant = 'ghost', size: ButtonSize = 'md', className?: string): string {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-[2px] transition-[filter,background-color,border-color,color] duration-150 select-none',
    'disabled:cursor-not-allowed disabled:opacity-50',
    variant === 'gold' && 'gold-fill font-display font-semibold uppercase tracking-[0.26em] hover:brightness-110 active:brightness-95',
    variant === 'gold-soft' && 'gold-fill hover:brightness-110 active:brightness-95',
    variant === 'ghost' && 'border border-line-soft bg-panel-hi/60 text-ink-soft hover:border-line hover:bg-panel-hi hover:text-ink',
    variant === 'quiet' && 'text-ink-soft hover:text-ink',
    variant === 'danger' && 'border border-danger/40 text-danger hover:bg-danger/10',
    size === 'sm' && 'h-8 px-3 text-xs',
    size === 'md' && (variant === 'gold' ? 'h-10 px-5 text-sm' : 'h-10 px-4 text-sm'),
    size === 'lg' && 'h-12 px-6 text-[0.95rem]',
    className,
  )
}

/** Shared form control look (inputs, textareas, selects). */
export const fieldClass =
  'w-full rounded-[2px] border border-line bg-field/70 px-3 text-sm text-ink placeholder:italic placeholder:text-muted/70 outline-none transition-colors focus:border-gold/70 focus:bg-field'

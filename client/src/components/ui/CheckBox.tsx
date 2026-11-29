import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'

interface Props {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
  className?: string
}

/** Square gold checkbox from the mockups. `label` is the accessible name. */
export function CheckBox({ checked, onChange, label, disabled, className }: Props) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'grid size-5 shrink-0 place-items-center rounded-[2px] border transition-colors disabled:opacity-50',
        checked ? 'border-gold/80 bg-gold/75 text-bg' : 'border-line bg-field/60 hover:border-gold/60',
        className,
      )}
    >
      {checked && <Check className="size-3.5" strokeWidth={3} />}
    </button>
  )
}

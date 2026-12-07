import { cn } from '../../lib/cn'
import type { EventType } from '../../types/domain'
import { eventMeta } from './eventMeta'

/** Square art tile standing in for the per-event images in the mockups. */
export function EventTypeTile({ type, className }: { type: EventType; className?: string }) {
  const { icon: Icon, label } = eventMeta(type)
  return (
    <div
      title={label}
      className={cn(
        'grid shrink-0 place-items-center rounded-[2px] border border-line-soft bg-[radial-gradient(circle_at_50%_35%,rgb(201_168_90/0.22),transparent_70%),linear-gradient(180deg,#2c4236,#18271f)]',
        className,
      )}
    >
      <Icon className="size-7 text-gold-bright/85" strokeWidth={1.4} />
    </div>
  )
}

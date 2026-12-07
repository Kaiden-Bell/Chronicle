import { cn } from '../../lib/cn'

/** Decorative misty ridge line along the bottom of the page (Figs 3, 4, 6). */
export function Mountains({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1440 360" preserveAspectRatio="none" aria-hidden className={cn('pointer-events-none', className)}>
      <defs>
        <linearGradient id="ridge-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b4236" stopOpacity="0.55" />
          <stop offset="1" stopColor="#1b2c23" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id="ridge-near" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#152219" stopOpacity="0.75" />
          <stop offset="1" stopColor="#111c15" stopOpacity="1" />
        </linearGradient>
      </defs>
      <path
        d="M0 210 L120 170 L210 196 L330 120 L420 168 L520 140 L640 196 L760 150 L860 176 L980 96 L1080 150 L1180 128 L1300 180 L1440 140 L1440 360 L0 360Z"
        fill="url(#ridge-far)"
      />
      <path
        d="M0 280 L160 236 L260 262 L400 212 L540 270 L660 240 L800 288 L940 232 L1060 266 L1200 226 L1330 262 L1440 240 L1440 360 L0 360Z"
        fill="url(#ridge-near)"
      />
    </svg>
  )
}

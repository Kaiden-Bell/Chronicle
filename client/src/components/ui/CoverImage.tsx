import { useState } from 'react'
import { cn } from '../../lib/cn'

/** Moody palettes for generated covers: [sky top, glow, ground]. */
const PALETTES: [string, string, string][] = [
  ['#3a3a20', '#e8c86a', '#141d14'], // golden
  ['#33475a', '#c6dbe8', '#141c24'], // ice
  ['#5a2216', '#f07a40', '#1a0d0a'], // ember
  ['#2d1648', '#e05ae6', '#120a22'], // neon
  ['#1f3d35', '#8fd4b6', '#0e1d19'], // jade
  ['#3e2c1a', '#e0ad72', '#1a120b'], // amber
]

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

const KNOWN: Record<string, number> = { 'elden ring': 0, skyrim: 1, 'dark souls iii': 2, 'cyberpunk 2077': 3 }

function GeneratedCover({ title }: { title: string }) {
  const [top, glow, ground] = PALETTES[KNOWN[title.toLowerCase()] ?? hash(title) % PALETTES.length]
  const h = hash(title)
  const peak = 30 + (h % 25)
  return (
    <div
      className="absolute inset-0"
      style={{ background: `radial-gradient(circle at ${55 + (h % 30)}% 28%, ${glow}cc 0%, ${glow}33 18%, transparent 45%), linear-gradient(180deg, ${top} 0%, ${ground} 100%)` }}
    >
      <svg viewBox="0 0 200 100" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-3/4 w-full" aria-hidden>
        <path d={`M0 70 L30 ${peak + 20} L55 60 L85 ${peak} L115 62 L140 ${peak + 12} L170 55 L200 ${peak + 25} L200 100 L0 100Z`} fill={ground} opacity="0.55" />
        <path d={`M0 85 L25 72 L50 80 L80 66 L110 82 L135 70 L165 84 L200 74 L200 100 L0 100Z`} fill={ground} opacity="0.9" />
      </svg>
    </div>
  )
}

interface Props {
  title: string
  src?: string
  className?: string
}

/** Game cover art, falling back to a generated landscape when missing or broken. */
export function CoverImage({ title, src, className }: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = src && failedSrc !== src
  return (
    <div
      className={cn(!/\b(absolute|fixed)\b/.test(className ?? '') && 'relative', 'overflow-hidden bg-panel', className)}
      role="img"
      aria-label={`${title} cover`}
    >
      <GeneratedCover title={title} />
      {showImage && (
        <img src={src} alt="" className="absolute inset-0 size-full object-cover" onError={() => setFailedSrc(src)} />
      )}
    </div>
  )
}

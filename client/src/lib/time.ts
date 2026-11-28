const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'always' })

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['minute', 60],
  ['hour', 3600],
  ['day', 86400],
  ['week', 604800],
  ['month', 2629800],
  ['year', 31557600],
]

/** "2 hours ago", "4 days ago", "1 week ago". */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const seconds = (new Date(iso).getTime() - now) / 1000
  const abs = Math.abs(seconds)
  if (abs < 45) return 'just now'
  let unit = UNITS[0]
  for (const u of UNITS) if (abs >= u[1] * 0.95) unit = u
  return rtf.format(Math.round(seconds / unit[1]), unit[0])
}

/** "November 22, 2026". */
export function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

/** ISO timestamp -> local "YYYY-MM-DD" for <input type="date">. */
export function toDateInput(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Apply a "YYYY-MM-DD" date to an ISO timestamp, keeping its time of day. */
export function fromDateInput(value: string, keepTimeFrom: string): string {
  const [y, m, d] = value.split('-').map(Number)
  const base = new Date(keepTimeFrom)
  base.setFullYear(y, m - 1, d)
  return base.toISOString()
}

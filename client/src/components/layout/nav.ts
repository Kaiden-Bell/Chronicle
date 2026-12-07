import { AlignJustify, BookOpen, Bookmark, Box, House, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  isActive: (path: string) => boolean
}

/** /p/:id/<section> */
const pt = (sections: string) => new RegExp(`^/p/[^/]+/(${sections})`)

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: House, isActive: (p) => p === '/' },
  {
    to: '/playthroughs',
    label: 'Playthroughs',
    icon: BookOpen,
    isActive: (p) => p.startsWith('/playthroughs') || p.startsWith('/library') || pt('journal|recap|tracking|progress|events').test(p),
  },
  { to: '/current/timeline', label: 'Timeline', icon: AlignJustify, isActive: (p) => p === '/current/timeline' || pt('timeline').test(p) },
  { to: '/current/collections', label: 'Collections', icon: Box, isActive: (p) => p === '/current/collections' || pt('collections').test(p) },
  { to: '/current/objectives', label: 'Objectives', icon: Bookmark, isActive: (p) => p === '/current/objectives' || pt('objectives').test(p) },
]

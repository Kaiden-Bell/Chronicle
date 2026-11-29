import { LogOut, Settings } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { cn } from '../../lib/cn'
import { Brand } from './Brand'
import { NAV_ITEMS } from './nav'

const itemClass = 'flex h-10 items-center gap-3.5 rounded-[2px] px-3 text-[0.9rem] transition-colors'

/** Navigation list, shared by the desktop sidebar and the mobile drawer. */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const { signOut } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="flex h-full flex-col">
      <nav aria-label="Main" className="flex flex-col gap-1.5">
        {NAV_ITEMS.map(({ to, label, icon: Icon, isActive }) => {
          const active = isActive(pathname)
          return (
            <Link
              key={to}
              to={to}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn(itemClass, active ? 'nav-active' : 'text-ink-soft/85 hover:bg-panel-hi/50 hover:text-ink')}
            >
              <Icon className="size-[18px]" strokeWidth={1.6} />
              {label}
            </Link>
          )
        })}
      </nav>
      <div className="mx-3 my-6 h-px bg-line-soft" />
      <div className="mt-auto flex flex-col gap-1">
        <Link
          to="/settings"
          onClick={onNavigate}
          className={cn(itemClass, pathname === '/settings' ? 'nav-active' : 'text-ink-soft/85 hover:text-ink')}
        >
          <Settings className="size-[18px]" strokeWidth={1.6} />
          Settings
        </Link>
        <button
          type="button"
          className={cn(itemClass, 'text-ink-soft/85 hover:text-ink')}
          onClick={async () => {
            onNavigate?.()
            await signOut()
            navigate('/signin')
          }}
        >
          <LogOut className="size-[18px]" strokeWidth={1.6} />
          Sign out
        </button>
      </div>
    </div>
  )
}

export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-[232px] shrink-0 flex-col border-r border-line-soft/50 bg-sidebar px-4 pt-7 pb-6 lg:flex">
      <Brand className="mb-10 px-2" />
      <SidebarNav />
    </aside>
  )
}

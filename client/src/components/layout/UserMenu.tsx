import { ChevronDown, LogOut, Settings } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useUser, useAuth } from '../../auth/useAuth'

export function UserMenu() {
  const user = useUser()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 text-muted hover:text-ink"
      >
        <span className="grid size-9 place-items-center rounded-full border border-line bg-panel-hi font-display text-lg text-ink">
          {user.displayName.charAt(0).toUpperCase()}
        </span>
        <ChevronDown className="size-4" />
      </button>
      {open && (
        <div role="menu" className="panel absolute right-0 z-40 mt-2 w-60 bg-panel! p-1.5 shadow-xl shadow-black/40">
          <div className="px-3 py-2.5">
            <p className="font-display text-lg text-ink">{user.displayName}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <div className="my-1 h-px bg-line-soft" />
          <Link role="menuitem" to="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-[2px] px-3 py-2 text-sm hover:bg-panel-hi">
            <Settings className="size-4" /> Settings
          </Link>
          <button
            role="menuitem"
            type="button"
            className="flex w-full items-center gap-2.5 rounded-[2px] px-3 py-2 text-left text-sm hover:bg-panel-hi"
            onClick={async () => {
              setOpen(false)
              await signOut()
              navigate('/signin')
            }}
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  )
}

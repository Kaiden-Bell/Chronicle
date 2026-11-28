import { Menu, X } from 'lucide-react'
import { useState } from 'react'
import { Outlet } from 'react-router'
import { Brand } from './Brand'
import { Mountains } from './Mountains'
import { Sidebar, SidebarNav } from './Sidebar'
import { UserMenu } from './UserMenu'

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false)

  return (
    <div className="min-h-screen bg-bg lg:flex">
      <Sidebar />

      {/* Mobile top bar + drawer */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line-soft/50 bg-sidebar/95 px-4 backdrop-blur lg:hidden">
        <button type="button" aria-label="Open menu" onClick={() => setDrawerOpen(true)} className="-ml-1 p-1 text-ink-soft">
          <Menu className="size-6" />
        </button>
        <Brand className="[&_span:last-child]:hidden" />
        <UserMenu />
      </header>
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-64 flex-col bg-sidebar px-4 pt-6 pb-6 shadow-2xl">
            <div className="mb-8 flex items-start justify-between px-2">
              <Brand />
              <button type="button" aria-label="Close menu" onClick={() => setDrawerOpen(false)} className="p-1 text-muted hover:text-ink">
                <X className="size-5" />
              </button>
            </div>
            <SidebarNav onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <main className="surface-bg relative isolate min-h-screen min-w-0 flex-1 overflow-hidden">
        <Mountains className="absolute inset-x-0 bottom-0 -z-10 h-[38vh] w-full" />
        <div className="absolute top-5 right-6 z-20 hidden lg:block">
          <UserMenu />
        </div>
        <div className="mx-auto max-w-[1180px] px-4 pt-8 pb-16 sm:px-8 lg:px-12 lg:pt-12">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

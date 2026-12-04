import * as Dialog from '@radix-ui/react-dialog'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  User,
  X,
} from 'lucide-react'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { getCurrentUser, logoutSession } from '../api/auth'
import { queryKeys } from '../lib/queryKeys'
import { useTheme } from '../lib/theme'
import WakingServerBanner from './WakingServerBanner'

export interface BreadcrumbItem {
  label: string
  to?: string
}

interface AppShellProps {
  title: string
  breadcrumbs: BreadcrumbItem[]
  searchValue?: string
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
  rightActions?: ReactNode
  children: ReactNode
}

export default function AppShell({
  title,
  breadcrumbs,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search...',
  rightActions,
  children,
}: AppShellProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { resolvedTheme, toggleTheme } = useTheme()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    document.title = `${title} — DevBoard`
  }, [title])

  const meQuery = useQuery({
    queryKey: queryKeys.currentUser,
    queryFn: () => getCurrentUser(),
    retry: false,
    staleTime: 60_000,
  })

  const handleLogout = async () => {
    await logoutSession()
    navigate('/login')
  }

  const navItems = [
    {
      label: 'Projects',
      to: '/dashboard',
      icon: FolderKanban,
      active:
        location.pathname.startsWith('/dashboard') ||
        location.pathname.startsWith('/kanban'),
    },
    {
      label: 'Activity',
      to: '/activity',
      icon: Activity,
      active: location.pathname.startsWith('/activity'),
    },
  ]

  const user = meQuery.data
  const initials = (user?.username ?? 'DB').slice(0, 2).toUpperCase()

  const renderNavLinks = (isCollapsed: boolean, onItemClick?: () => void) => (
    <nav aria-label="Primary" className="flex flex-1 flex-col gap-1">
      {navItems.map((item) => {
        const Icon = item.icon
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onItemClick}
            className={
              item.active
                ? 'flex items-center gap-3 rounded-control bg-accent-soft px-3 py-2 text-sm font-medium text-accent'
                : 'flex items-center gap-3 rounded-control px-3 py-2 text-sm font-medium text-muted hover:bg-subtle hover:text-fg'
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span>{item.label}</span>}
          </Link>
        )
      })}
    </nav>
  )

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-fg">
      <WakingServerBanner />

      <div className="flex flex-1">
        {/* Desktop Sidebar */}
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-surface px-3 py-4 motion-safe:transition-[width] motion-safe:duration-200 md:flex ${
            collapsed ? 'w-16' : 'w-60'
          }`}
        >
          <div className="mb-6 flex items-center justify-between px-1">
            <Link to="/dashboard" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-accent text-xs font-bold text-accent-fg">
                DB
              </div>
              {!collapsed && (
                <span className="text-base font-semibold tracking-tight text-fg">
                  DevBoard
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-control p-1 text-muted hover:bg-subtle hover:text-fg"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </div>

          {renderNavLinks(collapsed)}

          <div className="border-t border-border pt-3">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex w-full items-center gap-3 rounded-control px-3 py-2 text-left text-sm font-medium text-muted hover:bg-subtle hover:text-red-600 dark:hover:text-red-400"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Sign out</span>}
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 py-3 backdrop-blur sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              {/* Mobile Drawer Trigger */}
              <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
                <Dialog.Trigger asChild>
                  <button
                    type="button"
                    aria-label="Open navigation menu"
                    className="rounded-control border border-border p-1.5 text-muted hover:bg-subtle hover:text-fg md:hidden"
                  >
                    <Menu className="h-4 w-4" />
                  </button>
                </Dialog.Trigger>
                <Dialog.Portal>
                  <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs" />
                  <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-border bg-surface p-4 shadow-overlay">
                    <div className="mb-6 flex items-center justify-between">
                      <Dialog.Title className="flex items-center gap-2.5 text-base font-semibold text-fg">
                        <span className="flex h-8 w-8 items-center justify-center rounded-control bg-accent text-xs font-bold text-accent-fg">
                          DB
                        </span>
                        DevBoard
                      </Dialog.Title>
                      <Dialog.Close asChild>
                        <button
                          type="button"
                          aria-label="Close navigation menu"
                          className="rounded-control p-1 text-muted hover:bg-subtle hover:text-fg"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </Dialog.Close>
                    </div>
                    {renderNavLinks(false, () => setMobileOpen(false))}
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="mt-4 flex w-full items-center gap-3 rounded-control border border-border px-3 py-2 text-sm font-medium text-muted hover:bg-subtle hover:text-red-600 dark:hover:text-red-400"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Sign out</span>
                    </button>
                  </Dialog.Content>
                </Dialog.Portal>
              </Dialog.Root>

              {/* Breadcrumbs */}
              <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
                {breadcrumbs.map((crumb, index) => (
                  <Fragment key={crumb.label}>
                    {index > 0 && <span className="text-muted">/</span>}
                    {crumb.to ? (
                      <Link
                        to={crumb.to}
                        className="truncate text-muted hover:text-fg"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span className="truncate font-medium text-fg">
                        {crumb.label}
                      </span>
                    )}
                  </Fragment>
                ))}
              </nav>
            </div>

            <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
              {onSearchChange && (
                <div className="relative w-full max-w-[220px] sm:w-56">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                  <input
                    type="search"
                    aria-label={searchPlaceholder}
                    placeholder={searchPlaceholder}
                    value={searchValue ?? ''}
                    onChange={(e) => onSearchChange(e.target.value)}
                    className="w-full rounded-control border border-border bg-canvas py-1.5 pl-8 pr-3 text-sm text-fg placeholder:text-muted"
                  />
                </div>
              )}

              {rightActions}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  resolvedTheme === 'dark'
                    ? 'Switch to light theme'
                    : 'Switch to dark theme'
                }
                className="rounded-control border border-border bg-surface p-2 text-muted hover:bg-subtle hover:text-fg"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    aria-label="User menu"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-accent-soft text-xs font-semibold text-accent hover:bg-accent hover:text-accent-fg"
                  >
                    {initials}
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    align="end"
                    sideOffset={6}
                    className="z-50 w-56 rounded-card border border-border bg-elevated p-1.5 shadow-overlay"
                  >
                    <div className="border-b border-border px-2.5 py-2">
                      <p className="flex items-center gap-1.5 text-sm font-medium text-fg">
                        <User className="h-3.5 w-3.5 text-muted" />
                        {user?.username ?? 'Signed in'}
                      </p>
                      {user?.email && (
                        <p className="truncate text-xs text-muted">{user.email}</p>
                      )}
                    </div>
                    <DropdownMenu.Item
                      onSelect={() => void handleLogout()}
                      className="mt-1 flex cursor-pointer items-center gap-2 rounded-control px-2.5 py-2 text-sm text-red-600 outline-none hover:bg-subtle dark:text-red-400"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Sign out</span>
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
            {children}
          </main>
        </div>
      </div>
    </div>
  )
}

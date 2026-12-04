import { useNavigate } from 'react-router-dom'

import { logoutSession } from '../api/auth'

export interface SidebarNavItem {
  label: string
  icon: string
  active?: boolean
  onClick?: () => void
}

interface SidebarProps {
  items: SidebarNavItem[]
}

export default function Sidebar({ items }: SidebarProps) {
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logoutSession()
    navigate('/login')
  }

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-white/10 bg-white/[0.04] px-4 py-6 backdrop-blur-xl">
      <div className="mb-8 flex items-center gap-2.5 px-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-gradient-to-br from-[#667eea] to-[#764ba2] text-base">
          📋
        </div>
        <span className="text-lg font-bold text-white">DevBoard</span>
      </div>

      <nav className="flex flex-1 flex-col gap-1">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.onClick}
            className={
              item.active
                ? 'flex items-center gap-2.5 rounded-[10px] bg-[#667eea]/15 px-3 py-2.5 text-left text-sm font-medium text-[#a5b4fc]'
                : 'flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-sm font-medium text-white/50 hover:bg-white/5 hover:text-white/80'
            }
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <button
        type="button"
        onClick={handleLogout}
        className="flex w-full items-center gap-2.5 rounded-[10px] border border-red-500/20 bg-red-500/10 px-3 py-2.5 text-left text-sm font-medium text-red-300 hover:bg-red-500/20"
      >
        <span>🚪</span>
        <span>Sign out</span>
      </button>
    </aside>
  )
}

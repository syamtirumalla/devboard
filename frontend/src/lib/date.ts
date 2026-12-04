export function timeAgo(dateStr: string): string {
  const diff = Math.max(0, (Date.now() - new Date(dateStr).getTime()) / 1000)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

export function isOverdue(dueDate: string | null, status: string): boolean {
  if (!dueDate || status === 'done') return false
  return new Date(dueDate).getTime() < Date.now()
}

export function isDueThisWeek(dueDate: string | null, status: string): boolean {
  if (!dueDate || status === 'done') return false
  const now = new Date()
  const target = new Date(dueDate)
  const weekAhead = new Date(now)
  weekAhead.setDate(now.getDate() + 7)
  return target >= now && target <= weekAhead
}

export function isToday(dateStr: string): boolean {
  const d = new Date(dateStr)
  const now = new Date()
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  )
}

export function formatShortDate(dateStr: string | null): string | null {
  if (!dateStr) return null
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

export function formatDayHeading(dateStr: string): string {
  const target = new Date(dateStr)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()

  if (sameDay(target, today)) return 'Today'
  if (sameDay(target, yesterday)) return 'Yesterday'
  return target.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function toDateInputValue(dateStr: string | null): string {
  if (!dateStr) return ''
  return dateStr.slice(0, 10)
}

export function computeCurrentStreak(
  days: Array<{ date: string; count: number }>,
): number {
  const activeDates = new Set(days.filter((d) => d.count > 0).map((d) => d.date))
  const cursor = new Date()
  const todayStr = cursor.toISOString().split('T')[0]
  if (!activeDates.has(todayStr)) {
    cursor.setDate(cursor.getDate() - 1)
  }
  let streak = 0
  while (activeDates.has(cursor.toISOString().split('T')[0])) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

import { ArrowRightLeft, PlusCircle, Trash2 } from 'lucide-react'

import { formatDayHeading, timeAgo } from '../lib/date'
import type { Activity } from '../types/api'

interface ActivityFeedProps {
  activities: Activity[]
  groupByDay?: boolean
}

function ActionIcon({ action }: { action: string }) {
  if (action === 'deleted') {
    return <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
  }
  if (action === 'created') {
    return <PlusCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
  }
  return <ArrowRightLeft className="h-4 w-4 text-accent" />
}

export default function ActivityFeed({
  activities,
  groupByDay = false,
}: ActivityFeedProps) {
  if (activities.length === 0) {
    return (
      <div className="rounded-card border border-border bg-surface p-6 text-center shadow-card">
        <p className="text-sm text-muted">No activity recorded yet.</p>
      </div>
    )
  }

  if (!groupByDay) {
    return (
      <section className="rounded-card border border-border bg-surface p-5 shadow-card">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted">
          Recent Activity
        </h2>
        <ul className="divide-y divide-border">
          {activities.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2.5">
              <ActionIcon action={a.action} />
              <p className="min-w-0 flex-1 truncate text-sm text-muted">
                <span className="font-medium text-fg">{a.task_title}</span>{' '}
                {a.action}
              </p>
              <span className="shrink-0 text-xs text-muted">
                {timeAgo(a.created_at)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  const groups: Array<{ heading: string; items: Activity[] }> = []
  activities.forEach((item) => {
    const heading = formatDayHeading(item.created_at)
    const last = groups[groups.length - 1]
    if (last && last.heading === heading) {
      last.items.push(item)
    } else {
      groups.push({ heading, items: [item] })
    }
  })

  return (
    <section className="space-y-4">
      {groups.map((group) => (
        <div
          key={group.heading}
          className="rounded-card border border-border bg-surface p-5 shadow-card"
        >
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
            {group.heading}
          </h3>
          <ul className="divide-y divide-border">
            {group.items.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2.5">
                <ActionIcon action={a.action} />
                <p className="min-w-0 flex-1 truncate text-sm text-muted">
                  <span className="font-medium text-fg">{a.task_title}</span>{' '}
                  {a.action}
                </p>
                <span className="shrink-0 text-xs text-muted">
                  {timeAgo(a.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

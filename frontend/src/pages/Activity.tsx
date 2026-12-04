import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Flame, Zap } from 'lucide-react'

import { getHeatmap, listActivity } from '../api/activity'
import ActivityFeed from '../components/ActivityFeed'
import ActivityHeatmap from '../components/ActivityHeatmap'
import AppShell from '../components/AppShell'
import { Skeleton } from '../components/Skeleton'
import { ErrorState } from '../components/StateFeedback'
import { computeCurrentStreak } from '../lib/date'
import { queryKeys } from '../lib/queryKeys'

export default function Activity() {
  const activityQuery = useQuery({
    queryKey: queryKeys.activity,
    queryFn: () => listActivity(),
  })

  const heatmapQuery = useQuery({
    queryKey: queryKeys.heatmap,
    queryFn: () => getHeatmap(),
  })

  const heatmap = heatmapQuery.data ?? { days: [], total: 0 }
  const activities = activityQuery.data ?? []
  const streak = computeCurrentStreak(heatmap.days)
  const activeDays = heatmap.days.filter((d) => d.count > 0).length

  return (
    <AppShell
      title="Activity"
      breadcrumbs={[{ label: 'DevBoard', to: '/dashboard' }, { label: 'Activity' }]}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-fg">
            Activity &amp; Streak
          </h1>
          <p className="text-sm text-muted">
            {heatmap.total} action{heatmap.total !== 1 ? 's' : ''} across your
            projects in the last 365 days
          </p>
        </div>

        {/* Summary cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-card border border-border bg-surface p-5 shadow-card">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-muted">
              <span>Current streak</span>
              <Flame className="h-4 w-4 text-amber-500" />
            </div>
            <p className="text-2xl font-bold text-fg">
              {streak} day{streak !== 1 ? 's' : ''}
            </p>
          </div>
          <div className="rounded-card border border-border bg-surface p-5 shadow-card">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-muted">
              <span>Total actions (365d)</span>
              <Zap className="h-4 w-4 text-accent" />
            </div>
            <p className="text-2xl font-bold text-fg">{heatmap.total}</p>
          </div>
          <div className="rounded-card border border-border bg-surface p-5 shadow-card">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-muted">
              <span>Active days</span>
              <CalendarDays className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="text-2xl font-bold text-fg">{activeDays}</p>
          </div>
        </section>

        {heatmapQuery.isLoading ? (
          <div className="rounded-card border border-border bg-surface p-6">
            <Skeleton className="h-28 w-full" />
          </div>
        ) : heatmapQuery.isError ? (
          <ErrorState
            message="Failed to load activity heatmap."
            onRetry={() => void heatmapQuery.refetch()}
          />
        ) : (
          <ActivityHeatmap days={heatmap.days} />
        )}

        {activityQuery.isLoading ? (
          <div className="space-y-3 rounded-card border border-border bg-surface p-6">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : activityQuery.isError ? (
          <ErrorState
            message="Failed to load activity feed."
            onRetry={() => void activityQuery.refetch()}
          />
        ) : (
          <ActivityFeed activities={activities} groupByDay />
        )}
      </div>
    </AppShell>
  )
}

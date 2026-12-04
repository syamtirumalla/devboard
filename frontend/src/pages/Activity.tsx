import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'

import { getHeatmap, listActivity } from '../api/activity'
import ActivityFeed from '../components/ActivityFeed'
import ActivityHeatmap from '../components/ActivityHeatmap'
import Sidebar from '../components/Sidebar'
import { ErrorState, LoadingState } from '../components/StateFeedback'
import WakingServerBanner from '../components/WakingServerBanner'
import { queryKeys } from '../lib/queryKeys'

export default function Activity() {
  const navigate = useNavigate()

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

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-[#0f0c29] via-[#302b63] to-[#24243e] font-sans">
      <WakingServerBanner />
      <div className="flex flex-1">
        <Sidebar
          items={[
            {
              label: 'Projects',
              icon: '🗂️',
              onClick: () => navigate('/dashboard'),
            },
            { label: 'Activity', icon: '📊', active: true },
          ]}
        />

        <main className="flex-1 overflow-y-auto px-8 py-10">
          <div className="mx-auto max-w-[900px]">
            <div className="mb-8">
              <h1 className="mb-2 text-[32px] font-bold tracking-tight text-white">
                Activity
              </h1>
              <p className="text-[15px] text-white/40">
                {heatmap.total} action{heatmap.total !== 1 ? 's' : ''} in the last year
              </p>
            </div>

            {heatmapQuery.isLoading ? (
              <LoadingState message="Loading heatmap..." />
            ) : heatmapQuery.isError ? (
              <ErrorState
                message="Failed to load activity heatmap."
                onRetry={() => void heatmapQuery.refetch()}
              />
            ) : (
              <ActivityHeatmap days={heatmap.days} />
            )}

            {activityQuery.isLoading ? (
              <LoadingState message="Loading activity feed..." />
            ) : activityQuery.isError ? (
              <ErrorState
                message="Failed to load activity feed."
                onRetry={() => void activityQuery.refetch()}
              />
            ) : (
              <ActivityFeed activities={activities} />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}

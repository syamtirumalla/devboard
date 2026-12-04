import { timeAgo } from '../lib/date'
import type { Activity } from '../types/api'

interface ActivityFeedProps {
  activities: Activity[]
}

export default function ActivityFeed({ activities }: ActivityFeedProps) {
  return (
    <div className="rounded-[20px] border border-white/10 bg-white/5 p-6 backdrop-blur-xl">
      <h2 className="mb-4 text-[15px] font-semibold uppercase tracking-wider text-white/80">
        Recent Activity
      </h2>
      <div className="flex flex-col gap-3.5">
        {activities.map((a) => (
          <div key={a.id} className="flex items-center gap-2.5">
            <div
              className={
                a.action === 'deleted'
                  ? 'h-1.5 w-1.5 shrink-0 rounded-full bg-red-500'
                  : a.action === 'created'
                    ? 'h-1.5 w-1.5 shrink-0 rounded-full bg-green-500'
                    : 'h-1.5 w-1.5 shrink-0 rounded-full bg-[#667eea]'
              }
            />
            <p className="m-0 flex-1 text-[13px] text-white/60">
              <span className="font-medium text-white">{a.task_title}</span> {a.action}
            </p>
            <span className="text-xs text-white/30">{timeAgo(a.created_at)}</span>
          </div>
        ))}
        {activities.length === 0 && (
          <p className="py-5 text-center text-[13px] text-white/20">No activity yet</p>
        )}
      </div>
    </div>
  )
}

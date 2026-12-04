interface SkeletonProps {
  className?: string
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-control bg-subtle motion-safe:animate-pulse ${className}`}
    />
  )
}

export function DashboardSkeleton() {
  return (
    <div aria-label="Loading dashboard" className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="rounded-card border border-border bg-surface p-5 shadow-card"
          >
            <Skeleton className="mb-3 h-3 w-20" />
            <Skeleton className="h-7 w-14" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-card border border-border bg-surface p-5 shadow-card"
          >
            <Skeleton className="mb-3 h-5 w-36" />
            <Skeleton className="mb-4 h-4 w-full" />
            <Skeleton className="h-2 w-full" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function KanbanSkeleton() {
  return (
    <div aria-label="Loading board" className="grid gap-4 md:grid-cols-3">
      {[1, 2, 3].map((col) => (
        <div
          key={col}
          className="rounded-card border border-border bg-surface p-4 shadow-card"
        >
          <Skeleton className="mb-4 h-4 w-28" />
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

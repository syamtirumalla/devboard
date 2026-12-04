interface LoadingStateProps {
  message?: string
}

export function LoadingState({ message = 'Loading...' }: LoadingStateProps) {
  return (
    <div
      role="status"
      className="rounded-2xl border border-white/10 bg-white/5 px-6 py-10 text-center text-sm text-white/50"
    >
      {message}
    </div>
  )
}

interface ErrorStateProps {
  message: string
  onRetry?: () => void
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/15 px-6 py-8 text-center text-sm text-red-200"
    >
      <p>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-red-400/40 bg-red-500/20 px-4 py-1.5 text-xs font-medium text-red-100 hover:bg-red-500/30"
        >
          Retry
        </button>
      )}
    </div>
  )
}

interface EmptyStateProps {
  icon: string
  message: string
}

export function EmptyState({ icon, message }: EmptyStateProps) {
  return (
    <div className="py-14 text-center">
      <div className="mb-4 text-5xl">{icon}</div>
      <p className="text-base text-white/30">{message}</p>
    </div>
  )
}

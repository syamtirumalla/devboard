interface EmptyStateProps {
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
}

export default function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-border bg-surface px-6 py-14 text-center shadow-card">
      <svg
        aria-hidden="true"
        className="mb-5 h-24 w-24 text-accent/80"
        viewBox="0 0 96 96"
        fill="none"
      >
        <rect
          x="10"
          y="18"
          width="76"
          height="60"
          rx="10"
          className="fill-subtle stroke-border"
          strokeWidth="2"
        />
        <rect x="20" y="30" width="16" height="36" rx="4" className="fill-accent/20" />
        <rect x="40" y="30" width="16" height="24" rx="4" className="fill-accent/35" />
        <rect x="60" y="30" width="16" height="30" rx="4" className="fill-accent/15" />
        <circle cx="74" cy="22" r="10" className="fill-accent" />
        <path
          d="M70 22h8M74 18v8"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <h3 className="mb-1.5 text-base font-semibold text-fg">{title}</h3>
      <p className="mb-5 max-w-sm text-sm text-muted">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="rounded-control bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:bg-accent-hover"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}

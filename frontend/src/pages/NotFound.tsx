import { useEffect } from 'react'
import { Link } from 'react-router-dom'

export default function NotFound() {
  useEffect(() => {
    document.title = 'Page not found — DevBoard'
  }, [])

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-fg">
      <div className="w-full max-w-md rounded-card border border-border bg-surface p-8 text-center shadow-card">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-accent">
          404
        </p>
        <h1 className="mb-2 text-2xl font-bold tracking-tight text-fg">
          Page not found
        </h1>
        <p className="mb-6 text-sm text-muted">
          The page you requested does not exist or has been moved.
        </p>
        <Link
          to="/dashboard"
          className="inline-flex rounded-control bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:bg-accent-hover"
        >
          Go to dashboard
        </Link>
      </div>
    </div>
  )
}

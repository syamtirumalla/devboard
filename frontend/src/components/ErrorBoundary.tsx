import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected UI error' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught error in ErrorBoundary:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
          <div className="w-full max-w-md rounded-card border border-border bg-surface p-8 text-center shadow-card">
            <h1 className="mb-2 text-xl font-semibold text-fg">
              Something went wrong
            </h1>
            <p className="mb-6 text-sm text-muted">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.assign('/dashboard')}
              className="rounded-control bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:bg-accent-hover"
            >
              Return to dashboard
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

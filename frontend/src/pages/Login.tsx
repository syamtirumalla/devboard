import { Eye, EyeOff, Lock, Sparkles, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { login, loginDemo } from '../api/auth'
import WakingServerBanner from '../components/WakingServerBanner'

export default function Login() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [touched, setTouched] = useState({ username: false, password: false })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [demoLoading, setDemoLoading] = useState(false)

  useEffect(() => {
    document.title = 'Sign in — DevBoard'
  }, [])

  const usernameError =
    touched.username && !username.trim() ? 'Username is required' : ''
  const passwordError =
    touched.password && !password ? 'Password is required' : ''

  const handleLogin = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setTouched({ username: true, password: true })
    if (!username.trim() || !password) {
      setError('Please fill in both fields')
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await login({ username: username.trim(), password })
      localStorage.setItem('token', data.access_token)
      localStorage.setItem('refresh_token', data.refresh_token)
      toast.success('Signed in')
      navigate('/dashboard')
    } catch {
      setError('Invalid username or password')
    } finally {
      setLoading(false)
    }
  }

  const handleDemoLogin = async () => {
    setDemoLoading(true)
    setError('')
    try {
      const data = await loginDemo()
      localStorage.setItem('token', data.access_token)
      localStorage.setItem('refresh_token', data.refresh_token)
      toast.success('Signed in to demo workspace')
      navigate('/dashboard')
    } catch {
      setError('Demo workspace is currently unavailable')
    } finally {
      setDemoLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-fg">
      <WakingServerBanner />

      <div className="grid flex-1 lg:grid-cols-2">
        {/* Brand Panel */}
        <section className="hidden flex-col justify-between border-r border-border bg-surface p-12 lg:flex">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-control bg-accent text-sm font-bold text-accent-fg">
              DB
            </div>
            <span className="text-lg font-semibold tracking-tight text-fg">
              DevBoard
            </span>
          </div>

          <div className="max-w-md space-y-5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent">
              Team Kanban &amp; Activity Tracking
            </span>
            <h1 className="text-3xl font-bold tracking-tight text-fg">
              Ship projects with clarity from backlog to done.
            </h1>
            <p className="text-sm leading-relaxed text-muted">
              Organize tasks across real-time boards, track overdue work before it
              slips, invite teammates with role-based access, and inspect a
              365-day activity heatmap.
            </p>
            <ul className="space-y-2.5 pt-2 text-sm text-muted">
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                Real-time multi-member WebSocket board sync
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                Owner, member, and viewer permissions per project
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                Keyboard-accessible drag-and-drop Kanban columns
              </li>
            </ul>
          </div>

          <p className="text-xs text-muted">
            DevBoard — FastAPI, PostgreSQL &amp; React
          </p>
        </section>

        {/* Auth Form Panel */}
        <main className="flex items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-sm">
            <div className="mb-8 flex items-center gap-2.5 lg:hidden">
              <div className="flex h-8 w-8 items-center justify-center rounded-control bg-accent text-xs font-bold text-accent-fg">
                DB
              </div>
              <span className="text-base font-semibold text-fg">DevBoard</span>
            </div>

            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight text-fg">
                Sign in
              </h2>
              <p className="mt-1 text-sm text-muted">
                Enter your credentials or try the seeded demo workspace.
              </p>
            </div>

            <div className="rounded-card border border-border bg-surface p-6 shadow-card">
              {error && (
                <div
                  role="alert"
                  className="mb-4 rounded-control border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <form onSubmit={(e) => void handleLogin(e)} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="login-username"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      id="login-username"
                      type="text"
                      autoComplete="username"
                      placeholder="Enter your username"
                      value={username}
                      aria-invalid={Boolean(usernameError)}
                      onBlur={() =>
                        setTouched((t) => ({ ...t, username: true }))
                      }
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full rounded-control border border-border bg-canvas py-2.5 pl-9 pr-3 text-sm text-fg placeholder:text-muted"
                    />
                  </div>
                  {usernameError && (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {usernameError}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      aria-invalid={Boolean(passwordError)}
                      onBlur={() =>
                        setTouched((t) => ({ ...t, password: true }))
                      }
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-control border border-border bg-canvas py-2.5 pl-9 pr-10 text-sm text-fg placeholder:text-muted"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-fg"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {passwordError && (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {passwordError}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading || demoLoading}
                  className="w-full rounded-control bg-accent py-2.5 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? 'Signing in...' : 'Sign in'}
                </button>
              </form>

              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-border" />
                <span className="text-xs text-muted">or</span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <button
                type="button"
                onClick={() => void handleDemoLogin()}
                disabled={loading || demoLoading}
                className="flex w-full items-center justify-center gap-2 rounded-control border border-border bg-subtle py-2.5 text-sm font-medium text-fg hover:bg-border/60 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4 text-accent" />
                <span>{demoLoading ? 'Starting demo...' : 'Try the demo'}</span>
              </button>
            </div>

            <p className="mt-5 text-center text-sm text-muted">
              Don&apos;t have an account?{' '}
              <Link to="/register" className="font-medium text-accent hover:underline">
                Sign up
              </Link>
            </p>
          </div>
        </main>
      </div>
    </div>
  )
}

import { isAxiosError } from 'axios'
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { login, register } from '../api/auth'
import WakingServerBanner from '../components/WakingServerBanner'

export default function Register() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [touched, setTouched] = useState({
    username: false,
    email: false,
    password: false,
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    document.title = 'Create account — DevBoard'
  }, [])

  const usernameError =
    touched.username && !username.trim() ? 'Username is required' : ''
  const emailError =
    touched.email && !email.includes('@') ? 'Enter a valid email address' : ''
  const passwordError =
    touched.password && password.length < 6
      ? 'Password must be at least 6 characters'
      : ''

  const handleRegister = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setTouched({ username: true, email: true, password: true })
    if (!username.trim() || !email.includes('@') || !password) {
      setError('Please fill in all fields')
      return
    }
    setLoading(true)
    setError('')
    try {
      await register({
        username: username.trim(),
        email: email.trim(),
        password,
      })
      const data = await login({ username: username.trim(), password })
      localStorage.setItem('token', data.access_token)
      localStorage.setItem('refresh_token', data.refresh_token)
      toast.success('Account created')
      navigate('/dashboard')
    } catch (err) {
      if (isAxiosError<{ detail?: string }>(err) && err.response?.data?.detail) {
        setError(String(err.response.data.detail))
      } else {
        setError('Registration failed')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-fg">
      <WakingServerBanner />

      <div className="grid flex-1 lg:grid-cols-2">
        <section className="hidden flex-col justify-between border-r border-border bg-surface p-12 lg:flex">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-control bg-accent text-sm font-bold text-accent-fg">
              DB
            </div>
            <span className="text-lg font-semibold tracking-tight text-fg">
              DevBoard
            </span>
          </div>

          <div className="max-w-md space-y-4">
            <h1 className="text-3xl font-bold tracking-tight text-fg">
              Create your workspace in seconds.
            </h1>
            <p className="text-sm leading-relaxed text-muted">
              Set up projects, invite collaborators by email, and manage sprints
              with real-time board updates and activity history.
            </p>
          </div>

          <p className="text-xs text-muted">
            DevBoard — FastAPI, PostgreSQL &amp; React
          </p>
        </section>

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
                Create account
              </h2>
              <p className="mt-1 text-sm text-muted">
                Start managing your projects and tasks.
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

              <form onSubmit={(e) => void handleRegister(e)} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="reg-username"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      id="reg-username"
                      autoComplete="username"
                      value={username}
                      aria-invalid={Boolean(usernameError)}
                      onBlur={() =>
                        setTouched((t) => ({ ...t, username: true }))
                      }
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Choose a username"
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
                    htmlFor="reg-email"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      aria-invalid={Boolean(emailError)}
                      onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-control border border-border bg-canvas py-2.5 pl-9 pr-3 text-sm text-fg placeholder:text-muted"
                    />
                  </div>
                  {emailError && (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {emailError}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reg-password"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      aria-invalid={Boolean(passwordError)}
                      onBlur={() =>
                        setTouched((t) => ({ ...t, password: true }))
                      }
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a password"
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
                  disabled={loading}
                  className="w-full rounded-control bg-accent py-2.5 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? 'Creating account...' : 'Create account'}
                </button>
              </form>
            </div>

            <p className="mt-5 text-center text-sm text-muted">
              Already have an account?{' '}
              <Link to="/login" className="font-medium text-accent hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        </main>
      </div>
    </div>
  )
}

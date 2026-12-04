import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { login } from '../api/auth'
import WakingServerBanner from '../components/WakingServerBanner'

export default function Login() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleLogin = async () => {
    if (!username || !password) {
      setError('Please fill in both fields')
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await login({ username, password })
      localStorage.setItem('token', data.access_token)
      localStorage.setItem('refresh_token', data.refresh_token)
      navigate('/dashboard')
    } catch {
      setError('Invalid username or password')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-[#0f0c29] via-[#302b63] to-[#24243e] font-sans">
      <WakingServerBanner />
      <div className="flex flex-1 items-center justify-center px-5">
        <div className="w-full max-w-[400px]">
          <div className="mb-10 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#667eea] to-[#764ba2] text-2xl">
              📋
            </div>
            <h1 className="mb-2 text-[28px] font-bold tracking-tight text-white">
              DevBoard
            </h1>
            <p className="text-sm text-white/50">Manage your projects and tasks</p>
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/5 p-10 backdrop-blur-xl">
            {error && (
              <div
                role="alert"
                className="mb-5 rounded-[10px] border border-red-500/30 bg-red-500/15 px-4 py-3 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            <div className="mb-5">
              <label
                htmlFor="login-username"
                className="mb-2 block text-[13px] font-medium uppercase tracking-wide text-white/70"
              >
                Username
              </label>
              <input
                id="login-username"
                type="text"
                placeholder="Enter your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleLogin()}
                className="w-full rounded-xl border border-white/15 bg-white/[0.08] px-4 py-3.5 text-[15px] text-white outline-none transition-colors focus:border-[#667eea]"
              />
            </div>

            <div className="mb-7">
              <label
                htmlFor="login-password"
                className="mb-2 block text-[13px] font-medium uppercase tracking-wide text-white/70"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleLogin()}
                className="w-full rounded-xl border border-white/15 bg-white/[0.08] px-4 py-3.5 text-[15px] text-white outline-none transition-colors focus:border-[#667eea]"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleLogin()}
              disabled={loading}
              className="w-full rounded-xl bg-gradient-to-br from-[#667eea] to-[#764ba2] py-3.5 text-[15px] font-semibold tracking-wide text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </div>

          <p className="mt-6 text-center text-[13px] text-white/30">
            Don&apos;t have an account?{' '}
            <Link to="/register" className="text-[#a5b4fc] hover:underline">
              Sign up
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

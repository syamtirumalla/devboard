import { isAxiosError } from 'axios'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { login, register } from '../api/auth'
import WakingServerBanner from '../components/WakingServerBanner'

export default function Register() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleRegister = async () => {
    if (!username || !email || !password) {
      setError('Please fill in all fields')
      return
    }
    setLoading(true)
    setError('')
    try {
      await register({ username, email, password })
      const data = await login({ username, password })
      localStorage.setItem('token', data.access_token)
      localStorage.setItem('refresh_token', data.refresh_token)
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
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-[#0f0c29] via-[#302b63] to-[#24243e] font-sans">
      <WakingServerBanner />
      <div className="flex flex-1 items-center justify-center px-5">
        <div className="w-full max-w-[400px]">
          <div className="mb-10 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#667eea] to-[#764ba2] text-2xl">
              📋
            </div>
            <h1 className="mb-2 text-[28px] font-bold tracking-tight text-white">
              Create account
            </h1>
            <p className="text-sm text-white/50">Start managing your projects</p>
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
                htmlFor="reg-username"
                className="mb-2 block text-[13px] font-medium uppercase tracking-wide text-white/70"
              >
                Username
              </label>
              <input
                id="reg-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Choose a username"
                className="w-full rounded-xl border border-white/15 bg-white/[0.08] px-4 py-3.5 text-[15px] text-white outline-none focus:border-[#667eea]"
              />
            </div>

            <div className="mb-5">
              <label
                htmlFor="reg-email"
                className="mb-2 block text-[13px] font-medium uppercase tracking-wide text-white/70"
              >
                Email
              </label>
              <input
                id="reg-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-white/15 bg-white/[0.08] px-4 py-3.5 text-[15px] text-white outline-none focus:border-[#667eea]"
              />
            </div>

            <div className="mb-7">
              <label
                htmlFor="reg-password"
                className="mb-2 block text-[13px] font-medium uppercase tracking-wide text-white/70"
              >
                Password
              </label>
              <input
                id="reg-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleRegister()}
                placeholder="Create a password"
                className="w-full rounded-xl border border-white/15 bg-white/[0.08] px-4 py-3.5 text-[15px] text-white outline-none focus:border-[#667eea]"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleRegister()}
              disabled={loading}
              className="w-full rounded-xl bg-gradient-to-br from-[#667eea] to-[#764ba2] py-3.5 text-[15px] font-semibold tracking-wide text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? 'Creating account...' : 'Create account'}
            </button>
          </div>

          <p className="mt-6 text-center text-[13px] text-white/30">
            Already have an account?{' '}
            <Link to="/login" className="text-[#a5b4fc] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

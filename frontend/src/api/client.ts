import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'

import type { TokenResponse } from '../types/api'

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
  _slowTimerId?: ReturnType<typeof setTimeout>
}

interface QueueEntry {
  resolve: (token: string) => void
  reject: (err: unknown) => void
}

export function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL?.trim()
  if (!configured) {
    if (import.meta.env.PROD) {
      throw new Error('VITE_API_URL is required in production builds.')
    }
    return ''
  }
  return configured.replace(/\/+$/, '')
}

let isRefreshing = false
let failedQueue: QueueEntry[] = []

let activeRequests = 0
let slowServerActive = false
const slowListeners = new Set<(slow: boolean) => void>()

const SLOW_REQUEST_THRESHOLD_MS = 2500

function notifySlowListeners(next: boolean) {
  if (slowServerActive === next) return
  slowServerActive = next
  slowListeners.forEach((listener) => listener(next))
}

export function subscribeSlowServer(listener: (slow: boolean) => void): () => void {
  slowListeners.add(listener)
  listener(slowServerActive)
  return () => {
    slowListeners.delete(listener)
  }
}

function trackRequestStart(config: RetryableConfig) {
  activeRequests += 1
  config._slowTimerId = setTimeout(() => {
    if (activeRequests > 0) {
      notifySlowListeners(true)
    }
  }, SLOW_REQUEST_THRESHOLD_MS)
}

function trackRequestEnd(config?: RetryableConfig) {
  if (config?._slowTimerId) {
    clearTimeout(config._slowTimerId)
    config._slowTimerId = undefined
  }
  activeRequests = Math.max(0, activeRequests - 1)
  if (activeRequests === 0) {
    notifySlowListeners(false)
  }
}

function processQueue(error: unknown, token: string | null = null) {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error)
    } else if (token) {
      prom.resolve(token)
    }
  })
  failedQueue = []
}

export function clearSessionAndRedirect() {
  localStorage.removeItem('token')
  localStorage.removeItem('refresh_token')
  if (window.location.pathname !== '/login') {
    window.location.href = '/login'
  }
}

export async function logoutSession(): Promise<void> {
  const refreshToken = localStorage.getItem('refresh_token')
  try {
    if (refreshToken) {
      const baseURL = resolveApiBaseUrl()
      await axios.post(`${baseURL}/auth/logout`, { refresh_token: refreshToken })
    }
  } catch {
    // Best-effort revocation; local session is always cleared.
  } finally {
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
  }
}

export const API = axios.create({
  baseURL: resolveApiBaseUrl(),
})

API.interceptors.request.use((config) => {
  const typedConfig = config as RetryableConfig
  typedConfig.baseURL = resolveApiBaseUrl()
  trackRequestStart(typedConfig)
  const token = localStorage.getItem('token')
  if (token) {
    typedConfig.headers.Authorization = `Bearer ${token}`
  }
  return typedConfig
})

API.interceptors.response.use(
  (response) => {
    trackRequestEnd(response.config as RetryableConfig)
    return response
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableConfig | undefined
    trackRequestEnd(originalRequest)

    const status = error.response?.status
    const url = originalRequest?.url ?? ''
    const isAuthRoute =
      url.includes('/auth/login') ||
      url.includes('/auth/demo') ||
      url.includes('/auth/register') ||
      url.includes('/auth/refresh') ||
      url.includes('/auth/logout')

    if (status !== 401 || !originalRequest || originalRequest._retry || isAuthRoute) {
      return Promise.reject(error)
    }

    const refreshToken = localStorage.getItem('refresh_token')
    if (!refreshToken) {
      clearSessionAndRedirect()
      return Promise.reject(error)
    }

    if (isRefreshing) {
      return new Promise<string>((resolve, reject) => {
        failedQueue.push({ resolve, reject })
      }).then((newToken) => {
        originalRequest.headers.Authorization = `Bearer ${newToken}`
        return API(originalRequest)
      })
    }

    originalRequest._retry = true
    isRefreshing = true

    try {
      const baseURL = resolveApiBaseUrl()
      const res = await axios.post<TokenResponse>(`${baseURL}/auth/refresh`, {
        refresh_token: refreshToken,
      })
      const { access_token, refresh_token: nextRefreshToken } = res.data
      localStorage.setItem('token', access_token)
      localStorage.setItem('refresh_token', nextRefreshToken)
      processQueue(null, access_token)
      originalRequest.headers.Authorization = `Bearer ${access_token}`
      return API(originalRequest)
    } catch (refreshError) {
      processQueue(refreshError, null)
      clearSessionAndRedirect()
      return Promise.reject(refreshError)
    } finally {
      isRefreshing = false
    }
  },
)

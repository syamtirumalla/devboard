import type { TaskSocketEvent } from '../types/api'
import { resolveApiBaseUrl } from './client'

export type SocketStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'

export interface ProjectSocketCallbacks {
  onMessage?: (event: TaskSocketEvent) => void
  onStatusChange?: (status: SocketStatus) => void
  onReconnect?: () => void
}

export function getWebSocketUrl(projectId: number | string, token: string): string {
  const apiBase = resolveApiBaseUrl()
  const wsBase = apiBase
    ? apiBase.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:')
    : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`
  return `${wsBase}/ws/projects/${projectId}?token=${encodeURIComponent(token)}`
}

export function connectProjectSocket(
  projectId: number | string,
  callbacks: ProjectSocketCallbacks,
): () => void {
  let socket: WebSocket | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let attempt = 0
  let closedByClient = false
  let hasDropped = false

  function scheduleReconnect() {
    if (closedByClient) return
    const delayMs = Math.min(1000 * 2 ** attempt, 30000)
    attempt += 1
    callbacks.onStatusChange?.('reconnecting')
    retryTimer = setTimeout(connect, delayMs)
  }

  function connect() {
    if (closedByClient) return
    const token = localStorage.getItem('token')
    if (!token) {
      callbacks.onStatusChange?.('disconnected')
      return
    }

    callbacks.onStatusChange?.(hasDropped ? 'reconnecting' : 'connecting')
    socket = new WebSocket(getWebSocketUrl(projectId, token))

    socket.onopen = () => {
      const reconnected = hasDropped
      hasDropped = false
      attempt = 0
      callbacks.onStatusChange?.('connected')
      if (reconnected) {
        callbacks.onReconnect?.()
      }
    }

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data)) as TaskSocketEvent
        callbacks.onMessage?.(data)
      } catch {
        // Ignore non-JSON frames such as pong.
      }
    }

    socket.onclose = () => {
      if (closedByClient) {
        callbacks.onStatusChange?.('disconnected')
        return
      }
      hasDropped = true
      scheduleReconnect()
    }

    socket.onerror = () => {
      socket?.close()
    }
  }

  connect()

  return () => {
    closedByClient = true
    if (retryTimer) clearTimeout(retryTimer)
    if (
      socket &&
      (socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING)
    ) {
      socket.close()
    }
  }
}

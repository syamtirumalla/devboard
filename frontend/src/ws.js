export function getWebSocketUrl(projectId, token) {
  const apiBase = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'
  const wsBase = apiBase.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:')
  return `${wsBase}/ws/projects/${projectId}?token=${encodeURIComponent(token)}`
}

export function connectProjectSocket(
  projectId,
  { onMessage, onStatusChange, onReconnect },
) {
  let socket = null
  let retryTimer = null
  let attempt = 0
  let closedByClient = false
  let hasDropped = false

  function scheduleReconnect() {
    if (closedByClient) return
    const delayMs = Math.min(1000 * 2 ** attempt, 30000)
    attempt += 1
    onStatusChange?.('reconnecting')
    retryTimer = setTimeout(connect, delayMs)
  }

  function connect() {
    if (closedByClient) return
    const token = localStorage.getItem('token')
    if (!token) {
      onStatusChange?.('disconnected')
      return
    }

    onStatusChange?.(hasDropped ? 'reconnecting' : 'connecting')
    socket = new WebSocket(getWebSocketUrl(projectId, token))

    socket.onopen = () => {
      const reconnected = hasDropped
      hasDropped = false
      attempt = 0
      onStatusChange?.('connected')
      if (reconnected) {
        onReconnect?.()
      }
    }

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        onMessage?.(data)
      } catch {
        // Ignore non-JSON frames (e.g. pong)
      }
    }

    socket.onclose = () => {
      if (closedByClient) {
        onStatusChange?.('disconnected')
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
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
      socket.close()
    }
  }
}

import { useEffect, useState } from 'react'

import { subscribeSlowServer } from '../api/client'

export default function WakingServerBanner() {
  const [slow, setSlow] = useState(false)

  useEffect(() => subscribeSlowServer(setSlow), [])

  if (!slow) return null

  return (
    <div
      role="status"
      className="border-b border-amber-400/30 bg-amber-500/15 px-4 py-2 text-center text-xs font-medium text-amber-200"
    >
      Waking up the server... Free-tier instances can take up to 30 seconds on a cold start.
    </div>
  )
}

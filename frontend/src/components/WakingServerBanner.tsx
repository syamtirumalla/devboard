import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'

import { subscribeSlowServer } from '../api/client'

export default function WakingServerBanner() {
  const [slow, setSlow] = useState(false)

  useEffect(() => subscribeSlowServer(setSlow), [])

  if (!slow) return null

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs font-medium text-amber-800 dark:text-amber-200"
    >
      <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" />
      <span>
        Waking up the server... Free-tier instances can take up to 30 seconds on a cold start.
      </span>
    </div>
  )
}

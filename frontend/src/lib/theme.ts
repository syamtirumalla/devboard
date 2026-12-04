import { useCallback, useEffect, useState } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'color-scheme'

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function readStoredPreference(): ThemePreference {
  try {
    const val = localStorage.getItem(STORAGE_KEY)
    if (val === 'light' || val === 'dark') return val
  } catch {
    // Storage unavailable
  }
  return 'system'
}

function applyThemeToDom(pref: ThemePreference): ResolvedTheme {
  const resolved: ResolvedTheme = pref === 'system' ? getSystemTheme() : pref
  if (typeof document !== 'undefined') {
    const meta = document.querySelector('meta[name="color-scheme"]')
    if (meta) {
      meta.setAttribute('content', pref === 'system' ? 'light dark' : pref)
    }
    document.documentElement.classList.toggle('dark', resolved === 'dark')
    document.documentElement.classList.toggle('light', pref === 'light')
  }
  return resolved
}

export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    readStoredPreference(),
  )
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() =>
    getSystemTheme(),
  )

  const resolvedTheme: ResolvedTheme =
    preference === 'system' ? systemTheme : preference

  useEffect(() => {
    applyThemeToDom(preference)
  }, [preference, systemTheme])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onMediaChange = () => {
      setSystemTheme(media.matches ? 'dark' : 'light')
    }
    const onStorageChange = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        setPreferenceState(readStoredPreference())
      }
    }
    media.addEventListener('change', onMediaChange)
    window.addEventListener('storage', onStorageChange)
    return () => {
      media.removeEventListener('change', onMediaChange)
      window.removeEventListener('storage', onStorageChange)
    }
  }, [])

  const setTheme = useCallback((next: ThemePreference) => {
    try {
      if (next === 'system') {
        localStorage.removeItem(STORAGE_KEY)
      } else {
        localStorage.setItem(STORAGE_KEY, next)
      }
    } catch {
      // Storage unavailable
    }
    setPreferenceState(next)
  }, [])

  const toggleTheme = useCallback(() => {
    const target: ResolvedTheme = resolvedTheme === 'dark' ? 'light' : 'dark'
    const currentSystem = getSystemTheme()
    if (target === currentSystem) {
      setTheme('system')
    } else {
      setTheme(target)
    }
  }, [resolvedTheme, setTheme])

  return { preference, resolvedTheme, setTheme, toggleTheme }
}

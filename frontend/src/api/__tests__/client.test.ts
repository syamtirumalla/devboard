import { afterEach, describe, expect, it, vi } from 'vitest'

import { resolveApiBaseUrl } from '../client'

describe('resolveApiBaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('throws loudly in production when VITE_API_URL is missing', () => {
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_API_URL', '')

    expect(() => resolveApiBaseUrl()).toThrow(/VITE_API_URL/)
  })

  it('returns VITE_API_URL without trailing slash', () => {
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_API_URL', 'https://api.devboard.example.com/')

    expect(resolveApiBaseUrl()).toBe('https://api.devboard.example.com')
  })
})

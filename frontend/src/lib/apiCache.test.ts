import { describe, it, expect, beforeEach } from 'vitest'
import { apiCache } from './apiCache'
import { authService } from '../services/auth.service'

describe('API cache and the signed-in session', () => {
  beforeEach(() => {
    localStorage.clear()
    apiCache.set('/student/stats', { data: { mine: true }, timestamp: Date.now() })
  })

  it('is cleared on sign-out, so the next user sees nothing cached', () => {
    authService.clearTokens()
    expect(apiCache.size).toBe(0)
  })

  it('is cleared when a new session starts', () => {
    authService.setTokens({ accessToken: 'a', refreshToken: 'r' })
    expect(apiCache.size).toBe(0)
  })
})

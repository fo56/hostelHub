import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom'
import { AuthProvider } from './AuthContext'
import { useAuth } from '../hooks/useAuth'

const TestComponent = () => {
  const { user } = useAuth()
  return <div data-testid="user">{user ? user.username : 'null'}</div>
}

const json = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
const me = { id: '1', username: 'john_doe', role: 'STUDENT' }

const renderApp = () =>
  render(
    <AuthProvider>
      <TestComponent />
    </AuthProvider>
  )

describe('AuthContext when the server is unreachable', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('accessToken', 'access')
    localStorage.setItem('refreshToken', 'refresh')
    globalThis.fetch = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps the session and offers a retry when /me fails to connect', async () => {
    ;(globalThis.fetch as any).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderApp()

    expect(await screen.findByText("Can't reach the server")).toBeInTheDocument()
    expect(localStorage.getItem('accessToken')).toBe('access')
    expect(localStorage.getItem('refreshToken')).toBe('refresh')

    ;(globalThis.fetch as any).mockResolvedValueOnce(json(200, me))
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('john_doe'))
  })

  it('keeps the session when the server answers with a 5xx', async () => {
    ;(globalThis.fetch as any).mockResolvedValueOnce(json(503, {}))
    renderApp()

    expect(await screen.findByText("Can't reach the server")).toBeInTheDocument()
    expect(localStorage.getItem('accessToken')).toBe('access')
  })

  it('keeps the session when the token refresh fails to connect', async () => {
    ;(globalThis.fetch as any)
      .mockResolvedValueOnce(json(401, {}))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderApp()

    expect(await screen.findByText("Can't reach the server")).toBeInTheDocument()
    expect(localStorage.getItem('refreshToken')).toBe('refresh')
  })

  it('signs out when the server refuses the refresh token', async () => {
    ;(globalThis.fetch as any)
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(401, { message: 'Invalid or expired refresh token' }))
    renderApp()

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('null'))
    expect(screen.queryByText("Can't reach the server")).not.toBeInTheDocument()
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
  })

  it('the sign-out button clears the session', async () => {
    ;(globalThis.fetch as any).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderApp()

    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('null'))
    expect(localStorage.getItem('accessToken')).toBeNull()
  })
})

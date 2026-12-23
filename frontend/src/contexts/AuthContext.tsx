import React, { useState, useCallback, useEffect } from 'react'
import { authService } from '../services/auth.service'
import type { UserData } from '../services/auth.service'
import { createContext } from 'react'
import { logger } from '../lib/logger'
import { isAuthRejection } from '../lib/authErrors'

export type UserRole = 'ADMIN' | 'STUDENT' | 'WORKER'

export interface AuthContextType {
  user: UserData | null
  isLoading: boolean
  error: string | null
  login: (credentials: { email: string; password: string }) => Promise<UserData>
  logout: () => Promise<void>
  setSession: (user: UserData) => void
  updateUser: (updates: Partial<UserData>) => void
  isAuthenticated: boolean
}

export const AuthContext = createContext<AuthContextType | null>(null)



export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserData | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isInitializing, setIsInitializing] = useState(true) // Gating the initial render
  const [error, setError] = useState<string | null>(null)

  // Set when a saved session couldn't be checked because the server didn't
  // answer. The tokens are kept and the user is asked to retry.
  const [serverUnreachable, setServerUnreachable] = useState(false)

  const signOutLocally = () => {
    authService.clearTokens()
    setUser(null)
  }

  // On mount, check if token exists and restore session
  const checkSession = useCallback(async () => {
    setServerUnreachable(false)
    const token = authService.getAccessToken();
    if (token) {
      try {
        setUser(await authService.getMe());
      } catch (error: any) {
        if (error?.status === 401) {
          try {
            await authService.refreshToken();
            setUser(await authService.getMe());
          } catch (refreshError) {
            if (isAuthRejection(refreshError)) {
              logger.error('AUTH', 'Session was refused on refresh', refreshError);
              signOutLocally();
            } else {
              logger.error('AUTH', 'Could not reach the server to refresh the session', refreshError);
              setServerUnreachable(true);
            }
          }
        } else if (isAuthRejection(error)) {
          logger.error('AUTH', 'Session was refused by /me', error);
          signOutLocally();
        } else {
          // Network error or 5xx: the server didn't answer, so keep the session.
          logger.error('AUTH', 'Could not reach the server to restore the session', error);
          setServerUnreachable(true);
        }
      }
    }
    setIsInitializing(false);
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const retrySession = useCallback(() => {
    setIsInitializing(true)
    checkSession()
  }, [checkSession])

  const login = useCallback(async (credentials: { email: string; password: string }) => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await authService.login(credentials.email, credentials.password)
      setUser(response.user)
      return response.user
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed'
      setError(message)
      throw err
    } finally {
      setIsLoading(false)
    }
  }, [])

  const logout = useCallback(async () => {
    setIsLoading(true)
    try {
      await authService.logout()
      setUser(null)
      setError(null)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Logout failed'
      setError(message)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const updateUser = useCallback((updates: Partial<UserData>) => {
    setUser((prev: UserData | null) => prev ? { ...prev, ...updates } : null)
  }, [])

  const setSession = useCallback((userData: UserData) => {
    setUser(userData)
  }, [])

  const value = {
    user,
    isLoading: isLoading || isInitializing,
    error,
    login,
    logout,
    setSession,
    updateUser,
    isAuthenticated: !!user
  }

  if (serverUnreachable && !isInitializing) {
    return (
      <div role="alert" className="flex flex-col items-center justify-center min-h-[100vh] w-full gap-4 px-6 text-center">
        <h1 className="text-lg font-semibold">Can't reach the server</h1>
        <p className="text-muted max-w-sm">
          You're still signed in. Check your connection, or wait a moment if the server is starting up, then try again.
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={retrySession}
            className="px-4 py-2 rounded-md bg-ink text-canvas font-medium"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => { signOutLocally(); setServerUnreachable(false) }}
            className="px-4 py-2 rounded-md border border-hairline"
          >
            Sign out
          </button>
        </div>
      </div>
    )
  }

  if (isInitializing) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[100vh] w-full text-muted">
        <div className="w-6 h-6 border-2 border-hairline border-t-ink rounded-full animate-spin"></div>
      </div>
    )
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
// Add this below your AuthProvider component
export function useAuth() {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

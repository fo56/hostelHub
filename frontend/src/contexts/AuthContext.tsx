import { createContext, useState, useCallback, useEffect } from 'react'
import { authService } from '../services/auth.service'
import type { UserData } from '../services/auth.service'
import { logError } from '../lib/logger'
import { isAuthRejection } from '../lib/authErrors'

export interface AuthContextType {
  user: UserData | null
  isLoading: boolean
  error: string | null
  login: (credentials: { email: string; password: string }) => Promise<UserData>
  logout: () => Promise<void>
  setSession: (user: UserData) => void
  updateUser: (updates: Partial<UserData>) => void
  isAuthenticated: boolean
  /** The password just used to sign in, kept in memory only until a forced change is done. */
  issuedPassword?: string | null
}

export const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserData | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [issuedPassword, setIssuedPassword] = useState<string | null>(null)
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
              logError('AUTH', 'Session was refused on refresh', refreshError);
              signOutLocally();
            } else {
              logError('AUTH', 'Could not reach the server to refresh the session', refreshError);
              setServerUnreachable(true);
            }
          }
        } else if (isAuthRejection(error)) {
          logError('AUTH', 'Session was refused by /me', error);
          signOutLocally();
        } else {
          // Network error or 5xx: the server didn't answer, so keep the session.
          logError('AUTH', 'Could not reach the server to restore the session', error);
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
    // isLoading stays false: it replaces the login page, which would empty the form
    // when the password is wrong. The page shows its own progress.
    setError(null)
    try {
      const response = await authService.login(credentials.email, credentials.password)
      setIssuedPassword(response.user.mustChangePassword ? credentials.password : null)
      setUser(response.user)
      return response.user
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed'
      setError(message)
      throw err
    }
  }, [])

  const logout = useCallback(async () => {
    setIsLoading(true)
    try {
      await authService.logout()
      setUser(null)
      setIssuedPassword(null)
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
    setIssuedPassword(null)
  }, [])

  const value = {
    user,
    isLoading: isLoading || isInitializing,
    error,
    login,
    logout,
    setSession,
    updateUser,
    isAuthenticated: !!user,
    issuedPassword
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

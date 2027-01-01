import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Notice } from '@/components/ui/notice'
import { PasswordInput } from '@/components/ui/password-input'
import AuthPage from '@/components/common/AuthPage'
import { authService } from '@/services/auth.service'

export default function Login() {
  const navigate = useNavigate()
  const { login, error: authError } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [credentialsSaved, setCredentialsSaved] = useState(false)

  // Load saved credentials on mount
  useEffect(() => {
    const loadSavedCredentials = async () => {
      try {
        const savedCreds = await authService.getSavedCredentials()
        if (savedCreds) {
          setUsername(savedCreds.email) // using the standard email field in credentials for our username
          setPassword(savedCreds.password)
          setCredentialsSaved(true)
        }
      } catch {
        console.debug('No saved credentials found')
      }
    }

    loadSavedCredentials()
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!username.trim() || !password.trim()) {
      setError('Please enter both username and password')
      return
    }

    setLoading(true)
    try {
      const user = await login({ email: username, password })
      navigate(`/${user.role.toLowerCase()}/dashboard`)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Login failed'

      if (errorMessage.includes('Invalid username or password')) {
        setError('Invalid username or password. Please check and try again.')
      } else if (errorMessage.includes('not found')) {
        setError('User account not found. Please contact your administrator.')
      } else if (errorMessage.includes('timeout')) {
        setError('Connection timeout. Please check your internet connection.')
      } else {
        setError(errorMessage || 'An error occurred during login. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  const errorDisplay = error || authError;

  return (
    <AuthPage
      title="Log in"
      subtitle="Students and admins both log in here."
      help={
        <dl className="space-y-4">
          <div>
            <dt className="font-semibold">Students</dt>
            <dd className="text-muted">Your hostel admin gives you your username and password. If you forget the password, ask them to reset it.</dd>
          </div>
          <div>
            <dt className="font-semibold">Admins</dt>
            <dd className="text-muted">Use the login ID you got when the hostel was registered or your account was added. It isn't your email address.</dd>
          </div>
        </dl>
      }
    >
      {credentialsSaved && !error && (
        <Notice tone="success">
          <p>Saved credentials detected</p>
          <p>Your login information has been auto-filled</p>
        </Notice>
      )}

      {errorDisplay && (
        <Notice tone="error">
          <p>Login failed</p>
          <p>{errorDisplay}</p>
        </Notice>
      )}

      <div className="space-y-4">
        <form onSubmit={handleLogin} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              disabled={loading}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              disabled={loading}
              autoComplete="new-password"
            />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Logging in...' : 'Log in'}
          </Button>
        </form>
      </div>

      <p className="text-center text-body-sm text-muted">
        New hostel?{' '}
        <Button
          variant="tertiary"
          onClick={() => navigate('/admin/register')}
          className="px-0 hover:text-ink"
        >
          Register it
        </Button>
      </p>
    </AuthPage>
  )
}

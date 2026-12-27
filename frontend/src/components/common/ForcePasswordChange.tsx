/**
 * Full-screen, non-dismissible password change shown on first login.
 *
 * Responsibility: collect a new password, and the current (admin-issued) one
 * unless the user has just signed in with it,
 * call /auth/change-password, and release the user into the app on success.
 *
 * Boundaries: does not decide when it is shown (ProtectedRoute does, from
 * `user.mustChangePassword`) and does not enforce anything itself; the backend
 * rejects every other route until the change succeeds.
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AlertCircle, KeyRound, LogOut } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { authService } from '@/services/auth.service'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const MIN_PASSWORD_LENGTH = 8

export default function ForcePasswordChange() {
  const navigate = useNavigate()
  const { user, setSession, logout, issuedPassword } = useAuth()
  const [currentPassword, setCurrentPassword] = useState(issuedPassword ?? '')
  // Asked only when the password used to sign in is not known, such as after a reload.
  const [askCurrent, setAskCurrent] = useState(!issuedPassword)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!currentPassword || !newPassword) {
      setError('Enter your current password and a new password')
      return
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters`)
      return
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match')
      return
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from your current password')
      return
    }

    setSaving(true)
    try {
      const updated = await authService.changePassword(currentPassword, newPassword)
      // The server returns the user with mustChangePassword=false and fresh
      // tokens, so replacing the session is enough to unlock every route.
      setSession({ ...(user ?? {}), ...updated, mustChangePassword: false })
      toast.success('Password changed')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not change password'
      setError(message)
      // An admin reset it since the sign-in, so the remembered one no longer works.
      if (message === 'Current password is incorrect') setAskCurrent(true)
    } finally {
      setSaving(false)
    }
  }

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-start pt-16 md:justify-center md:pt-0 px-4">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center mb-6">
          <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-(--color-surface-soft) flex items-center justify-center">
            <KeyRound className="w-5 h-5 text-ink" />
          </div>
          <h1 className="text-headline text-ink mb-1">Set your own password</h1>
          <p className="text-muted text-body-sm">
            Your current password was set by an admin. Choose a new one that only you know to continue.
          </p>
          {user?.username && (
            <p className="text-muted text-body-sm mt-2 font-mono">{user.username}</p>
          )}
        </div>

        {error && (
          <div role="alert" className="p-4 border border-(--color-semantic-error) rounded bg-(--color-canvas) flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-(--color-semantic-error) shrink-0 mt-0.5" />
            <p className="text-body-sm text-(--color-semantic-error)">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {askCurrent && <div className="space-y-1">
            <Label htmlFor="current-password">Current password</Label>
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              disabled={saving}
            />
          </div>}
          <div className="space-y-1">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              disabled={saving}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="confirm-password">Confirm new password</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              disabled={saving}
            />
          </div>
          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? 'Saving...' : 'Change password'}
          </Button>
        </form>

        <div className="text-center">
          <Button variant="tertiary" onClick={handleLogout} className="text-muted gap-2" disabled={saving}>
            <LogOut className="w-4 h-4" />
            Log out
          </Button>
        </div>
      </div>
    </div>
  )
}

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import AuthPage from '@/components/common/AuthPage'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { authService } from '../../services/auth.service'
import { useAuth } from '../../hooks/useAuth'

const nextSteps = [
  'Set a default password for new students in Settings',
  'Add your students and dishes',
  'Generate and publish your first weekly menu',
]

export default function AdminRegister() {
  const [formData, setFormData] = useState({
    hostelName: '',
    adminName: '',
    adminEmail: '',
    adminPassword: '',
    confirmPassword: ''
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const navigate = useNavigate()
  const { setSession } = useAuth()

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!formData.hostelName.trim()) { setError('Please enter hostel name'); return; }
    if (!formData.adminName.trim()) { setError('Please enter admin name'); return; }
    if (formData.adminPassword.length < 8) { setError('Password must be at least 8 characters'); return; }
    if (formData.adminPassword !== formData.confirmPassword) { setError('Passwords do not match'); return; }

    setLoading(true);

    try {
      const res = await authService.registerAdmin({
        hostelName: formData.hostelName,
        adminName: formData.adminName,
        adminEmail: formData.adminEmail,
        adminPassword: formData.adminPassword
      });
      
      // Auto-login the user after registration
      setSession(res.user);
      
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? (err as Error).message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPage
      title="Register your hostel"
      subtitle="This creates your hostel and its first admin account."
      help={
        <>
          <h2 className="font-semibold mb-3">What to do next</h2>
          <ol className="space-y-3 text-muted">
            {nextSteps.map((step, index) => (
              <li key={step} className="flex gap-3">
                <span className="font-mono w-4 shrink-0">{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </>
      }
    >
      {error && (
        <div className="p-3 border border-hairline rounded bg-surface-soft text-body-sm text-ink">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="hostelName" className="block text-body-sm mb-2">Hostel Name</label>
          <Input type="text" id="hostelName" name="hostelName" value={formData.hostelName} onChange={handleChange} placeholder="Enter hostel name" required />
          {formData.hostelName.trim() && (
            <p className="text-caption text-muted mt-2">
              Your generated login ID: <span className="font-mono text-ink">admin@{formData.hostelName.toLowerCase().replace(/\s+/g, '').substring(0, 10)}</span>
            </p>
          )}
        </div>

        <div>
          <label htmlFor="adminName" className="block text-body-sm mb-2">Admin Name</label>
          <Input type="text" id="adminName" name="adminName" value={formData.adminName} onChange={handleChange} placeholder="Enter admin name" required />
        </div>

        <div>
          <label htmlFor="adminEmail" className="block text-body-sm mb-2">Personal Email (for recovery)</label>
          <Input type="email" id="adminEmail" name="adminEmail" value={formData.adminEmail} onChange={handleChange} placeholder="Enter email address" required />
        </div>

        <div>
          <label htmlFor="adminPassword" className="block text-body-sm mb-2">Password</label>
          <PasswordInput id="adminPassword" name="adminPassword" value={formData.adminPassword} onChange={handleChange} placeholder="Enter password" required />
        </div>

        <div>
          <label htmlFor="confirmPassword" className="block text-body-sm mb-2">Confirm Password</label>
          <PasswordInput id="confirmPassword" name="confirmPassword" value={formData.confirmPassword} onChange={handleChange} placeholder="Confirm password" required />
        </div>

        <Button variant="primary" type="submit" disabled={loading} className="w-full mt-6">
          {loading ? 'Creating Hostel...' : 'Complete Registration'}
        </Button>
        
        <p className="text-center text-muted text-body-sm mt-4">
          Already have an account? <Link to="/login" className="text-ink underline">Log in</Link>
        </p>
      </form>
    </AuthPage>
  );
}

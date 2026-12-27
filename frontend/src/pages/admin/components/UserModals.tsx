import React, { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import { Modal } from '../../../components/ui/modal'
import { Button } from '../../../components/ui/button'
import { Input } from '../../../components/ui/input'
import { Select } from '../../../components/ui/select'
import { useApi } from '../../../hooks/useApi'

const PERMISSIONS = ['MANAGE_USERS', 'MANAGE_MENU', 'MANAGE_ISSUES', 'MANAGE_SETTINGS']

function PermissionsField({ value, onChange }: { value: string[]; onChange: (permissions: string[]) => void }) {
  return (
    <div>
      <label className="block text-body-sm mb-2">Permissions</label>
      <div className="grid grid-cols-2 gap-2">
        {PERMISSIONS.map(p => (
          <label key={p} className="flex items-center gap-2 text-body-sm capitalize">
            <input
              type="checkbox"
              checked={value.includes(p)}
              onChange={(e) => onChange(e.target.checked ? [...value, p] : value.filter(x => x !== p))}
              className="rounded border-(--color-hairline) text-(--color-primary) focus:ring-(--color-primary)"
            />
            {p.replace('MANAGE_', '').toLowerCase()}
          </label>
        ))}
      </div>
    </div>
  )
}

interface PasswordModalProps {
  title: string
  account: { name?: string; username: string; rawPassword: string } | null
  onClose: () => void
}

/** Shows an account's password, once, for the admin to pass on. */
export function PasswordModal({ title, account, onClose }: PasswordModalProps) {
  return (
    <Modal isOpen={!!account} onClose={onClose} title={title}>
      <div className="p-4 sm:p-6 space-y-6">
        <div className="text-center">
          <p className="text-ink">{account?.name}</p>
          <p className="text-muted text-body-sm mb-4">Username: <span className="font-mono text-ink">{account?.username}</span></p>
          <p className="text-body-sm text-muted">Password: <span className="font-mono bg-surface-soft p-1 rounded text-ink">{account?.rawPassword}</span></p>
        </div>
        
        <div className="flex gap-3 pt-2">
          <Button className="w-full" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function CreateUserModal({ isOpen, onClose, onSuccess, currentUser }: any) {
  const { request } = useApi()
  const [form, setForm] = useState<any>({ role: 'STUDENT' })
  const [creating, setCreating] = useState(false)
  const [createdUser, setCreatedUser] = useState<any>(null)

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setCreating(true)
      const res = await request('/admin/users', 'POST', form)
      setCreatedUser({ ...res.user, rawPassword: res.rawPassword })
      setForm({ role: 'STUDENT' })
      onSuccess()
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to create user')
    } finally {
      setCreating(false)
    }
  }

  return (
    <>
      <Modal isOpen={isOpen && !createdUser} onClose={onClose} title="Create New User">
        <form onSubmit={submitCreate} className="p-4 sm:p-6 space-y-4" autoComplete="off">
          <div>
            <label className="block text-body-sm mb-1">Full Name <span className="text-muted">(Optional)</span></label>
            <Input
              autoComplete="off"
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-body-sm mb-1">Role</label>
            <Select
              className="w-full"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value, roomNo: '', permissions: [] })}
            >
              <option value="STUDENT">Student</option>
              {currentUser?.isPrimaryAdmin && <option value="ADMIN">Admin</option>}
            </Select>
          </div>
          {form.role === 'STUDENT' && (
            <div>
              <label className="block text-body-sm mb-1">Room No</label>
              <Input
                required
                value={form.roomNo || ''}
                onChange={(e) => setForm({ ...form, roomNo: e.target.value })}
              />
            </div>
          )}
          {form.role === 'ADMIN' && (
            <PermissionsField
              value={form.permissions || []}
              onChange={(permissions) => setForm({ ...form, permissions })}
            />
          )}
          <div>
            <label className="block text-body-sm mb-1">Username / Login ID <span className="text-muted">(Optional)</span></label>
            <Input
              autoComplete="off"
              value={form.username || ''}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              placeholder={form.role === 'STUDENT' ? 'Auto-generated based on room no' : 'Auto-generated if empty'}
            />
          </div>
          <div>
            <label className="block text-body-sm mb-1">Password <span className="text-muted">(Optional)</span></label>
            <Input
              type="text"
              autoComplete="new-password"
              value={form.password || ''}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Will use default password if empty"
            />
          </div>
          <div className="pt-2 flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create User'}
            </Button>
          </div>
        </form>
      </Modal>

      <PasswordModal title="User Created Successfully" account={createdUser} onClose={() => { setCreatedUser(null); onClose(); }} />
    </>
  )
}

export function EditUserModal({ isOpen, onClose, onSuccess, user }: any) {
  const { request } = useApi()
  const [editForm, setEditForm] = useState<any>({})
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    if (user && isOpen) {
      setEditForm({
        name: user.name || '',
        roomNo: user.roomNo || '',
        permissions: user.permissions || [],
      })
    }
  }, [user, isOpen])

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    try {
      setEditing(true)
      const res = await request(`/admin/users/${user._id}`, 'PUT', editForm)
      toast.success('User updated successfully')
      onSuccess(res.user)
      onClose()
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to update user')
    } finally {
      setEditing(false)
    }
  }

  return (
    <Modal isOpen={isOpen && !!user} onClose={onClose} title="Edit User">
      <form onSubmit={submitEdit} className="p-4 sm:p-6 space-y-4" autoComplete="off">
        <div>
          <label className="block text-body-sm mb-1">Full Name</label>
          <Input
            autoComplete="off"
            value={editForm.name || ''}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />
        </div>
        {user?.role === 'STUDENT' && (
          <div>
            <label className="block text-body-sm mb-1">Room No</label>
            <Input
              value={editForm.roomNo || ''}
              onChange={(e) => setEditForm({ ...editForm, roomNo: e.target.value })}
            />
          </div>
        )}
        {user?.role === 'ADMIN' && (
          <PermissionsField
            value={editForm.permissions || []}
            onChange={(permissions) => setEditForm({ ...editForm, permissions })}
          />
        )}
        <div className="bg-surface-soft p-3 rounded border border-hairline text-body-sm text-muted">
          <p><strong>Note:</strong> Usernames and Login IDs are permanent and cannot be changed.</p>
        </div>
        <div className="pt-2 flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={editing}>
            {editing ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

import React, { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import { Modal } from '../../../components/ui/modal'
import { Button } from '../../../components/ui/button'
import { Input } from '../../../components/ui/input'
import { Select } from '../../../components/ui/select'
import { Textarea } from '../../../components/ui/textarea'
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
      <div className="p-6 space-y-6">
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
        <form onSubmit={submitCreate} className="p-6 space-y-4" autoComplete="off">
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

interface SkippedRow {
  row: number
  name?: string
  roomNo?: string
  reason: string
}

/** Tells the admin how many accounts an import made. */
const announceCreated = (createdCount: number) => {
  if (createdCount === 0) toast.error('No users were created')
  else toast.success(`Successfully created ${createdCount} ${createdCount === 1 ? 'user' : 'users'}`)
}

/** Lists the rows an import could not use, so the admin can fix and import them again. */
function SkippedRowsModal({ skipped, onClose }: { skipped: SkippedRow[]; onClose: () => void }) {
  return (
    <Modal isOpen={skipped.length > 0} onClose={onClose} title="Some Rows Were Skipped">
      <div className="p-6 space-y-4">
        <p className="text-body-sm text-muted">
          No account was made for {skipped.length === 1 ? 'this row' : `these ${skipped.length} rows`}. Fix them and import them again.
        </p>
        <ul className="max-h-64 overflow-y-auto border border-hairline rounded divide-y divide-hairline text-body-sm">
          {skipped.map(s => (
            <li key={s.row} className="p-3">
              <span className="text-ink">Row {s.row}{[s.name, s.roomNo && `room ${s.roomNo}`].filter(Boolean).map(v => `, ${v}`).join('')}</span>
              <span className="block text-muted">{s.reason}</span>
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  )
}

interface ImportModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

interface ImportFormProps extends ImportModalProps {
  title: string
  placeholder: string
  textareaClassName: string
  submitLabel: string
  busyLabel: string
  errorMessage: string
  /** Turns the typed text into the accounts to create. */
  parse: (text: string) => { name?: string; roomNo?: string; role: string }[]
  /** Label and help shown above the text box. */
  children: React.ReactNode
}

/** A text box that creates many accounts at once, then lists any rows that were skipped. */
function ImportFormModal({
  isOpen, onClose, onSuccess, title, placeholder, textareaClassName, submitLabel, busyLabel, errorMessage, parse, children
}: ImportFormProps) {
  const { request } = useApi()
  const [text, setText] = useState('')
  const [importing, setImporting] = useState(false)
  const [skipped, setSkipped] = useState<SkippedRow[]>([])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return

    try {
      setImporting(true)
      const res = await request('/admin/users/bulk', 'POST', { users: parse(text) })
      announceCreated(res.createdCount)
      setSkipped(res.skipped)
      setText('')
      onSuccess()
      onClose()
    } catch (err: unknown) {
      toast.error((err as Error).message || errorMessage)
    } finally {
      setImporting(false)
    }
  }

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title={title}>
        <form onSubmit={submit} className="p-6 space-y-4">
          <div>
            {children}
            <Textarea
              required
              className={textareaClassName}
              placeholder={placeholder}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={importing || !text.trim()} className="w-full sm:w-auto px-6">
              {importing ? busyLabel : submitLabel}
            </Button>
          </div>
        </form>
      </Modal>
      <SkippedRowsModal skipped={skipped} onClose={() => setSkipped([])} />
    </>
  )
}

/** Reads room numbers separated by commas or new lines, including ranges such as A1-A50. */
const parseRooms = (text: string) => {
  const input = text.replace(/,/g, '\n')
  const lines = input.split('\n').map(l => l.trim()).filter(Boolean)

  const expandedRooms = lines.flatMap(line => {
    const match = line.match(/^([a-zA-Z\-_]*?)(\d+)\s*-\s*([a-zA-Z\-_]*?)(\d+)$/)
    if (match) {
      const prefix1 = match[1]
      const startNum = parseInt(match[2], 10)
      const prefix2 = match[3]
      const endNum = parseInt(match[4], 10)

      if ((prefix1 === prefix2 || prefix2 === '') && startNum <= endNum && endNum - startNum < 1000) {
        const result = []
        const padding = match[2].length
        for (let i = startNum; i <= endNum; i++) {
          let numStr = i.toString()
          if (match[2].startsWith('0') && numStr.length < padding) {
            numStr = numStr.padStart(padding, '0')
          }
          result.push(`${prefix1}${numStr}`)
        }
        return result
      }
    }
    return [line]
  })

  return expandedRooms.map(room => ({
    roomNo: room,
    role: 'STUDENT'
  }))
}

/** Reads lines of `Name, RoomNo, Role`. */
const parseUserLines = (text: string) =>
  text.split('\n').filter(l => l.trim()).map(line => {
    const parts = line.split(',').map(s => s.trim())
    return {
      name: parts[0],
      roomNo: parts[1] || undefined,
      role: (parts[2] || 'STUDENT').toUpperCase()
    }
  })

export function BulkCreateModal(props: ImportModalProps) {
  return (
    <ImportFormModal
      {...props}
      title="Generate Students"
      placeholder={'101, 102, 103\n104-110\nA1-A50'}
      textareaClassName="h-32"
      submitLabel="Generate"
      busyLabel="Generating..."
      errorMessage="Failed to bulk create users"
      parse={parseRooms}
    >
      <label className="block text-body-sm mb-1">
        Enter room numbers
      </label>
      <div className="bg-surface/50 border border-border/50 rounded-lg p-4 mb-4 text-body-sm text-muted">
        <h4 className="font-medium text-foreground mb-2 flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path></svg>
          How generation works
        </h4>
        <ul className="space-y-2 list-disc list-inside marker:text-border">
          <li><strong>Format:</strong> Enter room numbers separated by commas or newlines (e.g. <code className="bg-background px-1 py-0.5 rounded text-xs">101, 102</code>). Ranges are supported (e.g. <code className="bg-background px-1 py-0.5 rounded text-xs">A1-A20</code>).</li>
          <li><strong>Usernames:</strong> Automatically generated as <code className="bg-background px-1 py-0.5 rounded text-xs">room.index@domain</code> (e.g. <code className="bg-background px-1 py-0.5 rounded text-xs">101.1@hostel</code>).</li>
          <li><strong>Passwords:</strong> Uses your hostel's Default Password (configurable in Settings).</li>
          <li><strong>Profiles:</strong> Name and Email are left blank. Students can fill these in upon first login.</li>
        </ul>
      </div>
    </ImportFormModal>
  )
}

export function CsvImportModal(props: ImportModalProps) {
  return (
    <ImportFormModal
      {...props}
      title="Bulk Import Users"
      placeholder={'John Doe, 101, STUDENT\nJane Smith, 102\nAdmin Guy, , ADMIN'}
      textareaClassName="h-40"
      submitLabel="Import Users"
      busyLabel="Importing..."
      errorMessage="Failed to import users"
      parse={parseUserLines}
    >
      <label className="block text-body-sm mb-1">
        Enter users (one per line, format: <code>Name, RoomNo, Role</code>)
      </label>
      <p className="text-body-xs text-muted mb-2">Role defaults to STUDENT. Usernames are auto-generated if omitted. The default password is used if omitted.</p>
    </ImportFormModal>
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
      <form onSubmit={submitEdit} className="p-6 space-y-4" autoComplete="off">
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

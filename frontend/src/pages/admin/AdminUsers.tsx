import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { compareValues, useSort } from '../../hooks/useSort'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Badge } from '../../components/ui/badge'
import { ConfirmModal } from '../../components/ui/confirm-modal'
import { IconAction } from '../../components/ui/icon-action'
import { Pagination } from '../../components/ui/pagination'
import { SortableHead } from '../../components/ui/sortable-head'
import { TabBar } from '../../components/ui/tab-bar'
import { Trash2, Ban, CheckCircle, Pencil, KeyRound } from 'lucide-react'
import { CreateUserModal, EditUserModal, PasswordModal } from './components/UserModals'
import { BulkCreateModal, CsvImportModal } from './components/UserImportModals'

interface User {
  _id: string
  name: string
  username: string
  email?: string
  role: 'STUDENT' | 'ADMIN'
  roomNo?: string
  isActive: boolean
  isPrimaryAdmin?: boolean
  permissions?: string[]
}

const TABS: { value: User['role']; label: string }[] = [
  { value: 'STUDENT', label: 'Students' },
  { value: 'ADMIN', label: 'Admins' }
]
const ITEMS_PER_PAGE = 15

export default function AdminUsers() {
  const { request } = useApi()
  const { user: currentUser } = useAuth()

  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<User['role']>('STUDENT')
  const [currentPage, setCurrentPage] = useState(1)
  const { sortConfig, handleSort } = useSort()

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false)
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [resettingUser, setResettingUser] = useState<User | null>(null)
  const [resetAccount, setResetAccount] = useState<(User & { rawPassword: string }) | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)

  const fetchUsers = async () => {
    setLoading(true)
    try {
      const res = await request('/admin/users')
      setUsers(res.users)
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to load users')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchUsers()
  }, [])

  const handleDeleteUser = async () => {
    if (!deleteConfirmId) return
    try {
      await request(`/admin/users/${deleteConfirmId}`, 'DELETE')
      setUsers(users.filter(u => u._id !== deleteConfirmId))
      toast.success('User deleted. Any issues and reviews they submitted were kept.')
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to delete user')
    } finally {
      setDeleteConfirmId(null)
    }
  }

  const handleResetPassword = async () => {
    if (!resettingUser) return
    try {
      const res = await request(`/admin/users/${resettingUser._id}/reset-password`, 'POST')
      setResetAccount({ ...resettingUser, rawPassword: res.temporaryPassword })
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to reset password')
    } finally {
      setResettingUser(null)
    }
  }

  // Toggle User Status (Deactivate / Reactivate)
  const toggleUserStatus = async (user: User) => {
    try {
      const action = user.isActive ? 'deactivate' : 'reactivate'
      await request(`/admin/users/${user._id}/${action}`, 'PATCH')
      
      toast.success(`User ${action}d successfully`)
      setUsers(users.map(u => u._id === user._id ? { ...u, isActive: !u.isActive } : u))
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to update user status')
    }
  }

  const tabUsers = users.filter(u => u.role === activeTab)
  if (sortConfig) {
    const key = sortConfig.key as keyof User
    tabUsers.sort((a, b) => compareValues(a[key], b[key], sortConfig.direction))
  }
  const totalPages = Math.ceil(tabUsers.length / ITEMS_PER_PAGE)
  // Deleting the only user on the last page leaves that page empty.
  const page = Math.max(1, Math.min(currentPage, totalPages))
  const paginatedUsers = tabUsers.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE)
  const sortProps = { sortConfig, onSort: handleSort }

  return (
    <div className="space-y-6">
      <div className="flex flex-col-reverse sm:flex-row justify-between items-start sm:items-end border-b border-hairline mb-6 gap-3 sm:gap-0">
        <TabBar tabs={TABS} active={activeTab} onChange={(tab) => { setActiveTab(tab); setCurrentPage(1); }} />
        <div className="flex flex-wrap gap-2 pb-2 w-full sm:w-auto">
          {activeTab === 'STUDENT' && (
            <Button onClick={() => setIsCsvModalOpen(true)} variant="secondary">
              Bulk Import CSV
            </Button>
          )}
          {activeTab === 'STUDENT' && (
            <Button onClick={() => setIsBulkModalOpen(true)} variant="secondary">
              Generate Students
            </Button>
          )}
          <Button onClick={() => setIsCreateModalOpen(true)}>
            Add User
          </Button>
        </div>
      </div>

      {loading && <div className="p-8 text-center text-body text-muted">Loading users...</div>}

      {!loading && tabUsers.length === 0 && (
        <div className="p-8 text-center text-body text-muted">No {activeTab.toLowerCase()}s found.</div>
      )}

      {!loading && tabUsers.length > 0 && (
        <Card className="overflow-hidden flex flex-col">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            totalItems={tabUsers.length}
            itemsPerPage={ITEMS_PER_PAGE}
          />
        <Table>
          <TableHeader>
            <TableRow>
              <SortableHead label="Name" sortKey="name" className="w-[20%] hover:bg-surface" {...sortProps} />
              <SortableHead label="Username" sortKey="username" className="w-[15%] hover:bg-surface" {...sortProps} />
              <SortableHead label="Email" sortKey="email" className="w-[25%] hover:bg-surface" {...sortProps} />
              {activeTab === 'STUDENT' ? (
                <SortableHead label="Room No" sortKey="roomNo" className="w-[20%] hover:bg-surface" {...sortProps} />
              ) : (
                <TableHead className="w-[20%]">Permissions</TableHead>
              )}
              <SortableHead label="Status" sortKey="isActive" className="w-[10%] min-w-[100px] hover:bg-surface" {...sortProps} />
              <TableHead className="w-[10%] min-w-[100px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedUsers.map(user => (
              <TableRow key={user._id}>
              <TableCell className="text-ink">{user.name}</TableCell>
              <TableCell className="text-muted font-mono">{user.username}</TableCell>
              <TableCell className="text-muted">
                {user.email || <span className="text-muted">Not provided</span>}
              </TableCell>
              {activeTab === 'STUDENT' ? (
                <TableCell className="text-muted">
                  {user.roomNo ? <span className="font-mono">{user.roomNo}</span> : 'N/A'}
                </TableCell>
              ) : (
                <TableCell className="text-muted">
                  {user.isPrimaryAdmin ? (
                    <Badge variant="default">Primary Admin</Badge>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {user.permissions && user.permissions.length > 0 ? (
                        user.permissions.map(p => (
                          <Badge key={p} variant="outline">{p.replace('MANAGE_', '')}</Badge>
                        ))
                      ) : (
                        <span className="text-muted">No permissions</span>
                      )}
                    </div>
                  )}
                </TableCell>
              )}
              <TableCell>
                {user.isActive ? (
                  <span className="text-semantic-success">Active</span>
                ) : (
                  <span className="text-muted">Inactive</span>
                )}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  {user._id !== currentUser?.id && !(user.role === 'ADMIN' && user.username.startsWith('admin@')) && (
                    <>
                      <IconAction icon={Pencil} title="Edit User" tone="primary" onClick={() => setEditingUser(user)} />
                      {(user.role === 'STUDENT' || currentUser?.isPrimaryAdmin) && (
                        <IconAction icon={KeyRound} title="Reset Password" tone="primary" onClick={() => setResettingUser(user)} />
                      )}
                      <button
                        onClick={() => toggleUserStatus(user)}
                        className={`inline-flex items-center justify-center w-11 h-11 sm:w-8 sm:h-8 rounded transition-colors ${user.isActive ? 'text-muted hover:text-(--color-semantic-warning) hover:bg-(--color-semantic-warning)/10' : 'text-semantic-success hover:bg-semantic-success/10'}`} 
                        title={user.isActive ? "Deactivate User" : "Reactivate User"}
                      >
                        {user.isActive ? <Ban className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                      </button>
                      <IconAction icon={Trash2} title="Delete User" tone="error" onClick={() => setDeleteConfirmId(user._id)} />
                    </>
                  )}
                </div>
              </TableCell>
            </TableRow>
            ))}
          </TableBody>
        </Table>
        </Card>
      )}

      <CreateUserModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={fetchUsers}
        currentUser={currentUser}
      />

      <BulkCreateModal
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        onSuccess={fetchUsers}
      />

      <CsvImportModal
        isOpen={isCsvModalOpen}
        onClose={() => setIsCsvModalOpen(false)}
        onSuccess={fetchUsers}
      />

      <EditUserModal
        isOpen={!!editingUser}
        onClose={() => setEditingUser(null)}
        onSuccess={(updatedUser: any) => {
          setUsers(users.map(u => (u._id === updatedUser._id ? { ...u, ...updatedUser } : u)))
        }}
        user={editingUser}
      />

      <ConfirmModal
        isOpen={!!resettingUser}
        onClose={() => setResettingUser(null)}
        onConfirm={handleResetPassword}
        title="Reset Password"
        message={`Give ${resettingUser?.name || resettingUser?.username} a temporary password? Their old one stops working, and they must choose a new one when they sign in.`}
        confirmLabel="Reset Password"
      />

      <PasswordModal title="Temporary Password" account={resetAccount} onClose={() => setResetAccount(null)} />

      <ConfirmModal
        isOpen={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={handleDeleteUser}
        title="Delete User"
        message="Are you sure you want to permanently delete this user? Their votes are deleted too, but any issues and reviews they submitted are kept. This action cannot be undone."
        confirmLabel="Delete"
        danger
      />
    </div>
  )
}

import { useState } from 'react'
import toast from 'react-hot-toast'
import { Button } from '../../../../components/ui/button'
import { Card } from '../../../../components/ui/card'
import { Input } from '../../../../components/ui/input'
import { Modal } from '../../../../components/ui/modal'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'

/** Deletes the whole hostel, after the primary admin types DELETE and their password. */
export function DeleteHostel() {
  const { request } = useApi()
  const { logout } = useAuth()
  const [deleteHostelModal, setDeleteHostelModal] = useState(false)
  const [deleteHostelConfirm, setDeleteHostelConfirm] = useState('')
  const [deleteHostelPassword, setDeleteHostelPassword] = useState('')
  const [deletingHostel, setDeletingHostel] = useState(false)

  const handleDeleteHostel = async () => {
    if (deleteHostelConfirm !== 'DELETE') {
      toast.error('Please type DELETE to confirm.')
      return
    }
    try {
      setDeletingHostel(true)
      await request('/admin/settings/hostel', 'DELETE', { password: deleteHostelPassword })
      toast.success('Hostel deleted successfully')
      logout()
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete hostel')
    } finally {
      setDeletingHostel(false)
      setDeleteHostelModal(false)
      setDeleteHostelPassword('')
    }
  }

  return (
    <>
      <Card className="p-4 sm:p-6 border-(--color-semantic-error) bg-(--color-semantic-error)/5">
        <h2 className="text-card-title text-(--color-semantic-error) mb-4">Danger Zone</h2>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-body-sm text-ink max-w-2xl">
            Permanently delete this hostel and all associated data, including users, dishes, menus, and issues. This action cannot be undone.
          </p>
          <Button 
            variant="danger"
            onClick={() => setDeleteHostelModal(true)}
          >
            Delete Hostel
          </Button>
        </div>
      </Card>

      <Modal isOpen={deleteHostelModal} onClose={() => setDeleteHostelModal(false)} title="Delete Hostel">
        <div className="p-4 sm:p-6">
          <p className="text-body text-ink mb-4">
            Are you absolutely sure you want to permanently delete this hostel? All data will be wiped out.
          </p>
          <div className="bg-(--color-semantic-error)/10 text-(--color-semantic-error) p-3 rounded text-body-sm mb-4">
            <strong>Warning:</strong> This action is irreversible. Please type <strong>DELETE</strong> and enter your password to confirm. Only the primary admin can do this.
            <div className="mt-3">
              <Input
                type="text"
                placeholder="Type DELETE"
                value={deleteHostelConfirm}
                onChange={e => setDeleteHostelConfirm(e.target.value)}
              />
            </div>
            <div className="mt-3">
              <Input
                type="password"
                placeholder="Your password"
                autoComplete="current-password"
                value={deleteHostelPassword}
                onChange={e => setDeleteHostelPassword(e.target.value)}
              />
            </div>
          </div>
          <div className="flex gap-3 justify-end">
            <Button variant="secondary" onClick={() => setDeleteHostelModal(false)}>Cancel</Button>
            <Button 
              variant="danger" 
              onClick={handleDeleteHostel}
              disabled={deletingHostel || deleteHostelConfirm !== 'DELETE' || !deleteHostelPassword}
            >
              {deletingHostel ? 'Deleting...' : 'Permanently Delete'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}

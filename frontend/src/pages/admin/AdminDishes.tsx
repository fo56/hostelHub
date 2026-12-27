import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Pencil, Trash2, CheckCircle, XCircle, Ban } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { logError } from '@/lib/logger'
import { compareValues, useSort } from '@/hooks/useSort'
import { ItemClassBadge, ScoreBar, StarRating, VoteCount } from '@/components/common/DishCells'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { IconAction } from '@/components/ui/icon-action'
import { SortableHead } from '@/components/ui/sortable-head'
import { TabBar } from '@/components/ui/tab-bar'
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ApproveDishModal, DishFormModal, DishReasonModal, DishReviewsModal } from './components/DishModals'

type TabType = 'ACTIVE' | 'UNDER_REVIEW' | 'INACTIVE'

const TABS: { value: TabType; label: string }[] = [
  { value: 'ACTIVE', label: 'Approved Dishes' },
  { value: 'UNDER_REVIEW', label: 'Pending Dishes' },
  { value: 'INACTIVE', label: 'Rejected Dishes' }
]
const EMPTY_LABEL: Record<TabType, string> = { ACTIVE: 'approved', UNDER_REVIEW: 'pending', INACTIVE: 'rejected' }

const MEAL_ORDER: Record<string, number> = { Breakfast: 1, Lunch: 2, Snack: 3, Dinner: 4 }
const CLASS_ORDER: Record<string, number> = { FIXED: 1, ROTATING: 2 }

/** Default order, also used to break ties: by meal, then fixed before rotating, then name. */
const compareByMeal = (a: any, b: any) =>
  (MEAL_ORDER[a.mealType] || 99) - (MEAL_ORDER[b.mealType] || 99) ||
  (CLASS_ORDER[a.itemClass] || 99) - (CLASS_ORDER[b.itemClass] || 99) ||
  (a.name || '').localeCompare(b.name || '')

const sortValue = (dish: any, key: string) => (key === 'suggestedBy' ? dish.suggestedBy?.name : dish[key])

/** The one dialog that can be open, and the dish it is about. */
type OpenModal =
  | { type: 'form'; dish: any | null }
  | { type: 'delete' | 'approve' | 'reject' | 'deactivate'; dishId: string }
  | { type: 'reviews'; dish: any; reviews: any[]; loading: boolean }

export default function AdminDishes() {
  const { request } = useApi()
  const [activeTab, setActiveTab] = useState<TabType>('ACTIVE')
  const [dishes, setDishes] = useState<any[]>([])
  const [dishStats, setDishStats] = useState<any[]>([])
  const [totalVoters, setTotalVoters] = useState(0)
  const [mealPlan, setMealPlan] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const { sortConfig, handleSort } = useSort()
  const [modal, setModal] = useState<OpenModal | null>(null)
  const closeModal = () => setModal(null)

  useEffect(() => {
    request('/admin/settings/options')
      .then((data) => setMealPlan(data?.mealPlan || []))
      .catch((err) => logError('APP', 'Failed to load settings', err))
  }, [])

  useEffect(() => {
    loadDishes()
  }, [activeTab])

  const loadDishes = async () => {
    setLoading(true)
    try {
      if (activeTab === 'ACTIVE') {
        const [dishesData, stats] = await Promise.all([
          request(`/admin/dishes?status=${activeTab}`),
          request('/admin/reviews/stats')
        ])
        setTotalVoters(stats?.totalVoters || 0)
        setDishStats(stats?.dishStats || [])
        // Votes come from votingStats because dishStats only covers dishes that have reviews.
        const votes = new Map((stats?.votingStats || []).map((v: any) => [v._id, v.totalVotes]))
        setDishes((dishesData || []).map((d: any) => ({ ...d, totalVotes: votes.get(d._id) || 0 })))
      } else {
        const data = await request(`/admin/dishes?status=${activeTab}`)
        setDishes(data || [])
      }
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to fetch dishes')
    } finally {
      setLoading(false)
    }
  }

  const sortedDishes = [...dishes].sort((a, b) => {
    if (!sortConfig) return compareByMeal(a, b)
    const { key, direction } = sortConfig
    return compareValues(sortValue(a, key), sortValue(b, key), direction) || compareByMeal(a, b)
  })

  const openReviews = async (dish: any) => {
    setModal({ type: 'reviews', dish, reviews: [], loading: true })
    let reviews: any[] = []
    try {
      const data = await request(`/admin/reviews?dishId=${dish._id}`)
      reviews = data?.reviews || []
    } catch (err: any) {
      toast.error(err.message || 'Failed to fetch reviews')
    }
    // Skip the update if the dialog was closed, or replaced by another, while loading.
    setModal((current) => (current?.type === 'reviews' && current.dish === dish ? { ...current, reviews, loading: false } : current))
  }

  /** Runs a change to one dish, reports the result, then closes the dialog it came from. */
  const changeDish = async (change: () => Promise<unknown>, success: string, failure: string) => {
    try {
      await change()
      toast.success(success)
      loadDishes()
    } catch (err: unknown) {
      toast.error((err as Error).message || failure)
    } finally {
      setModal((current) => (current === modal ? null : current))
    }
  }

  const deleteDish = (id: string) =>
    changeDish(() => request(`/admin/dishes/${id}`, 'DELETE'), 'Dish deleted successfully!', 'Failed to delete dish')

  const approve = (id: string, scores: { priceScore: number; healthScore: number }) =>
    changeDish(() => request(`/admin/dishes/${id}/approve`, 'POST', scores), 'Dish approved successfully!', 'Failed to approve dish')

  const reject = (id: string, reason: string) =>
    changeDish(() => request(`/admin/dishes/${id}/reject`, 'POST', { reason }), 'Dish rejected successfully!', 'Failed to reject dish')

  const deactivate = (id: string, note: string) =>
    changeDish(
      () => request(`/admin/dishes/${id}/toggle-status`, 'PATCH', { status: 'INACTIVE', note }),
      'Dish deactivated successfully!',
      'Failed to deactivate dish'
    )

  const reactivate = (id: string) =>
    changeDish(
      () => request(`/admin/dishes/${id}/toggle-status`, 'PATCH', { status: 'ACTIVE', note: '' }),
      'Dish reactivated!',
      'Failed to change dish status'
    )

  const sortProps = { sortConfig, onSort: handleSort }

  return (
    <div className="space-y-4">
      <div className="flex flex-col-reverse sm:flex-row justify-between items-start sm:items-end border-b border-hairline gap-3 sm:gap-0">
        <TabBar tabs={TABS} active={activeTab} onChange={setActiveTab} />
        <div className="pb-2 w-full sm:w-auto">
          <Button variant="primary" className="h-9 w-full sm:w-auto" onClick={() => setModal({ type: 'form', dish: null })}>
            + Add New Dish
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-body text-muted">Loading dishes...</div>
      ) : dishes.length === 0 ? (
        <div className="p-8 text-center text-body text-muted">No {EMPTY_LABEL[activeTab]} dishes found.</div>
      ) : (
        <Card className="overflow-hidden shadow-none border-hairline">
          <div className="overflow-auto w-full max-h-[75vh] custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <TableHeader className="sticky top-0 z-20 bg-surface-soft shadow-sm">
                <TableRow className="bg-surface-soft hover:bg-surface-soft">
                  <SortableHead
                    label="Name"
                    sortKey="name"
                    className="hover:bg-surface w-1/4 sticky left-0 z-30 bg-surface-soft shadow-[1px_0_0_0_var(--color-hairline)]"
                    {...sortProps}
                  />
                  <SortableHead label="Meal Type" sortKey="mealType" {...sortProps} />
                  <SortableHead label="Fixed" sortKey="itemClass" {...sortProps} />
                  <SortableHead label="Category" sortKey="category" {...sortProps} />
                  {activeTab === 'ACTIVE' && (
                    <>
                      <SortableHead label="Price" sortKey="priceScore" {...sortProps} />
                      <SortableHead label="Health" sortKey="healthScore" {...sortProps} />
                    </>
                  )}
                  <TableHead className="text-center">Tags</TableHead>
                  {activeTab === 'ACTIVE' && (
                    <>
                      <TableHead className="text-center">Rating</TableHead>
                      <SortableHead label="Votes" sortKey="totalVotes" {...sortProps} />
                      <TableHead className="text-center">Reviews</TableHead>
                    </>
                  )}
                  {activeTab === 'UNDER_REVIEW' && <SortableHead label="Suggested By" sortKey="suggestedBy" {...sortProps} />}
                  {activeTab === 'INACTIVE' && <TableHead className="text-center">Reason</TableHead>}
                  <TableHead className="text-center">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedDishes.map((d) => {
                  const stats = dishStats.find((s) => s._id === d._id)
                  const tags = d.tags?.join(', ')
                  const compact = activeTab === 'INACTIVE' ? 'py-2' : ''

                  return (
                    <TableRow
                      key={d._id}
                      className={`transition-colors hover:bg-surface-soft ${activeTab === 'ACTIVE' ? 'cursor-pointer' : ''}`}
                      onClick={() => { if (activeTab === 'ACTIVE') openReviews(d) }}
                    >
                      <TableCell className="text-ink text-center whitespace-nowrap sticky left-0 z-10 bg-canvas group-hover:bg-surface-soft shadow-[1px_0_0_0_var(--color-hairline)]">{d.name}</TableCell>
                      <TableCell className="text-muted text-center whitespace-nowrap">{d.mealType}</TableCell>
                      <TableCell className="text-muted text-center"><ItemClassBadge itemClass={d.itemClass} /></TableCell>
                      <TableCell className="text-muted text-center">{d.category || '-'}</TableCell>
                      {activeTab === 'ACTIVE' && (
                        <>
                          <TableCell className="text-center"><ScoreBar label="Price" score={d.priceScore} /></TableCell>
                          <TableCell className="text-center"><ScoreBar label="Health" score={d.healthScore} /></TableCell>
                        </>
                      )}
                      <TableCell className={`text-center truncate max-w-[150px] ${compact}`} title={tags}>{tags || '—'}</TableCell>
                      {activeTab === 'ACTIVE' && (
                        <>
                          <TableCell className="text-center font-mono text-data text-semantic-warning">
                            <StarRating rating={stats?.averageRating?.toFixed(1)} />
                          </TableCell>
                          <TableCell className="text-center"><VoteCount votes={d.totalVotes} voters={totalVoters} /></TableCell>
                          <TableCell className="text-center text-muted">{stats?.totalReviews || 0}</TableCell>
                        </>
                      )}
                      {activeTab === 'UNDER_REVIEW' && (
                        <TableCell className="text-muted text-center">{d.suggestedBy?.name || '—'}</TableCell>
                      )}
                      {activeTab === 'INACTIVE' && (
                        <TableCell className="text-muted py-2 text-center truncate max-w-[150px]" title={d.rejectionReason}>{d.rejectionReason || '—'}</TableCell>
                      )}
                      <TableCell className={`text-center ${compact}`}>
                        <div className="flex items-center justify-center gap-1">
                          {activeTab === 'ACTIVE' && (
                            <>
                              <IconAction icon={Ban} title="Deactivate" tone="warning" onClick={() => setModal({ type: 'deactivate', dishId: d._id })} />
                              <IconAction icon={Pencil} title="Edit" tone="neutral" onClick={() => setModal({ type: 'form', dish: d })} />
                              <IconAction icon={Trash2} title="Delete" tone="error" onClick={() => setModal({ type: 'delete', dishId: d._id })} />
                            </>
                          )}
                          {activeTab === 'UNDER_REVIEW' && (
                            <>
                              <IconAction icon={CheckCircle} title="Approve" tone="success" onClick={() => setModal({ type: 'approve', dishId: d._id })} />
                              <IconAction icon={XCircle} title="Reject" tone="error" onClick={() => setModal({ type: 'reject', dishId: d._id })} />
                            </>
                          )}
                          {activeTab === 'INACTIVE' && (
                            <>
                              <IconAction icon={CheckCircle} title="Reactivate" tone="success" onClick={() => reactivate(d._id)} />
                              <IconAction icon={Trash2} title="Delete Permanently" tone="error" onClick={() => setModal({ type: 'delete', dishId: d._id })} />
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </table>
          </div>
        </Card>
      )}

      {modal?.type === 'form' && (
        <DishFormModal dish={modal.dish} mealPlan={mealPlan} onClose={closeModal} onSaved={loadDishes} />
      )}
      {modal?.type === 'delete' && (
        <ConfirmModal
          isOpen
          onClose={closeModal}
          onConfirm={() => deleteDish(modal.dishId)}
          title="Delete Dish"
          message="Are you sure you want to permanently delete this dish? This action cannot be undone."
          confirmLabel="Delete"
          confirmClassName="bg-(--color-semantic-error) hover:bg-(--color-semantic-error)/90 border-(--color-semantic-error)"
        />
      )}
      {modal?.type === 'approve' && (
        <ApproveDishModal onClose={closeModal} onApprove={(scores) => approve(modal.dishId, scores)} />
      )}
      {modal?.type === 'reject' && (
        <DishReasonModal
          title="Reject Dish"
          label="Reason for Rejection"
          placeholder="Too expensive to prepare, unhygienic..."
          requiredMessage="Rejection reason is required."
          confirmLabel="Reject"
          confirmClassName="bg-(--color-semantic-error) hover:bg-(--color-semantic-error)/90 border-(--color-semantic-error)"
          onClose={closeModal}
          onConfirm={(reason) => reject(modal.dishId, reason)}
        />
      )}
      {modal?.type === 'deactivate' && (
        <DishReasonModal
          title="Deactivate Dish"
          label="Reason for Deactivation (Visible to Students)"
          placeholder="Out of season, temporarily unavailable..."
          requiredMessage="Deactivation reason is required."
          confirmLabel="Deactivate"
          confirmClassName="bg-(--color-semantic-warning) hover:bg-(--color-semantic-warning)/90 border-(--color-semantic-warning)"
          onClose={closeModal}
          onConfirm={(reason) => deactivate(modal.dishId, reason)}
        />
      )}
      {modal?.type === 'reviews' && (
        <DishReviewsModal dish={modal.dish} reviews={modal.reviews} loading={modal.loading} onClose={closeModal} />
      )}
    </div>
  )
}

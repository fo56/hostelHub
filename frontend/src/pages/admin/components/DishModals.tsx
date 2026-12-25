import React, { useState } from 'react'
import toast from 'react-hot-toast'
import { Modal } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useApi } from '@/hooks/useApi'

// Each modal here is mounted only while it is open, so its form starts fresh every time.

interface DishFormModalProps {
  /** The dish to edit, or null to add a new one. */
  dish: any | null
  mealPlan: any[]
  onClose: () => void
  onSaved: () => void
}

export function DishFormModal({ dish, mealPlan, onClose, onSaved }: DishFormModalProps) {
  const { request } = useApi()
  const [formData, setFormData] = useState({
    name: dish?.name ?? '',
    mealType: dish?.mealType ?? (mealPlan[0]?.mealName || 'Lunch'),
    category: dish?.category ?? (mealPlan[0]?.categories?.[0]?.categoryName || 'Main Course'),
    tags: dish?.tags?.join(', ') ?? '',
    priceScore: dish?.priceScore || 3,
    healthScore: dish?.healthScore || 3,
    itemClass: dish?.itemClass || 'ROTATING'
  })

  const categoriesOf = (mealName: string) => mealPlan.find((m) => m.mealName === mealName)?.categories

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const payload = {
        ...formData,
        tags: formData.tags ? formData.tags.split(',').map((t: string) => t.trim()) : []
      }

      if (dish) {
        await request(`/admin/dishes/${dish._id}`, 'PUT', payload)
        toast.success('Dish updated successfully!')
      } else {
        await request('/admin/dishes', 'POST', payload)
        toast.success('Dish created successfully!')
      }

      onClose()
      onSaved()
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to save dish')
    }
  }

  return (
    <Modal isOpen onClose={onClose} title={dish ? 'Edit Dish' : 'Add New Dish'}>
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div>
          <label className="block text-body-sm mb-1.5">Dish Name</label>
          <Input
            type="text"
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="e.g. Paneer Butter Masala"
          />
        </div>

        <div className="grid grid-cols-2 gap-5">
          <div>
            <label className="block text-body-sm mb-1.5">Meal Type</label>
            <Select
              value={formData.mealType}
              onChange={(e) => {
                const mealType = e.target.value
                setFormData({ ...formData, mealType, category: categoriesOf(mealType)?.[0]?.categoryName || '' })
              }}
              className="w-full"
            >
              {mealPlan.map((m) => (
                <option key={m.mealName} value={m.mealName}>{m.mealName}</option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-body-sm mb-1.5">Category</label>
            <Select
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              className="w-full"
            >
              {categoriesOf(formData.mealType)?.map((cat: any) => (
                <option key={cat.categoryName} value={cat.categoryName}>{cat.categoryName}</option>
              )) || <option value="">Select Meal Type</option>}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-5">
          <div>
            <label className="block text-body-sm mb-1.5">Schedule Type</label>
            <Select
              value={formData.itemClass}
              onChange={(e) => setFormData({ ...formData, itemClass: e.target.value })}
              className="w-full"
            >
              <option value="FIXED">Fixed Daily</option>
              <option value="ROTATING">Rotating (Occasional)</option>
            </Select>
          </div>

          <div>
            <label className="block text-body-sm mb-1.5">Tags <span className="text-muted text-body-xs ml-1">(Comma separated)</span></label>
            <Input
              type="text"
              value={formData.tags}
              onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
              placeholder="e.g. spicy, vegan, sweet"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-5">
          {([['priceScore', 'Price Score'], ['healthScore', 'Health Score']] as const).map(([field, label]) => (
            <div key={field}>
              <label className="block text-body-sm mb-1.5 flex items-center justify-between">
                <span>{label}</span>
                <span className="text-muted text-body-xs bg-surface px-1.5 py-0.5 rounded">1-5</span>
              </label>
              <Input
                type="number"
                min="1"
                max="5"
                value={formData[field]}
                onChange={(e) => setFormData({ ...formData, [field]: Number(e.target.value) })}
              />
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-3 pt-4">
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            {dish ? 'Save Changes' : 'Create Dish'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

interface ApproveDishModalProps {
  onClose: () => void
  onApprove: (scores: { priceScore: number; healthScore: number }) => void
}

export function ApproveDishModal({ onClose, onApprove }: ApproveDishModalProps) {
  const [scores, setScores] = useState({ priceScore: 3, healthScore: 3 })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (Object.values(scores).some((score) => Number.isNaN(score) || score < 1 || score > 5)) {
      toast.error('Invalid score. Price and Health scores must be numbers between 1 and 5.')
      return
    }
    onApprove(scores)
  }

  return (
    <Modal isOpen onClose={onClose} title="Approve Dish">
      <div className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-body-sm text-muted">Assign initial price and health scores for this suggested dish.</p>
          <div className="grid grid-cols-2 gap-4">
            {([['priceScore', 'Price Score (1–5)'], ['healthScore', 'Health Score (1–5)']] as const).map(([field, label]) => (
              <div key={field}>
                <label className="block text-body-sm text-muted mb-1">{label}</label>
                <Input
                  type="number"
                  min="1"
                  max="5"
                  required
                  value={scores[field]}
                  onChange={(e) => setScores({ ...scores, [field]: Number(e.target.value) })}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end space-x-2 pt-4 border-t border-hairline mt-6">
            <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
            <Button variant="primary" type="submit" className="bg-(--color-semantic-success) hover:bg-(--color-semantic-success)/90 border-(--color-semantic-success)">Approve</Button>
          </div>
        </form>
      </div>
    </Modal>
  )
}

interface DishReasonModalProps {
  title: string
  label: string
  placeholder: string
  requiredMessage: string
  confirmLabel: string
  confirmClassName: string
  onClose: () => void
  onConfirm: (reason: string) => void
}

/** Asks for the reason a dish is being rejected or deactivated. */
export function DishReasonModal({
  title,
  label,
  placeholder,
  requiredMessage,
  confirmLabel,
  confirmClassName,
  onClose,
  onConfirm
}: DishReasonModalProps) {
  const [reason, setReason] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!reason.trim()) {
      toast.error(requiredMessage)
      return
    }
    onConfirm(reason)
  }

  return (
    <Modal isOpen onClose={onClose} title={title}>
      <div className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-body-sm text-muted mb-1">{label}</label>
            <Input
              type="text"
              required
              placeholder={placeholder}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end space-x-2 pt-4 border-t border-hairline mt-6">
            <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
            <Button variant="primary" type="submit" className={confirmClassName}>{confirmLabel}</Button>
          </div>
        </form>
      </div>
    </Modal>
  )
}

interface DishReviewsModalProps {
  dish: any
  reviews: any[]
  loading: boolean
  onClose: () => void
}

export function DishReviewsModal({ dish, reviews, loading, onClose }: DishReviewsModalProps) {
  return (
    <Modal isOpen onClose={onClose} title={`Reviews for ${dish.name || 'Dish'}`}>
      <div className="p-4 max-h-[60vh] overflow-y-auto custom-scrollbar">
        {loading ? (
          <div className="text-center text-muted text-body py-8">Loading reviews...</div>
        ) : reviews.length === 0 ? (
          <div className="text-center text-muted text-body py-8">No reviews yet for this dish.</div>
        ) : (
          <div className="space-y-4">
            {reviews.map((r) => (
              <div key={r._id} className="p-4 bg-surface-soft border border-hairline rounded flex flex-col gap-2">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-ink block">{r.studentId?.name || 'Unknown Student'}</span>
                    <span className="text-caption text-muted">{new Date(r.createdAt).toLocaleString()}</span>
                  </div>
                  <span className="text-body-sm font-mono text-semantic-warning bg-semantic-warning/10 px-2 py-1 rounded">★ {r.rating}</span>
                </div>
                {r.comment && <p className="text-body-sm text-ink mt-1 italic leading-relaxed">"{r.comment}"</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

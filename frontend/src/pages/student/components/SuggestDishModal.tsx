import { useState } from 'react'
import toast from 'react-hot-toast'
import { useApi } from '../../../hooks/useApi'
import { Button } from '../../../components/ui/button'
import { Input } from '../../../components/ui/input'
import { Modal } from '../../../components/ui/modal'
import { Select } from '../../../components/ui/select'

/** The form a student uses to suggest a new dish. An admin reviews it. */
export function SuggestDishModal({ isOpen, onClose, mealPlan }: { isOpen: boolean, onClose: () => void, mealPlan: any[] }) {
  const { request } = useApi()
  const [name, setName] = useState('')
  const [mealType, setMealType] = useState('')
  const [category, setCategory] = useState('')
  const [tags, setTags] = useState('')
  const [loading, setLoading] = useState(false)

  if (!isOpen) return null

  const submit = async () => {
    if (!name || !mealType || !category) {
      toast.error('Name, meal type, and category are required')
      return
    }
    setLoading(true)
    try {
      const tagsArray = tags.split(',').map(tag => tag.trim()).filter(Boolean)
      await request('/dishes', 'POST', {
        name,
        mealType,
        category,
        tags: tagsArray
      })
      toast.success('Dish suggestion submitted for review')
      setName('')
      setMealType('')
      setCategory('')
      setTags('')
      onClose()
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to suggest dish')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Suggest a Dish">
      <div className="p-4 sm:p-6 space-y-4">
        <div>
          <label className="block text-body-sm mb-1">Dish Name</label>
          <Input
            placeholder="Paneer Tikka"
            value={name}
            onChange={e => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-body-sm mb-1">Meal Type</label>
          <Select
            className="w-full"
            value={mealType}
            onChange={e => {
              setMealType(e.target.value)
              setCategory('') // reset category when meal changes
            }}
          >
            <option value="">Select meal</option>
            {mealPlan.map(meal => (
              <option key={meal.mealName} value={meal.mealName}>{meal.mealName}</option>
            ))}
          </Select>
        </div>
        <div>
          <label className="block text-body-sm mb-1">Category</label>
          <Select
            className="w-full"
            value={category}
            onChange={e => setCategory(e.target.value)}
            disabled={!mealType}
          >
            <option value="">Select category</option>
            {mealPlan.find(m => m.mealName === mealType)?.categories.map((cat: any) => (
              <option key={cat.categoryName} value={cat.categoryName}>{cat.categoryName}</option>
            ))}
          </Select>
        </div>
        <div>
          <label className="block text-body-sm mb-1">Tags (comma separated)</label>
          <Input
            placeholder="spicy, dry, special"
            value={tags}
            onChange={e => setTags(e.target.value)}
          />
        </div>
        <Button onClick={submit} disabled={loading} className="w-full mt-4">
          {loading ? 'Submitting...' : 'Submit Suggestion'}
        </Button>
      </div>
    </Modal>
  )
}

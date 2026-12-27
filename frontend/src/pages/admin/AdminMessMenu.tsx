import { lazy, Suspense, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useApi } from '../../hooks/useApi'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Modal } from '../../components/ui/modal'
import { MenuHistoryModal } from './components/MenuHistoryModal'
import { MenuSlotsTable } from './components/MenuSlotsTable'

// The chart library is large, so it loads only when the trend is opened.
const RatingTrendModal = lazy(() => import('./components/RatingTrendModal'))

export default function AdminMessMenu() {
  const { request } = useApi()
  const [menuVariants, setMenuVariants] = useState<any[]>([])
  const [menu, setMenu] = useState<any>(null)
  const [publishing, setPublishing] = useState(false)
  const [showTrendModal, setShowTrendModal] = useState(false)
  
  // Voting stats state
  const [totalVoters, setTotalVoters] = useState<number>(0)
  const [totalStudents, setTotalStudents] = useState<number>(0)
  const [requestsNewMenu, setRequestsNewMenu] = useState<number>(0)
  const [generating, setGenerating] = useState<boolean>(false)

  // Reviews stats
  const [trendStats, setTrendStats] = useState<any[]>([])

  const [showHistoryModal, setShowHistoryModal] = useState(false)

  const fetchMenuData = () => {
    // The preview is a list of menus, or null when the hostel has none yet.
    request('/admin/menu/preview').then((res: any[] | null) => {
      const variants = res || []
      setMenuVariants(variants)
      setMenu((prev: any) => {
        const selected = variants.find((m) => m._id === prev?._id) || variants[0] || null
        if (selected?.solverFailures?.length > 0) {
          setTimeout(() => toast.error(`Solver Warnings:\n${selected.solverFailures.join('\n')}`, { duration: 6000 }), 500)
        }
        return selected
      })
    }).catch((err: any) => {
      toast.error(err.message || 'Failed to fetch menu')
    })
  }

  useEffect(() => {
    fetchMenuData()
    // Fetch live voting stats
    request('/admin/menu/voting/stats').then((res: any) => {
      if (res) {
        setTotalVoters(res.totalVoters || 0)
        setTotalStudents(res.totalStudents || 0)
        setRequestsNewMenu(res.requestsNewMenu || 0)
      }
    }).catch(() => {})

    // Fetch review trend stats
    request('/admin/reviews/stats').then((res: any) => {
      if (res?.trendStats) setTrendStats(res.trendStats)
    }).catch(() => {})
  }, [request])

  const publishMenu = async () => {
    try {
      setPublishing(true)
      await request('/admin/menu/publish', 'POST', { menuId: menu._id })
      setMenu((prev: any) => ({ ...prev, status: 'PUBLISHED' }))
      toast.success('Menu published successfully!')
      fetchMenuData() // Refresh to clear old drafts
    } catch (err: any) {
      toast.error(err.message || 'Failed to publish menu')
    } finally {
      setPublishing(false)
    }
  }

  const swapDish = (mealIndex: number, dayIndex: number, itemIndex: number, direction: 'up' | 'down') => {
    const slots = menu.meals[mealIndex].slots;
    // Match by category: a day can have fewer dishes than another, so the same
    // position isn't always the same category.
    const { category } = slots[dayIndex].rotatingItems[itemIndex];
    
    let targetDayIndex = dayIndex;
    let targetItemIndex = -1;
    
    while (true) {
      targetDayIndex = direction === 'up' ? targetDayIndex - 1 : targetDayIndex + 1;
      if (targetDayIndex < 0 || targetDayIndex > 6) break;
      
      targetItemIndex = slots[targetDayIndex]?.rotatingItems?.findIndex((r: any) => r.category === category) ?? -1;
      if (targetItemIndex !== -1) break;
    }
    
    if (targetItemIndex === -1) {
      toast.error('No valid day to swap with in that direction');
      return;
    }
    
    const newMenu = JSON.parse(JSON.stringify(menu));
    const newSlots = newMenu.meals[mealIndex].slots;
    const currentItem = newSlots[dayIndex].rotatingItems[itemIndex];
    newSlots[dayIndex].rotatingItems[itemIndex] = newSlots[targetDayIndex].rotatingItems[targetItemIndex];
    newSlots[targetDayIndex].rotatingItems[targetItemIndex] = currentItem;
    setMenu(newMenu);

    // Auto-save
    request('/admin/menu/update', 'PUT', { menuId: newMenu._id, meals: newMenu.meals })
      .then(() => { toast.success('Menu auto-saved') })
      .catch((e: any) => { toast.error(e.message || 'Auto-save failed') });
  }

  const handleGenerateMenu = async () => {
    setGenerating(true)
    try {
      await request('/admin/menu/generate', 'POST', {})
      toast.success('Menu generated successfully!')
      fetchMenuData() // Refresh menu after generation
    } catch (e: unknown) {
      toast.error((e as Error).message || 'Error generating menu')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="space-y-6">
      {showHistoryModal && (
        <MenuHistoryModal
          onClose={() => setShowHistoryModal(false)}
          onDeleted={(id) => { if (menu?._id === id) fetchMenuData() }}
        />
      )}
      {showTrendModal && (
        <Suspense
          fallback={
            <Modal isOpen onClose={() => setShowTrendModal(false)} title="Overall Rating Trend" maxWidth="max-w-[95vw]">
              <p className="h-[75vh] flex items-center justify-center text-body text-muted">Loading chart...</p>
            </Modal>
          }
        >
          <RatingTrendModal isOpen onClose={() => setShowTrendModal(false)} trendStats={trendStats} />
        </Suspense>
      )}

      {/* MENU PREVIEW TABLE */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-4 mb-4 mt-2">
        <div>
          <h2 className="text-card-title text-ink">Menu Preview</h2>
          <p className="text-body-sm mt-1 text-(--color-semantic-warning)">
            <strong>{totalVoters}/{totalStudents}</strong> have voted. <strong>{requestsNewMenu}</strong> users request for a new menu.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto mt-3 lg:mt-0">
          <Button onClick={() => setShowHistoryModal(true)} variant="secondary" className="flex-1 sm:flex-none whitespace-nowrap">
            View History
          </Button>
          <Button onClick={() => setShowTrendModal(true)} variant="secondary" className="flex-1 sm:flex-none whitespace-nowrap">
            Rating Stats
          </Button>
          <Button onClick={handleGenerateMenu} disabled={generating || totalVoters === 0} variant="secondary" className="flex-1 sm:flex-none whitespace-nowrap">
            {generating ? 'Generating...' : 'Generate New Menu'}
          </Button>
          {menu && (
            <Button 
              onClick={publishMenu}
              disabled={publishing || menu.status !== 'DRAFT'}
              variant={menu.status === 'DRAFT' ? 'primary' : 'secondary'}
              className="text-body-sm px-6"
            >
              {publishing
                ? 'Publishing...'
                : menu.status === 'PUBLISHED'
                ? 'Published'
                : menu.status === 'ARCHIVED'
                ? 'Archived'
                : 'Publish Menu'}
            </Button>
          )}
        </div>
      </div>

      {menuVariants.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-4 animate-fade-in stagger-1">
          {menuVariants.map((variant) => (
            <Button 
              key={variant._id} 
              variant={menu?._id === variant._id ? "primary" : "secondary"}
              onClick={() => setMenu(variant)}
              className="text-body-sm"
            >
              {variant.variantLabel || 'Variant'}
            </Button>
          ))}
        </div>
      )}

      <Card className="overflow-hidden shadow-none border-hairline animate-fade-in stagger-2">
        {!menu ? (
          <div className="p-8 text-center text-body text-muted">
            No menu generated yet. Click "Generate New Menu" to create one based on current votes.
          </div>
        ) : (
          <MenuSlotsTable menu={menu} swapDish={swapDish} />
        )}
      </Card>
    </div>
  )
}

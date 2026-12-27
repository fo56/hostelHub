import { useEffect, useState } from 'react'
import { useApi } from '../../hooks/useApi'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { Modal } from '../../components/ui/modal'
import { Input } from '../../components/ui/input'
import { Select } from '../../components/ui/select'
import { Textarea } from '../../components/ui/textarea'
import toast from 'react-hot-toast'
import { Sparkles } from 'lucide-react'
import { DeleteHostel } from './components/settings/DeleteHostel'
import { MaintenanceSettings } from './components/settings/MaintenanceSettings'
import { MealPlanSettings } from './components/settings/MealPlanSettings'

const SECTIONS = [
  { id: 'general', label: 'General' },
  { id: 'meals', label: 'Mess Menu Config' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'constraints', label: 'AI Menu Rules' },
  { id: 'danger', label: 'Danger Zone' }
]

const sectionLinkColor = (id: string, isActive: boolean) => {
  if (id === 'danger') {
    return isActive ? 'bg-(--color-semantic-error)/10 text-(--color-semantic-error)' : 'text-(--color-semantic-error) hover:bg-surface-soft'
  }
  return isActive ? 'bg-(--color-primary)/10 text-(--color-primary)' : 'text-ink hover:bg-surface-soft'
}

export default function AdminSettings() {
  const { request } = useApi()
  const [activeSection, setActiveSection] = useState('general')
  const [settings, setSettings] = useState<any>(null)
  const [initialSettings, setInitialSettings] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  
  // Constraints state
  const [constraintsText, setConstraintsText] = useState('')
  const [previewedText, setPreviewedText] = useState('')
  const [parsedConstraints, setParsedConstraints] = useState<any[]>([])
  const [previewText, setPreviewText] = useState('')
  const [previewErrors, setPreviewErrors] = useState<string[]>([])
  const [previewing, setPreviewing] = useState(false)

  const [deleteModal, setDeleteModal] = useState<{ type: 'mealCat' | 'issueCat', mealIndex?: number, catIndex: number, replacementCatIndex?: number } | null>(null)
  const [categoryReassignments, setCategoryReassignments] = useState<any[]>([])

  const fetchSettings = () => {
    request('/admin/settings').then(res => {
      setSettings(res)
      setInitialSettings(JSON.parse(JSON.stringify(res)))
      setConstraintsText(res.menuConstraintsText || '')
      setPreviewedText(res.menuConstraintsText || '')
    }).catch(err => {
      toast.error(err.message || 'Failed to fetch settings')
    })
  }

  useEffect(() => {
    fetchSettings()
  }, [])

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          setActiveSection(entry.target.id)
        }
      })
    }, { rootMargin: '-20% 0px -60% 0px', threshold: 0 })

    const sections = ['general', 'meals', 'maintenance', 'constraints']
    sections.forEach(id => {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    })

    return () => observer.disconnect()
  }, [settings]) // Re-run observer setup when settings load and DOM is populated

  const saveSettings = async () => {
    if (!settings.defaultPassword || !settings.defaultPassword.trim()) {
      toast.error('Default password cannot be empty')
      return
    }

    try {
      setSaving(true)
      
      // Save general settings
      await request('/admin/settings', 'PUT', { ...settings, categoryReassignments })
      
      // Save constraints if changed and previewed
      if (constraintsText !== initialSettings.menuConstraintsText) {
        await request('/admin/settings/menu-constraints/confirm', 'POST', {
          text: constraintsText,
          constraints: parsedConstraints
        })
      }

      toast.success('Settings saved successfully')
      
      const newSettings = { 
        ...settings, 
        menuConstraintsText: constraintsText,
        ...(constraintsText !== initialSettings.menuConstraintsText ? { menuConstraints: parsedConstraints } : {})
      }
      setSettings(newSettings)
      setInitialSettings(JSON.parse(JSON.stringify(newSettings)))
      setCategoryReassignments([])
      setPreviewedText(constraintsText)
      setPreviewText('')
    } catch (err: any) {
      toast.error(err.message || 'Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const handlePreviewConstraints = async () => {
    if (!constraintsText.trim()) {
      setParsedConstraints([])
      setPreviewText('No constraints defined.')
      setPreviewErrors([])
      setPreviewedText(constraintsText)
      return
    }

    try {
      setPreviewing(true)
      setPreviewErrors([])
      
      const res = await request('/admin/settings/menu-constraints/preview', 'POST', { text: constraintsText })
      
      setParsedConstraints(res.constraints)
      setPreviewText(res.preview)
      setPreviewedText(constraintsText)
    } catch (err: any) {
      if (err.message === 'Could not produce a consistent rule set') {
        setPreviewText('')
        setPreviewErrors(err.details?.length ? err.details : [err.message])
      } else {
        toast.error(err.message || 'Failed to parse constraints')
      }
    } finally {
      setPreviewing(false)
    }
  }

  const hasChanges = JSON.stringify(settings) !== JSON.stringify(initialSettings) || constraintsText !== initialSettings?.menuConstraintsText
  const canSaveConstraints = constraintsText === previewedText && previewErrors.length === 0

  const handleDeleteConfirm = () => {
    if (!deleteModal || !settings) return
    const { type, mealIndex, catIndex, replacementCatIndex } = deleteModal
    
    const newSettings = { ...settings }
    
    if (type === 'mealCat' && mealIndex !== undefined) {
      const oldCat = newSettings.mealPlan[mealIndex].categories[catIndex];
      const newCat = replacementCatIndex !== undefined ? newSettings.mealPlan[mealIndex].categories[replacementCatIndex] : null;
      if (newCat) {
        setCategoryReassignments([...categoryReassignments, {
          mealName: newSettings.mealPlan[mealIndex].mealName,
          oldCategory: oldCat.categoryName,
          newCategory: newCat.categoryName
        }]);
      }
      newSettings.mealPlan[mealIndex].categories.splice(catIndex, 1)
    } else if (type === 'issueCat') {
      newSettings.issueCategories.splice(catIndex, 1)
    }
    
    setSettings(newSettings)
    setDeleteModal(null)
  }

  const toggleMealCategoryActive = (mealIndex: number, catIndex: number) => {
    const newSettings = { ...settings }
    const cat = newSettings.mealPlan[mealIndex].categories[catIndex]
    cat.isActive = !cat.isActive
    setSettings(newSettings)
  }

  const toggleMealActive = (mealIndex: number) => {
    const newSettings = { ...settings }
    const meal = newSettings.mealPlan[mealIndex]
    meal.isActive = meal.isActive === false ? true : false
    setSettings(newSettings)
  }

  /** Whether a new category repeats one in the list. Tells the admin if so. */
  const isTaken = (name: string, names: string[]) => {
    const taken = names.some((n) => n.toLowerCase() === name.trim().toLowerCase())
    if (taken) toast.error(`"${name.trim()}" is already in this list`)
    return taken
  }

  const addMealCategory = (mealIndex: number) => {
    const name = window.prompt("Enter new meal category name (Dessert, Main, etc):")
    if (!name?.trim()) return
    const newSettings = { ...settings }
    if (isTaken(name, newSettings.mealPlan[mealIndex].categories.map((c: any) => c.categoryName))) return
    newSettings.mealPlan[mealIndex].categories.push({ categoryName: name.trim(), isActive: true })
    setSettings(newSettings)
  }

  const toggleOffDay = (mealIndex: number, dayIndex: number) => {
    const newSettings = { ...settings }
    const offDays = newSettings.mealPlan[mealIndex].offDays
    if (offDays.includes(dayIndex)) {
      newSettings.mealPlan[mealIndex].offDays = offDays.filter((d: number) => d !== dayIndex)
    } else {
      offDays.push(dayIndex)
    }
    setSettings(newSettings)
  }

  const toggleIssueCategoryActive = (catIndex: number) => {
    const newSettings = { ...settings }
    const cat = newSettings.issueCategories[catIndex]
    cat.isActive = !cat.isActive
    setSettings(newSettings)
  }

  const addIssueCategory = () => {
    const name = window.prompt("Enter new maintenance category (IT, Cleaning, etc):")
    if (!name?.trim()) return
    const newSettings = { ...settings }
    if (isTaken(name, newSettings.issueCategories.map((c: any) => c.name))) return
    newSettings.issueCategories.push({ name: name.trim(), isActive: true })
    setSettings(newSettings)
  }

  if (!settings) {
    return (
      <div className="flex justify-center items-center h-64">
        <p className="text-muted text-body">Loading settings...</p>
      </div>
    )
  }

  return (
    <>
    <div className="w-full mx-auto pb-24 animate-in fade-in duration-300">
      <div className="flex flex-col lg:flex-row gap-8 mt-2">
        {/* Navigation Sidebar */}
        <div className="lg:w-64 shrink-0 hidden lg:block">
          <div className="sticky top-24 flex flex-col gap-1 border border-hairline p-2 rounded-lg bg-canvas">
            {SECTIONS.map(({ id, label }) => (
              <a key={id} href={`#${id}`} className={`px-3 py-2 text-body rounded transition-colors ${sectionLinkColor(id, activeSection === id)}`}>{label}</a>
            ))}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 space-y-12">
          {/* General Section */}
          <section id="general" className="scroll-mt-24">
          <Card className="p-6 shadow-none border-hairline">
            <h2 className="text-card-title text-ink mb-1">Default User Password</h2>
            <div className="w-full">
              <p className="text-body-xs text-muted mb-4">
                This password will be assigned to all new users created individually or in bulk if no password is provided. It can't be left empty. New users must change it when they first sign in.
              </p>
              <div className="max-w-md">
                <Input
                  type="text"
                  value={settings.defaultPassword || ''}
                  onChange={(e: any) => setSettings({ ...settings, defaultPassword: e.target.value })}
                  placeholder="Enter default password"
                />
              </div>
            </div>
          </Card>
          </section>

          {/* Meals Section */}
          <section id="meals" className="scroll-mt-24">
            <MealPlanSettings
              mealPlan={settings.mealPlan}
              onToggleMeal={toggleMealActive}
              onToggleOffDay={toggleOffDay}
              onAddCategory={addMealCategory}
              onToggleCategory={toggleMealCategoryActive}
              onDeleteCategory={(mealIndex, catIndex) => setDeleteModal({ type: 'mealCat', mealIndex, catIndex })}
            />
          </section>

          {/* Maintenance Section */}
          <section id="maintenance" className="scroll-mt-24">
            <MaintenanceSettings
              issueCategories={settings.issueCategories}
              closureRemark={settings.defaultResolverNote || ''}
              onAddCategory={addIssueCategory}
              onToggleCategory={toggleIssueCategoryActive}
              onDeleteCategory={(catIndex) => setDeleteModal({ type: 'issueCat', catIndex })}
              onClosureRemarkChange={(defaultResolverNote) => setSettings({ ...settings, defaultResolverNote })}
            />
          </section>

          {/* Constraints Section */}
          <section id="constraints" className="scroll-mt-24">
          <Card className="p-6 shadow-none border-hairline">
            <h2 className="text-card-title text-ink flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-(--color-primary)" />
              Menu Constraints 
            </h2>
            <p className="text-body-sm text-muted mt-1 mb-6">
              Write plain English rules for the menu generator. The AI will parse them into strict constraints. Examples include: "Require paneer on Monday for dinner", "Close the mess on Sunday breakfast", "Limit desserts to 2 per week".
            </p>

            <Textarea
              value={constraintsText}
              onChange={(e) => { setConstraintsText(e.target.value); setPreviewErrors([]) }}
              className="w-full h-40 font-mono text-body-sm"
              placeholder="Enter your menu rules here..."
            />

            <div className="mt-4 flex justify-end">
              <Button onClick={handlePreviewConstraints} disabled={previewing} variant="secondary">
                {previewing ? 'Parsing...' : 'Preview Rules'}
              </Button>
            </div>

            {previewText && (
              <div className="mt-8 p-5 bg-surface-soft/50 border border-hairline rounded-lg">
                <h3 className="text-body text-ink mb-2">AI Interpretation</h3>
                <p className="text-body-sm text-muted italic">{previewText}</p>
              </div>
            )}

            {previewErrors.length > 0 && (
              <div role="alert" className="mt-4 p-3 bg-(--color-semantic-error)/10 border border-(--color-semantic-error)/20 rounded-md">
                <h3 className="text-caption text-(--color-semantic-error) mb-1 uppercase tracking-wider">These rules can't be used yet</h3>
                <ul className="list-disc list-inside text-body-sm text-(--color-semantic-error)/90 space-y-1">
                  {previewErrors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </div>
            )}
            
            {settings.menuConstraints?.length > 0 && !previewText && (
              <div className="mt-8">
                <h3 className="text-body text-ink mb-3">Active Rules</h3>
                <div className="space-y-2">
                  {settings.menuConstraints.map((c: any, i: number) => (
                    <div key={i} className="p-3 bg-canvas border border-hairline rounded flex items-start gap-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-(--color-primary) mt-1.5 shrink-0" />
                      <span className="text-body-sm text-ink">{c.sourcePhrase}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </section>

        {/* Danger Zone */}
          <section id="danger" className="scroll-mt-24">
            <DeleteHostel />
          </section>
        </div>
      </div>

      <Modal isOpen={!!deleteModal} onClose={() => setDeleteModal(null)} title="Confirm Deletion">
        <div className="p-6">
          <p className="text-body text-ink mb-4">
            Are you sure you want to permanently delete this category?
          </p>
          {deleteModal?.type === 'mealCat' && (
            <div className="bg-(--color-semantic-error)/10 text-(--color-semantic-error) p-3 rounded text-body-sm mb-4">
              <strong>Warning:</strong> Deleting a meal category requires reassigning existing dishes.
              <div className="mt-3">
                <label className="block mb-1">Reassign existing dishes to:</label>
                <Select 
                  className="w-full"
                  value={deleteModal.replacementCatIndex ?? ''}
                  onChange={e => setDeleteModal({ ...deleteModal, replacementCatIndex: e.target.value ? Number(e.target.value) : undefined })}
                >
                  <option value="">-- Do not reassign (Dishes will be deactivated) --</option>
                  {settings?.mealPlan[deleteModal.mealIndex!]?.categories.map((c: any, i: number) => 
                    i !== deleteModal.catIndex ? (
                      <option key={i} value={i}>{c.categoryName}</option>
                    ) : null
                  )}
                </Select>
              </div>
            </div>
          )}
          <div className="flex gap-3 justify-end">
            <Button variant="secondary" onClick={() => setDeleteModal(null)}>Cancel</Button>
            <Button variant="danger" onClick={handleDeleteConfirm}>Yes, Delete</Button>
          </div>
        </div>
      </Modal>

    </div>

      {/* Frozen Save Bar */}
      <div className="fixed bottom-0 left-0 right-0 p-4 bg-canvas/80 backdrop-blur-md border-t border-hairline flex justify-center z-50 pointer-events-none">
        <div className="pointer-events-auto w-full max-w-sm">
          <Button 
            onClick={saveSettings} 
            disabled={saving || !hasChanges || !canSaveConstraints}
            className={`w-full transition-all shadow-none ${hasChanges && canSaveConstraints ? 'bg-ink text-canvas scale-105' : 'bg-surface-soft text-muted'}`}
          >
            {saving ? 'Saving...' : !canSaveConstraints ? 'Preview Rules First' : hasChanges ? 'Save Changes' : 'Saved'}
          </Button>
        </div>
      </div>
    </>
  )
}

import { Plus } from 'lucide-react'
import { Button } from '../../../../components/ui/button'
import { Card } from '../../../../components/ui/card'
import { Textarea } from '../../../../components/ui/textarea'
import { CategoryActions } from './CategoryActions'

interface MaintenanceSettingsProps {
  issueCategories: any[]
  closureRemark: string
  onAddCategory: () => void
  onToggleCategory: (catIndex: number) => void
  onDeleteCategory: (catIndex: number) => void
  onClosureRemarkChange: (remark: string) => void
}

/** The issue categories, and the note filled in when an issue is closed. */
export function MaintenanceSettings({
  issueCategories, closureRemark, onAddCategory, onToggleCategory, onDeleteCategory, onClosureRemarkChange
}: MaintenanceSettingsProps) {
  return (
    <div className="space-y-6">
      <Card className="p-6 shadow-none border-hairline">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-card-title text-ink">Issue Categories</h2>
          <p className="text-body-sm text-muted mt-1">Categories students can select when raising an issue.</p>
        </div>
        <Button onClick={onAddCategory} variant="secondary" className="flex items-center gap-2">
          <Plus size={16} /> Add Category
        </Button>
      </div>

      <div className="space-y-3">
        {issueCategories.map((cat: any, cIdx: number) => (
          <div key={cIdx} className={`flex items-center justify-between p-3 rounded border ${cat.isActive ? 'bg-surface-soft border-hairline' : 'bg-canvas border-hairline opacity-60'}`}>
            <span className={`text-body ${cat.isActive ? 'text-ink' : 'text-muted line-through'}`}>{cat.name}</span>
            <div className="flex items-center gap-3">
              <span className="text-body-xs text-muted uppercase">{cat.isActive ? 'Active' : 'Inactive'}</span>
              <CategoryActions
                isActive={cat.isActive}
                iconSize={18}
                onToggle={() => onToggleCategory(cIdx)}
                onDelete={() => onDeleteCategory(cIdx)}
              />
            </div>
          </div>
        ))}
        {issueCategories.length === 0 && <p className="text-body-sm text-muted">No categories defined.</p>}
      </div>
    </Card>

    <Card className="p-6 shadow-none border-hairline">
      <h2 className="text-card-title text-ink">General Maintenance Settings</h2>
      <p className="text-body-sm text-muted mt-1 mb-6">Configure default behaviors for handling student issues.</p>

      <div>
        <label className="block text-body-sm text-ink mb-2">Default Closure Remark</label>
        <Textarea
          value={closureRemark}
          onChange={(e) => onClosureRemarkChange(e.target.value)}
          className="w-full"
          rows={3}
          placeholder="Fixed the issue as requested."
        />
        <p className="text-caption text-muted mt-2 normal-case tracking-normal">This note will be pre-filled when you resolve or close an issue. You can still edit it before submitting.</p>
      </div>
    </Card>
    </div>
  )
}

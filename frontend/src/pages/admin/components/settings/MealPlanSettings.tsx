import { Ban, CheckCircle, Plus } from 'lucide-react'
import { Card } from '../../../../components/ui/card'
import { CategoryActions } from './CategoryActions'

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

interface MealPlanSettingsProps {
  mealPlan: any[]
  onToggleMeal: (mealIndex: number) => void
  onToggleOffDay: (mealIndex: number, dayIndex: number) => void
  onAddCategory: (mealIndex: number) => void
  onToggleCategory: (mealIndex: number, catIndex: number) => void
  onDeleteCategory: (mealIndex: number, catIndex: number) => void
}

/** One card per meal: whether it is served, its off-days and its categories. */
export function MealPlanSettings({ mealPlan, onToggleMeal, onToggleOffDay, onAddCategory, onToggleCategory, onDeleteCategory }: MealPlanSettingsProps) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
      {mealPlan.map((meal: any, mIdx: number) => (
        <Card key={meal.mealName} className={`p-4 sm:p-6 border-hairline ${meal.isActive === false ? 'opacity-70 bg-surface-soft' : ''}`}>
          <div className="flex justify-between items-start mb-4 border-b border-hairline pb-4">
            <div>
              <h2 className={`text-card-title ${meal.isActive !== false ? 'text-ink' : 'text-muted line-through'}`}>{meal.mealName}</h2>
              {meal.isActive === false && <p className="text-caption text-(--color-semantic-error) mt-1">MEAL DEACTIVATED</p>}
            </div>
            <button 
              onClick={() => onToggleMeal(mIdx)}
              className={`inline-flex items-center justify-center w-11 h-11 sm:w-8 sm:h-8 rounded transition-colors ${meal.isActive !== false ? 'text-muted hover:text-ink hover:bg-surface' : 'text-(--color-semantic-success) bg-canvas border border-hairline'}`}
              title={meal.isActive !== false ? "Deactivate Meal" : "Activate Meal"}
            >
              {meal.isActive !== false ? <Ban size={16} /> : <CheckCircle size={16} />}
            </button>
          </div>

          <div className={`${meal.isActive === false ? 'pointer-events-none opacity-50' : ''}`}>
            <div className="mb-6">
              <h3 className="text-body-sm text-muted mb-2">Off-Days (No meal served)</h3>
            <div className="flex flex-wrap gap-2">
              {DAYS_OF_WEEK.map((day, dIdx) => {
                const isOff = meal.offDays.includes(dIdx)
                return (
                  <button
                    key={day}
                    onClick={() => onToggleOffDay(mIdx, dIdx)}
                    className={`px-3 min-h-11 sm:min-h-8 text-body-sm rounded border transition-colors ${
                      isOff 
                        ? 'bg-ink text-canvas border-ink' 
                        : 'bg-canvas text-muted border-hairline hover:text-ink'
                    }`}
                  >
                    {day}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-body-sm text-muted">Categories</h3>
              <button onClick={() => onAddCategory(mIdx)} className="text-primary text-body-sm hover:underline flex items-center gap-1">
                <Plus size={14} /> Add Category
              </button>
            </div>
            <div className="space-y-2">
              {meal.categories.map((cat: any, cIdx: number) => (
                <div key={cIdx} className={`flex items-center justify-between pl-3 pr-1 py-1 rounded border ${cat.isActive ? 'bg-canvas border-hairline' : 'bg-surface-soft border-hairline opacity-60'}`}>
                  <span className={`text-body-sm ${cat.isActive ? 'text-ink' : 'text-muted line-through'}`}>{cat.categoryName}</span>
                  <div className="flex items-center gap-2">
                    <CategoryActions
                      isActive={cat.isActive}
                      iconSize={16}
                      onToggle={() => onToggleCategory(mIdx, cIdx)}
                      onDelete={() => onDeleteCategory(mIdx, cIdx)}
                    />
                  </div>
                </div>
              ))}
              {meal.categories.length === 0 && <p className="text-body-sm text-muted">No categories defined.</p>}
            </div>
          </div>
          </div>
        </Card>
      ))}
    </div>
  )
}

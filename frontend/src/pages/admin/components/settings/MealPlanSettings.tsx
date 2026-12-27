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
        <Card key={meal.mealName} className={`p-5 shadow-none border-hairline transition-opacity ${meal.isActive === false ? 'opacity-70 bg-surface-soft' : ''}`}>
          <div className="flex justify-between items-start mb-4 border-b border-hairline pb-4">
            <div>
              <h2 className={`text-card-title ${meal.isActive !== false ? 'text-ink' : 'text-muted line-through'}`}>{meal.mealName}</h2>
              {meal.isActive === false && <p className="text-caption text-(--color-semantic-error) mt-1">MEAL DEACTIVATED</p>}
            </div>
            <button 
              onClick={() => onToggleMeal(mIdx)}
              className={`p-2 rounded transition-colors ${meal.isActive !== false ? 'text-(--color-semantic-warning) hover:bg-canvas' : 'text-(--color-semantic-success) bg-canvas border border-hairline'}`}
              title={meal.isActive !== false ? "Deactivate Meal" : "Activate Meal"}
            >
              {meal.isActive !== false ? <Ban size={20} /> : <CheckCircle size={20} />}
            </button>
          </div>

          <div className={`transition-all ${meal.isActive === false ? 'pointer-events-none opacity-50' : ''}`}>
            <div className="mb-6">
              <h3 className="text-body text-muted mb-2">Off-Days (No meal served)</h3>
            <div className="flex flex-wrap gap-2">
              {DAYS_OF_WEEK.map((day, dIdx) => {
                const isOff = meal.offDays.includes(dIdx)
                return (
                  <button
                    key={day}
                    onClick={() => onToggleOffDay(mIdx, dIdx)}
                    className={`px-3 py-1 text-body-sm rounded-full border transition-colors ${
                      isOff 
                        ? 'bg-(--color-semantic-error) text-white border-transparent' 
                        : 'bg-surface-soft text-muted border-hairline hover:text-ink'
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
              <h3 className="text-body text-muted">Categories</h3>
              <button onClick={() => onAddCategory(mIdx)} className="text-primary text-body-sm hover:underline flex items-center gap-1">
                <Plus size={14} /> Add Category
              </button>
            </div>
            <div className="space-y-2">
              {meal.categories.map((cat: any, cIdx: number) => (
                <div key={cIdx} className={`flex items-center justify-between p-2 rounded border ${cat.isActive ? 'bg-surface-soft border-hairline' : 'bg-canvas border-hairline opacity-60'}`}>
                  <span className={`text-body ${cat.isActive ? 'text-ink' : 'text-muted line-through'}`}>{cat.categoryName}</span>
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

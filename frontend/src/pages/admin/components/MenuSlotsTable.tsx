import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/ui/table'
import { MENU_DAYS } from '../../../lib/constants'

export function MenuSlotsTable({ menu, swapDish }: any) {
  if (!menu || !menu.meals) return null;
  return (
    <div className="overflow-x-auto w-full">
      <Table>
        <TableHeader className="bg-surface-soft">
          <TableRow>
            <TableHead className="w-32 sticky left-0 bg-surface-soft z-10 sticky-divider">Day</TableHead>
            {menu.meals.map((meal: any) => (
              <TableHead key={meal.mealName} className="min-w-[140px]">{meal.mealName}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {MENU_DAYS.map((day, dayIndex) => (
            <TableRow key={day}>
              <TableCell className="text-ink sticky left-0 bg-canvas z-10 sticky-divider align-top">
                {day}
              </TableCell>
              {menu.meals.map((meal: any, mealIndex: number) => {
                const slot = meal.slots[dayIndex];
                const fixedNames = slot?.fixedItems?.map((f: any) => f.name) || [];
                return (
                  <TableCell key={meal.mealName} className="align-top">
                    {slot && slot.status === 'SCHEDULED' ? (
                      <div className="flex flex-col gap-1">
                        {slot.rotatingItems?.map((r: any, i: number) => {
                          const name = r.item?.name || r.item?.dishId?.name;
                          if (!name) return null;
                          return (
                            <div key={`rot-${i}`} className="flex items-center justify-between gap-1 group">
                              <span className="text-ink whitespace-normal">{name}</span>
                              {menu.status === 'DRAFT' && (
                                <div className="flex shrink-0">
                                  <button 
                                    onClick={() => swapDish(mealIndex, dayIndex, i, 'up')}
                                    disabled={dayIndex === 0}
                                    className="inline-flex items-center justify-center w-11 h-11 sm:w-6 sm:h-6 hover:text-ink text-muted disabled:opacity-0"
                                    title="Move Up"
                                  >↑</button>
                                  <button 
                                    onClick={() => swapDish(mealIndex, dayIndex, i, 'down')}
                                    disabled={dayIndex === 6}
                                    className="inline-flex items-center justify-center w-11 h-11 sm:w-6 sm:h-6 hover:text-ink text-muted disabled:opacity-0"
                                    title="Move Down"
                                  >↓</button>
                                </div>
                              )}
                            </div>
                          )
                        })}
                        {fixedNames.map((name: string, i: number) => (
                          <span key={`fix-${i}`} className="whitespace-normal text-muted">{name}</span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

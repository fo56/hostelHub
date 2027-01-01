import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Calendar, Trash2 } from 'lucide-react'
import { useApi } from '../../../hooks/useApi'
import { MENU_DAYS } from '../../../lib/constants'
import { formatDate } from '../../../lib/utils'
import { Badge } from '../../../components/ui/badge'
import { Button } from '../../../components/ui/button'
import { IconAction } from '../../../components/ui/icon-action'
import { Modal } from '../../../components/ui/modal'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/ui/table'

interface MenuHistoryModalProps {
  onClose: () => void
  onDeleted: (menuId: string) => void
}

/** Lists past menus, shows one in full, and deletes old ones. Mounted only while open. */
export function MenuHistoryModal({ onClose, onDeleted }: MenuHistoryModalProps) {
  const { request } = useApi()
  const [historyMenus, setHistoryMenus] = useState<any[]>([])
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [viewingPastMenu, setViewingPastMenu] = useState<any>(null)
  const [menuToDelete, setMenuToDelete] = useState<string | null>(null)

  useEffect(() => {
    request('/admin/menu/history')
      .then((res) => setHistoryMenus(res))
      .catch((err: any) => { toast.error(err.message || 'Failed to fetch history') })
      .finally(() => setLoadingHistory(false))
  }, [request])

  const handleDeleteMenu = async (id: string) => {
    try {
      await request(`/admin/menu/${id}`, 'DELETE')
      toast.success('Menu deleted successfully')
      setHistoryMenus(prev => prev.filter(m => m._id !== id))
      onDeleted(id)
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete menu')
    } finally {
      setMenuToDelete(null)
    }
  }

  return (
    <>
      <Modal 
        isOpen
        onClose={() => { 
          if (viewingPastMenu) {
            setViewingPastMenu(null);
          } else {
            onClose();
          }
        }} 
        title={viewingPastMenu ? "Past Menu Details" : "Menu History"} 
        maxWidth="max-w-4xl"
      >
        <div className="flex flex-col">
          {loadingHistory ? (
            <div className="text-center p-8 text-muted">Loading history...</div>
          ) : viewingPastMenu ? (
            <div className="flex flex-col gap-4 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-card-title text-ink">{viewingPastMenu.variantLabel || 'Standard Menu'}</h3>
                  <span className="text-body-sm text-muted flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary" />
                    Effective From: {formatDate(viewingPastMenu.effectiveFrom)} 
                    {viewingPastMenu.effectiveTo ? ` - ${formatDate(viewingPastMenu.effectiveTo)}` : ' - Present'}
                  </span>
                </div>
                <Button variant="secondary" onClick={() => setViewingPastMenu(null)}>Back to History</Button>
              </div>
              
              <div className="overflow-x-auto overflow-y-auto max-h-[65vh] w-full border border-hairline rounded mt-2">
                <Table className="table-fixed min-w-[800px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[100px] lg:w-[120px]">Day</TableHead>
                      {viewingPastMenu.meals.map((meal: any) => (
                        <TableHead key={meal.mealName}>{meal.mealName}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {MENU_DAYS.map((day, index) => (
                      <TableRow key={day}>
                        <TableCell className="text-ink">{day}</TableCell>
                        {viewingPastMenu.meals.map((meal: any) => {
                          const slot = meal.slots?.[index];
                          if (!slot) return <TableCell key={meal.mealName} className="text-muted">-</TableCell>;
                          
                          const fixedNames = slot.fixedItems?.map((d: any) => d.name) || [];
                          
                          return (
                            <TableCell key={meal.mealName} className="text-body-sm align-top py-2">
                              {(fixedNames.length > 0 || (slot.rotatingItems && slot.rotatingItems.length > 0)) ? (
                                <div className="flex flex-col gap-1">
                                  {slot.rotatingItems?.map((r: any, i: number) => {
                                    const name = r.item?.name || r.item?.dishId?.name;
                                    if (!name) return null;
                                    return <span key={`rot-${i}`} className="text-ink whitespace-normal">{name}</span>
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
            </div>
          ) : (
            <div className="p-4 flex flex-col gap-4">
              <p className="text-body-sm text-muted">
                View past published menus or delete old ones to reset generation history.
              </p>
              <div className="flex flex-col">
                <div className="overflow-x-auto overflow-y-auto max-h-[60vh] w-full border border-hairline rounded bg-canvas">
                  <Table>
                        <TableHeader className="bg-surface-soft">
                          <TableRow>
                            <TableHead>Effective Period</TableHead>
                            <TableHead>Variant Name</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {historyMenus.length > 0 ? (
                            historyMenus.map(hMenu => (
                              <TableRow 
                                key={hMenu._id} 
                                className="cursor-pointer"
                                onClick={() => setViewingPastMenu(hMenu)}
                              >
                                <TableCell className="text-ink whitespace-nowrap">
                                  <div className="text-muted font-mono flex items-center gap-2">
                                    <span className="text-ink">
                                      {hMenu.effectiveFrom ? formatDate(hMenu.effectiveFrom) : 'N/A'}
                                    </span>
                                    to
                                    <span className="text-ink">
                                      {hMenu.effectiveTo ? formatDate(hMenu.effectiveTo) : 'Present'}
                                    </span>
                                  </div>
                                </TableCell>
                                <TableCell className="text-muted text-body-sm">
                                  {hMenu.variantLabel || 'Standard Menu'}
                                </TableCell>
                                <TableCell>
                                  <Badge variant={hMenu.status === 'PUBLISHED' ? 'success' : 'outline'}>{hMenu.status}</Badge>
                                </TableCell>
                                <TableCell>
                                  {hMenu.status !== 'PUBLISHED' && (
                                    <IconAction icon={Trash2} title="Delete from History" tone="error" onClick={() => setMenuToDelete(hMenu._id)} />
                                  )}
                                </TableCell>
                              </TableRow>
                            ))
                          ) : (
                            <TableRow>
                              <TableCell colSpan={5} className="py-8 text-muted">
                                No published history found.
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal isOpen={!!menuToDelete} onClose={() => setMenuToDelete(null)} title="Confirm Deletion" maxWidth="max-w-md">
        <div className="p-4 flex flex-col gap-4">
          <p className="text-body text-ink">
            Are you sure you want to delete this menu from history? This action cannot be undone.
          </p>
          <div className="flex justify-end gap-3 mt-4">
            <Button variant="secondary" onClick={() => setMenuToDelete(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => handleDeleteMenu(menuToDelete!)}>
              Delete Menu
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}

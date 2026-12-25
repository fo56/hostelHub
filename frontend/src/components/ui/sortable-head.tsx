import type { SortConfig } from '@/hooks/useSort'
import { TableHead } from './table'

interface SortableHeadProps {
  label: string
  sortKey: string
  sortConfig: SortConfig
  onSort: (key: string) => void
  align?: 'center' | 'left'
  className?: string
}

/** A table header cell that sorts its column when clicked and shows the direction. */
export function SortableHead({
  label,
  sortKey,
  sortConfig,
  onSort,
  align = 'center',
  className = 'hover:bg-surface',
}: SortableHeadProps) {
  const arrow = sortConfig?.key === sortKey ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''
  const centered = align === 'center'

  return (
    <TableHead
      className={`${centered ? 'text-center' : ''} cursor-pointer transition-colors ${className}`}
      onClick={() => onSort(sortKey)}
    >
      <div className={`flex items-center gap-1 ${centered ? 'justify-center' : ''}`}>
        {label} <span className="w-3 inline-block text-center">{arrow}</span>
      </div>
    </TableHead>
  )
}

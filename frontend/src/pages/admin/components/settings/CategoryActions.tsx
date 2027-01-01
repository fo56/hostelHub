import { Ban, CheckCircle, Trash2 } from 'lucide-react'

interface CategoryActionsProps {
  isActive: boolean
  iconSize: number
  onToggle: () => void
  onDelete: () => void
}

/** Activate/deactivate and delete buttons for a meal or issue category. */
export function CategoryActions({ isActive, iconSize, onToggle, onDelete }: CategoryActionsProps) {
  return (
    <>
      <button
        onClick={onToggle}
        className={`inline-flex items-center justify-center w-11 h-11 sm:w-8 sm:h-8 rounded transition-colors ${isActive ? 'text-muted hover:text-ink hover:bg-surface' : 'text-(--color-semantic-success)'}`}
        title={isActive ? "Deactivate" : "Activate"}
      >
        {isActive ? <Ban size={iconSize} /> : <CheckCircle size={iconSize} />}
      </button>
      <button
        onClick={onDelete}
        className="inline-flex items-center justify-center w-11 h-11 sm:w-8 sm:h-8 text-muted hover:text-(--color-semantic-error) hover:bg-surface rounded transition-colors"
        title="Delete Permanently"
      >
        <Trash2 size={iconSize} />
      </button>
    </>
  )
}

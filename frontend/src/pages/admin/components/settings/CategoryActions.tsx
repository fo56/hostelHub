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
        className={`p-1.5 rounded transition-colors ${isActive ? 'text-(--color-semantic-warning) hover:bg-canvas' : 'text-(--color-semantic-success)'}`}
        title={isActive ? "Deactivate" : "Activate"}
      >
        {isActive ? <Ban size={iconSize} /> : <CheckCircle size={iconSize} />}
      </button>
      <button
        onClick={onDelete}
        className="p-1.5 text-muted hover:text-(--color-semantic-error) hover:bg-canvas rounded transition-colors"
        title="Delete Permanently"
      >
        <Trash2 size={iconSize} />
      </button>
    </>
  )
}

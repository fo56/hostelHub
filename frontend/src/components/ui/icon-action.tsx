import type { LucideIcon } from 'lucide-react'

const TONES = {
  neutral: 'hover:text-ink hover:bg-surface',
  primary: 'hover:text-(--color-primary) hover:bg-(--color-primary)/10',
  success: 'hover:text-(--color-semantic-success) hover:bg-(--color-semantic-success)/10',
  warning: 'hover:text-(--color-semantic-warning) hover:bg-(--color-semantic-warning)/10',
  error: 'hover:text-(--color-semantic-error) hover:bg-(--color-semantic-error)/10',
}

interface IconActionProps {
  icon: LucideIcon
  title: string
  tone: keyof typeof TONES
  onClick: () => void
}

/** Small icon button for table rows. Clicking it does not trigger the row's own click. */
export function IconAction({ icon: Icon, title, tone, onClick }: IconActionProps) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick() }}
      className={`inline-flex items-center justify-center w-11 h-11 sm:w-8 sm:h-8 text-muted rounded transition-colors ${TONES[tone]}`}
      title={title}
    >
      <Icon className="w-4 h-4" />
    </button>
  )
}

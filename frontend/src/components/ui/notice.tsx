import type { ReactNode } from 'react'
import { AlertCircle, CheckCircle } from 'lucide-react'

const TONES = {
  error: { icon: AlertCircle, classes: 'border-(--color-semantic-error) text-(--color-semantic-error)' },
  success: { icon: CheckCircle, classes: 'border-(--color-semantic-success) text-(--color-semantic-success)' },
}

/** A bordered message inside a page or form, such as why a login failed. */
export function Notice({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  const { icon: Icon, classes } = TONES[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-3 p-3 border rounded bg-canvas text-body-sm ${classes}`}>
      <Icon className="w-5 h-5 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

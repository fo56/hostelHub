import type { ReactNode } from 'react'

interface AuthPageProps {
  title: string
  subtitle: string
  /** Shown beside the form on wide screens and below it on phones. */
  help: ReactNode
  children: ReactNode
}

/** Layout shared by the login and hostel registration pages. */
export default function AuthPage({ title, subtitle, help, children }: AuthPageProps) {
  return (
    <div className="flex-1 w-full max-w-4xl mx-auto py-8 sm:py-16 grid md:grid-cols-2 md:grid-rows-[auto_1fr] content-start gap-x-12 gap-y-6">
      <div>
        <h1 className="text-headline sm:text-[34px]! text-ink mb-3">{title}</h1>
        <p className="text-body text-muted">{subtitle}</p>
      </div>
      <div className="md:col-start-2 md:row-start-1 md:row-span-2 md:self-start border border-hairline rounded p-5 sm:p-6 space-y-4">
        {children}
      </div>
      <div className="text-body-sm text-ink">{help}</div>
    </div>
  )
}

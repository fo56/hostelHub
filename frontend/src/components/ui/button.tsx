import * as React from "react"

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'icon' | 'danger'

const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant
  }
>(({ className, variant = 'primary', ...props }, ref) => {
  const baseStyles = 'inline-flex items-center justify-center transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2'
  
  const variants = {
    primary: 'bg-(--color-primary) text-(--color-on-primary) text-body-sm rounded px-4 min-h-11 sm:min-h-10',
    danger: 'bg-(--color-semantic-error) text-white text-body-sm rounded px-4 min-h-11 sm:min-h-10',
    secondary: 'bg-(--color-canvas) text-(--color-ink) border border-(--color-hairline) text-body-sm rounded px-4 min-h-11 sm:min-h-10',
    tertiary: 'bg-(--color-canvas) text-(--color-ink) text-body-sm underline rounded px-2 min-h-11 sm:min-h-10',
    icon: 'bg-(--color-surface-soft) text-(--color-ink) rounded-full w-11 h-11 sm:w-10 sm:h-10',
  }

  return (
    <button
      className={`${baseStyles} ${variants[variant]} ${className || ''}`}
      ref={ref}
      {...props}
    />
  )
})
Button.displayName = "Button"

export { Button }

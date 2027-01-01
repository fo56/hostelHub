import * as React from "react"

const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => (
  <input
    type={type}
    className={`flex w-full rounded border border-(--color-hairline) bg-(--color-canvas) text-(--color-ink) px-3 min-h-11 sm:min-h-10 text-body placeholder:text-(--color-muted) focus-visible:outline-none focus-visible:border-(--color-ink) disabled:cursor-not-allowed disabled:opacity-50 transition-colors ${className || ''}`}
    ref={ref}
    {...props}
  />
))
Input.displayName = "Input"

export { Input }

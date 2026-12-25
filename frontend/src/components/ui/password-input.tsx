import * as React from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from './input'

/** Password field with a show/hide button. */
export function PasswordInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'>) {
  const [visible, setVisible] = React.useState(false)

  return (
    <div className="relative">
      <Input {...props} type={visible ? 'text' : 'password'} className="pr-10" />
      <button
        type="button"
        className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-ink transition-colors focus:outline-none"
        onClick={() => setVisible(!visible)}
        disabled={props.disabled}
        aria-label={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
      </button>
    </div>
  )
}

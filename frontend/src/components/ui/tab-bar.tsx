interface TabBarProps<T extends string> {
  tabs: { value: T; label: string }[]
  active: T
  onChange: (value: T) => void
  tabClassName?: string
}

/** Underlined tabs used at the top of the admin list pages. */
export function TabBar<T extends string>({ tabs, active, onChange, tabClassName = '' }: TabBarProps<T>) {
  return (
    <div className="flex overflow-x-auto w-full sm:w-auto">
      {tabs.map(({ value, label }) => (
        <button
          key={value}
          onClick={() => onChange(value)}
          className={`py-3 px-4 border-b-2 text-body-sm whitespace-nowrap transition-colors -mb-[1px] ${
            active === value
              ? 'border-ink text-ink'
              : 'border-transparent text-muted hover:text-ink hover:border-hairline'
          } ${tabClassName}`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

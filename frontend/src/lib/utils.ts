export function formatDate(dateInput: string | Date, includeTime = false) {
  if (!dateInput) return 'N/A'
  const date = new Date(dateInput)
  if (isNaN(date.getTime())) return 'Invalid Date'

  const options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }

  if (includeTime) {
    options.hour = 'numeric'
    options.minute = '2-digit'
  }

  return date.toLocaleString('en-US', options)
}

/** Badge color for an issue's priority, the same for students and admins. */
export const priorityVariant = (priority: string): 'success' | 'warning' | 'error' =>
  priority === 'LOW' ? 'success' : priority === 'MEDIUM' ? 'warning' : 'error';

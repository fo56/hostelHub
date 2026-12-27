import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AppTopbar from './AppTopbar'

const request = vi.fn(async () => ({}))
const user: Record<string, unknown> = { id: '1', name: 'Asha', email: 'a@example.com', username: 'admin@home', role: 'ADMIN' }
vi.mock('../../hooks/useApi', () => ({ useApi: () => ({ request }) }))
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user, isAuthenticated: true, logout: vi.fn(), updateUser: vi.fn() }) }))
vi.mock('./ThemeToggle', () => ({ ThemeToggle: () => null }))

describe('top bar', () => {
  it('shows an admin only the pages they may use, and the primary admin all of them', () => {
    const links = (fields: Record<string, unknown>) => {
      Object.assign(user, { permissions: undefined, isPrimaryAdmin: false }, fields)
      const { unmount } = render(<MemoryRouter><AppTopbar /></MemoryRouter>)
      const labels = [...new Set(screen.getAllByRole('link').map((l) => l.textContent))]
      unmount()
      return ['Dashboard', 'Users', 'Menu Management', 'Dishes', 'Issues', 'Settings'].filter((l) => labels.includes(l))
    }
    expect(links({ permissions: [] })).toEqual(['Dashboard'])
    expect(links({ permissions: ['MANAGE_MENU'] })).toEqual(['Dashboard', 'Menu Management', 'Dishes'])
    expect(links({ isPrimaryAdmin: true })).toHaveLength(6)
  })

  it('lets an admin change their own password', async () => {
    render(<MemoryRouter><AppTopbar /></MemoryRouter>)
    fireEvent.click(screen.getByTitle('Profile and password'))
    const type = (placeholder: string, value: string) =>
      fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } })
    type('Leave blank to keep same', 'a-new-password')
    type('Your current password', 'the-old-one')
    type('Confirm your new password', 'a-new-password')
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(request).toHaveBeenCalledWith('/users/profile', 'PUT', {
      password: 'a-new-password',
      currentPassword: 'the-old-one',
    }))
  })
})

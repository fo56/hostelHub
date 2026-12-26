import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import toast from 'react-hot-toast'
import AdminDishes from './AdminDishes'
import AdminIssues from './AdminIssues'
import { CsvImportModal } from './components/UserModals'

const request = vi.fn()
vi.mock('@/hooks/useApi', () => ({ useApi: () => ({ request }) }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const answer = (routes: Record<string, unknown>) =>
  request.mockImplementation(async (endpoint: string) => {
    if (!(endpoint in routes)) throw new Error(`Unexpected request: ${endpoint}`)
    return routes[endpoint]
  })

beforeEach(() => {
  request.mockReset()
  vi.mocked(toast.success).mockReset()
  vi.mocked(toast.error).mockReset()
})
afterEach(() => vi.unstubAllGlobals())

describe('importing users', () => {
  const importLines = (text: string) => {
    render(<CsvImportModal isOpen onClose={() => {}} onSuccess={() => {}} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: 'Import Users' }))
  }

  it('shows the real count and why each other row was skipped', async () => {
    answer({ '/admin/users/bulk': { createdCount: 1, skipped: [{ row: 2, name: 'Ravi', reason: 'Room number is missing' }] } })
    importLines('Asha, 101\nRavi')

    expect(await screen.findByText('Row 2, Ravi')).toBeTruthy()
    expect(screen.getByText('Room number is missing')).toBeTruthy()
    expect(toast.success).toHaveBeenCalledWith('Successfully created 1 user')
  })

  it('does not call an import that made no accounts a success', async () => {
    answer({ '/admin/users/bulk': { createdCount: 0, skipped: [{ row: 1, name: 'Ravi', reason: 'Room number is missing' }] } })
    importLines('Ravi')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No users were created'))
    expect(toast.success).not.toHaveBeenCalled()
  })
})

describe('pages for admins without the settings permission', () => {
  const issue = { _id: 'i1', category: 'Plumbing', priority: 'HIGH', status: 'OPEN', description: 'Tap', raisedByName: 'Asha', roomNo: '1', createdAt: '2026-12-01', updatedAt: '2026-12-01' }

  it('the dish form offers the meals of the hostel', async () => {
    answer({
      '/admin/settings/options': { mealPlan: [{ mealName: 'Brunch', categories: [{ categoryName: 'Eggs' }] }], defaultResolverNote: '' },
      '/admin/dishes?status=ACTIVE': [],
      '/admin/reviews/stats': {},
    })
    render(<AdminDishes />)
    fireEvent.click(await screen.findByRole('button', { name: /add.*dish/i }))
    expect((await screen.findAllByText('Brunch')).length).toBeGreaterThan(0)
  })

  it('the PDF export is asked for with every filter on the page', async () => {
    answer({ '/issues/admin/all': { issues: [issue] }, '/admin/settings/options': { mealPlan: [], defaultResolverNote: 'Done' } })
    const fetchMock = vi.fn(async (_url: string) => ({ ok: false }))
    vi.stubGlobal('fetch', fetchMock)
    render(<AdminIssues />)

    fireEvent.click((await screen.findAllByRole('button', { name: 'Plumbing' }))[0])
    fireEvent.click(screen.getByText('All Priorities', { selector: 'span' }))
    fireEvent.click(screen.getByText('High', { selector: 'div' }))
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const query = new URL(fetchMock.mock.calls[0][0], 'http://localhost').searchParams
    expect(Object.fromEntries(query)).toEqual({ status: 'ACTIVE', category: 'Plumbing', priority: 'HIGH' })
  })
})

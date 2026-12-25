import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import StudentIssues from './StudentIssues'
import StudentStats from './StudentStats'

const request = vi.fn()
vi.mock('../../hooks/useApi', () => ({ useApi: () => ({ request }) }))
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: { name: 'Asha' } }) }))

const answer = (routes: Record<string, unknown>) =>
  request.mockImplementation(async (endpoint: string) => routes[endpoint] ?? {})

beforeEach(() => request.mockReset())

describe('raising an issue', () => {
  beforeEach(async () => {
    answer({ '/issues/my-issues': { issues: [] }, '/issues/categories': { categories: ['Plumbing', 'Electrical'] } })
    render(<StudentIssues />)
    fireEvent.click((await screen.findAllByRole('button', { name: /raise/i }))[0])
    fireEvent.change(screen.getByPlaceholderText(/describe your issue/i), { target: { value: 'Leaking tap' } })
    await screen.findByRole('option', { name: 'Plumbing', hidden: true })
  })

  const box = () => screen.getByText('Select a category', { selector: 'span' })
  const submitted = () => request.mock.calls.filter(([, method]) => method === 'POST')

  it('sends the category and priority the student picked', async () => {
    fireEvent.click(box())
    fireEvent.click(screen.getByText('Plumbing', { selector: 'div' }))
    fireEvent.click(screen.getByText('MEDIUM', { selector: 'span' }))
    fireEvent.click(screen.getByText('URGENT', { selector: 'div' }))
    fireEvent.click(screen.getByRole('button', { name: 'Raise Issue' }))

    await waitFor(() => expect(submitted()).toEqual([
      ['/issues', 'POST', { category: 'Plumbing', priority: 'URGENT', description: 'Leaking tap' }],
    ]))
  })

  it('does not accept the placeholder as a category', async () => {
    fireEvent.click(box())
    fireEvent.click(screen.getByText('Select a category', { selector: 'div' }))
    fireEvent.click(screen.getByRole('button', { name: 'Raise Issue' }))

    expect(await screen.findByText('Please fill in all required fields')).toBeTruthy()
    expect(submitted()).toEqual([])
  })
})

it('clicking a dish on the stats page shows its reviews', async () => {
  answer({
    '/student/stats': {
      totalStudents: 1, activeVotingStudents: 1, constraints: [],
      dishCatalog: [{ id: 'd1', name: 'Rajma', mealType: 'Lunch', category: 'Main Course', type: 'ROTATING', status: 'ACTIVE', tags: [], totalVotes: 1, avgRating: '4.0', numRatings: 1, priceScore: 3, healthScore: 3 }],
    },
    '/reviews/dish/d1': { reviews: [{ _id: 'r1', rating: 4, comment: 'Tasty', servedOn: '2026-12-01T00:00:00.000Z' }] },
  })
  render(<StudentStats />)
  fireEvent.click(await screen.findByText('Rajma'))
  expect(await screen.findByText('Tasty')).toBeTruthy()
})

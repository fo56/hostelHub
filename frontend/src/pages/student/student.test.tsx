import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import toast from 'react-hot-toast'
import { MemoryRouter } from 'react-router-dom'
import StudentDashboard from './StudentDashboard'
import StudentIssues from './StudentIssues'
import StudentStats from './StudentStats'
import StudentVoting from './StudentVoting'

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

describe('voting', () => {
  const dish = (id: string, name: string, category: string) => ({ _id: id, name, mealType: 'Lunch', category })
  const dry = dish('d1', 'Aloo', 'Semi-Dry')
  const curry = dish('d2', 'Rajma', 'Curry')

  const open = async (votes: unknown[]) => {
    answer({
      '/student/votes': {
        mealPlan: [{ mealName: 'Lunch', categories: [{ categoryName: 'Semi-Dry' }, { categoryName: 'Curry' }] }],
        availableDishes: [dry, curry], inactiveDishes: [], votes, wantsNewMenu: false,
      },
    })
    render(<StudentVoting />)
    await screen.findByText('Aloo')
  }
  const savedVotes = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save Choices' }))
    await waitFor(() => expect(request.mock.calls.some(([, method]) => method === 'POST')).toBe(true))
    return request.mock.calls.find(([, method]) => method === 'POST')![2].votes
  }

  it('saves votes for a category with a hyphen in its name', async () => {
    await open([])
    fireEvent.click(screen.getByText('Aloo'))
    expect(await savedVotes()).toEqual([
      { mealName: 'Lunch', categoryName: 'Semi-Dry', dishes: ['d1'] },
      { mealName: 'Lunch', categoryName: 'Curry', dishes: [] },
    ])
  })

  it('brings back votes that were saved under a shortened name', async () => {
    await open([{ mealName: 'Lunch', categoryName: 'Semi', dishes: [dry] }])
    expect(screen.getByText('1 SELECTED')).toBeTruthy()
    fireEvent.click(screen.getByText('Rajma'))
    expect(await savedVotes()).toEqual([
      { mealName: 'Lunch', categoryName: 'Semi-Dry', dishes: ['d1'] },
      { mealName: 'Lunch', categoryName: 'Curry', dishes: ['d2'] },
    ])
  })
})

it('rating a dish twice in a day says it was already reviewed', async () => {
  const success = vi.spyOn(toast, 'success')
  const error = vi.spyOn(toast, 'error')
  const slot = { status: 'SCHEDULED', fixedItems: [], rotatingItems: [{ category: 'Curry', item: { _id: 'd1', name: 'Rajma', mealType: 'Lunch' } }] }
  request.mockImplementation(async (endpoint: string) => {
    if (endpoint === '/reviews/submit') throw new Error('You have already reviewed this meal')
    if (endpoint === '/student/menu/current') return { meals: [{ mealName: 'Lunch', slots: Array(7).fill(slot) }] }
    return {}
  })
  render(<MemoryRouter><StudentDashboard /></MemoryRouter>)
  fireEvent.click(await screen.findByText('RATE'))
  fireEvent.click(screen.getByRole('button', { name: '4' }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit Review' }))
  await waitFor(() => expect(error).toHaveBeenCalledWith('You have already reviewed this meal'))
  expect(success).not.toHaveBeenCalled()
})

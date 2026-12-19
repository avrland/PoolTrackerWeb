import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../contexts/ThemeContext.jsx'
import App from '../App.jsx'

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })

vi.mock('../pages/Dashboard.jsx', async () => ({
  default: (await import('../components/FacilityGrid.jsx')).default,
}))
vi.mock('../hooks/useCurrentData.js', () => ({
  default: () => ({
    hasCurrentData: true, status: 'live',
    data: { lastsmall: 9, small_percent: 30, lastsport: 21, sport_percent: 20,
      lastfamily: 15, family_percent: 10, lastice: 0, ice_percent: 0 },
  }),
}))

function BrowserBack() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>Wstecz</button>
}

function mount(path = '/') {
  render(<QueryClientProvider client={client}><ThemeProvider><MemoryRouter initialEntries={[path]}><BrowserBack /><App /></MemoryRouter></ThemeProvider></QueryClientProvider>)
}

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()))
afterEach(() => vi.unstubAllGlobals())

it.each(['Wstecz', 'Wszystkie obiekty'])('returns to the original tile via %s after multiple switches', (name) => {
  mount()
  fireEvent.click(screen.getByRole('link', { name: 'Pływalnia Sportowa' }))
  const nav = within(screen.getByRole('navigation', { name: 'Obiekty BOSiR' }))
  expect(nav.getByRole('link', { current: 'page' })).toHaveTextContent('Sportowa')
  fireEvent.click(nav.getByRole('link', { name: /Rodzinna/ }))
  fireEvent.click(nav.getByRole('link', { name: /Kameralna/ }))
  expect(nav.getByRole('link', { current: 'page' })).toHaveTextContent('30%')
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Pływalnia Kameralna')
  fireEvent.click(screen.getByRole('button', { name }))
  expect(screen.getByRole('link', { name: 'Pływalnia Sportowa' })).toHaveFocus()
})

it('returns from a direct link to the selected tile without requiring prior history', () => {
  mount('/pool/ice')
  fireEvent.click(screen.getByRole('button', { name: 'Wszystkie obiekty' }))
  expect(screen.getByRole('link', { name: 'Lodowisko' })).toHaveFocus()
})

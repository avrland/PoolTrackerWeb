import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import WrappedBanner from '../components/WrappedBanner'

afterEach(() => vi.useRealTimers())

it('keeps the story link through January 5 in Warsaw, including on an open tab', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-05T22:59:59Z'))
  render(<WrappedBanner />)
  expect(screen.getByRole('link').getAttribute('href')).toBe('/wrapped/2026/?utm_source=banner')
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.queryByRole('link')).toBeNull()
  render(<WrappedBanner />)
  expect(screen.queryByRole('link')).toBeNull()
})

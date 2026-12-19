import { render, screen, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import CountdownCard from '../components/CountdownCard.jsx'

const AQUAPARK_URL =
  'https://www.lech.net.pl/pl/aktualnosci/bedziemy-budowac-aquapark-w-bialymstoku-.html'

describe('CountdownCard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Set a fixed date well before the target (2028-12-15)
    vi.setSystemTime(new Date('2026-05-06T10:00:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders the Aquapark Andersa title', () => {
    render(<CountdownCard />)
    expect(screen.getByText(/Aquapark Andersa/i)).toBeInTheDocument()
  })

  it('renders Grudzień 2028 subtitle', () => {
    render(<CountdownCard />)
    expect(screen.getByText(/Grudzień 2028/i)).toBeInTheDocument()
  })

  it('labels the countdown as a planned opening', () => {
    render(<CountdownCard />)
    expect(screen.getByText('Do planowanego otwarcia')).toBeInTheDocument()
    expect(screen.getByText(/^\d+ dni$/)).toBeInTheDocument()
  })

  it('renders the hours/minutes/seconds countdown', () => {
    render(<CountdownCard />)
    expect(screen.getByText(/\d+h : \d+m : \d+s/)).toBeInTheDocument()
  })

  it('links the whole card to the correct Lech article URL', () => {
    render(<CountdownCard />)
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(1)
    links.forEach((link) => {
      expect(link).toHaveAttribute('href', AQUAPARK_URL)
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    })
  })

  it('avoids claiming the aquapark is open when the target date has passed', () => {
    // Set date AFTER 2028-12-15
    vi.setSystemTime(new Date('2029-01-01T00:00:00'))
    render(<CountdownCard />)
    expect(screen.queryByText(/otwarty/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Do planowanego otwarcia/i)).not.toBeInTheDocument()
  })

  it('updates the seconds counter after 1 second', () => {
    render(<CountdownCard />)
    const before = screen.getByText(/\d+h : \d+m : \d+s/).textContent
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    const after = screen.getByText(/\d+h : \d+m : \d+s/).textContent
    // The seconds value will differ
    expect(before).not.toBe(after)
  })

  it('ends at midnight in Warsaw regardless of browser time zone', () => {
    vi.setSystemTime(new Date('2028-12-14T22:59:59Z'))
    render(<CountdownCard />)
    expect(screen.getByText('0h : 0m : 1s')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByText('Sprawdź informacje o inwestycji')).toBeInTheDocument()
  })
})

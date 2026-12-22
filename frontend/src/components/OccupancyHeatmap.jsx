import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { isCount, people, timeLabel } from '../planning.js'
import { fetchHeatmap } from '../services/api.js'
import './OccupancyHeatmap.css'

const DAYS = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela']
const SHORT = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Nd']
const HOURS = Array.from({ length: 16 }, (_, i) => i + 6)
const range = hour => `${timeLabel(hour * 60)}–${timeLabel((hour + 1) * 60)}`

function cellsFor(week, capacity) {
  return DAYS.flatMap((name, day) => HOURS.map(hour => {
    const sample = week?.[day]?.[hour]
    const cell = { day, hour, label: `${name} · ${range(hour)}` }
    if (!isCount(sample?.people) || !isCount(sample.days) || sample.days < 1 || sample.days > 4) return cell
    const pct = Math.round(sample.people * 100 / capacity)
    const days = sample.days === 1 ? '1 dnia pomiarowego' : `${sample.days} dni pomiarowych`
    return { ...cell, count: sample.people, pct, days, value: `${people(sample.people)} · ${pct}%` }
  }))
}

// Transpose the keyboard directions alongside the CSS grid on narrow screens.
function moveFocus(event, cell, grid) {
  const horizontal = event.key === 'ArrowRight' || event.key === 'ArrowLeft'
  if (!horizontal && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  const compact = getComputedStyle(grid).getPropertyValue('--compact').trim() === '1'
  const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
  const width = compact ? DAYS.length : HOURS.length
  const row = compact ? cell.hour - 6 : cell.day
  const col = compact ? cell.day : cell.hour - 6
  const stride = horizontal ? step : step * width
  const count = DAYS.length * HOURS.length
  // Left/right continue on the next row so even isolated readings are reachable.
  for (let i = row * width + col + stride; i >= 0 && i < count; i += stride) {
    const day = compact ? i % width : Math.floor(i / width)
    const hour = 6 + (compact ? Math.floor(i / width) : i % width)
    const next = grid.querySelector(`button[data-day="${day}"][data-hour="${hour}"]`)
    if (next) {
      next.focus()
      return
    }
  }
}

function Matrix({ cells, selected, onSelect, percent }) {
  return <>
    <div className="heat-grid" role="group" aria-label="Obłożenie według dnia i godziny. Użyj strzałek, aby zmienić pole.">
      {HOURS.map((hour, i) => (
        <span key={hour} className={`label hour ${selected.hour === hour ? 'hot' : ''}`}
          style={{ '--col': i + 2, '--row': 1 }}>
          {String(hour).padStart(2, '0')}
        </span>
      ))}
      {SHORT.map((name, day) => (
        <span key={name} className={`label weekday ${selected.day === day ? 'hot' : ''}`}
          style={{ '--col': 1, '--row': day + 2 }}>{name}</span>
      ))}
      {cells.map(cell => {
        const { day, hour, label, value, pct } = cell
        const style = { '--col': hour - 6 + 2, '--row': day + 2 }
        if (!value) return <span key={label} style={style} className="missing" title={label + ' · Brak danych'}>
          <span className="sr-only">{label} · Brak danych</span><span aria-hidden="true">–</span>
        </span>
        return (
          <button type="button" key={label} style={style} data-day={day} data-hour={hour}
            className={`square c${Math.min(4, Math.floor(pct / 20))}`}
            aria-label={`${label} · ${value} · Średnia z ${cell.days}`}
            aria-pressed={selected === cell} tabIndex={selected === cell ? 0 : -1}
            onFocus={() => onSelect(label)} onClick={() => onSelect(label)}
            onKeyDown={event => moveFocus(event, cell, event.currentTarget.parentElement)}>
            {percent ? pct + '%' : cell.count}
          </button>
        )
      })}
    </div>
    <div className="foot">
      <div className="key">
        Mniej osób {Array.from({ length: 5 }, (_, i) => <i key={i} className={`c${i}`} />)} Więcej osób
      </div>
      <div className="summary" aria-live="polite" aria-atomic="true">
        <div><b>{selected.label}</b><p>Średnia z {selected.days}</p></div>
        <strong>{selected.value}</strong>
      </div>
    </div>
  </>
}

export default function OccupancyHeatmap({ pool, now }) {
  const [percent, setPercent] = useState(true)
  const [choice, setChoice] = useState(null)
  const { data, isLoading, isError, isPaused, refetch } = useQuery({
    queryKey: ['heatmap', now.day],
    queryFn: fetchHeatmap,
    staleTime: 60 * 60 * 1000,
  })
  const cells = cellsFor(data?.[pool.id], pool.capacity)
  const day = (now.weekday + 6) % 7
  const hour = Math.min(21, Math.max(6, Math.floor(now.minutes / 60)))
  const selected = cells.find(c => c.value && c.label === choice)
    ?? cells.find(c => c.value && c.day === day && c.hour === hour)
    ?? cells.find(c => c.value && c.day === day)
    ?? cells.find(c => c.value)

  return (
    <section className="occupancy-heatmap glass-panel p-stack-md lg:col-span-2 min-w-0"
      aria-labelledby="heat-title" aria-busy={isLoading}>
      <div className="top">
        <div><h2 id="heat-title">Typowe obłożenie</h2><p>Średnia z ostatnich 4 tygodni</p></div>
        {selected && <div className="switch" role="group" aria-label="Jednostka mapy obłożenia">
          <button type="button" aria-pressed={percent} aria-label="Procent pojemności" onClick={() => setPercent(true)}>%</button>
          <button type="button" aria-pressed={!percent} onClick={() => setPercent(false)}>Osoby</button>
        </div>}
      </div>
      {isLoading ? <p className="pt-4" role="status">Ładowanie mapy obłożenia…</p>
        : isError || isPaused ? <div role="alert" className="pt-4 text-sm">
          {selected ? 'Dane nieaktualne.' : 'Nie udało się pobrać mapy obłożenia.'}{' '}
          <button type="button" className="underline" onClick={() => refetch()}>Spróbuj ponownie</button>
        </div>
          : !selected && <p className="pt-4">Brak pomiarów z ostatnich 4 tygodni.</p>}
      {selected && <Matrix cells={cells} selected={selected} onSelect={setChoice} percent={percent} />}
    </section>
  )
}

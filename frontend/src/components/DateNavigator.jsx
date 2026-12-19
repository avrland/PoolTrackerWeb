import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchAvailableDates } from '../services/api.js'
import Icon from './Icon.jsx'

const stepClass = 'inline-flex items-center justify-center size-10 shrink-0 rounded-lg text-primary hover:bg-primary/10 disabled:opacity-40 disabled:hover:bg-transparent'

/** Dates are sorted ISO days. Manual selection stays usable if the index is offline. */
export default function DateNavigator({ date, today, selectDate }) {
  const hintId = useId()
  const [warning, setWarning] = useState('')
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['available-dates', today],
    queryFn: fetchAvailableDates,
    staleTime: 5 * 60 * 1000,
  })
  const days = data?.dates ?? []
  const previous = days.findLast(day => day < date)
  const next = days.find(day => day > date && day <= today)

  function choose(day) {
    if (!day || day > today) return
    if (day !== today && !isError && data && !days.includes(day)) {
      setWarning(`Brak danych z dnia ${day.split('-').reverse().join('.')}. Wykres pozostaje bez zmian.`)
      return
    }
    setWarning('')
    selectDate(day)
  }

  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div className="flex flex-wrap gap-2 items-center">
        <div className="flex items-center bg-surface-control/80 border border-outline-variant rounded-xl p-0.5">
          <button type="button" className={stepClass} aria-label="Poprzedni dzień z pomiarami"
            title="Poprzedni dzień z pomiarami" disabled={!previous} onClick={() => choose(previous)}>
            <Icon name="arrow_back" variant="outlined" size={18} />
          </button>
          <input type="date" aria-label="Wybierz datę" aria-describedby={warning || isError ? hintId : undefined}
            className="min-w-0 w-36 h-10 px-1 rounded-lg text-sm font-semibold text-on-surface cursor-pointer"
            min={isError ? undefined : days[0]} max={today} value={date}
            onChange={event => choose(event.target.value)} />
          <button type="button" className={stepClass} aria-label="Następny dzień z pomiarami"
            title="Następny dzień z pomiarami" disabled={!next} onClick={() => choose(next)}>
            <Icon name="arrow_forward" size={18} />
          </button>
        </div>
        {date !== today && (
          <button type="button" onClick={() => choose(today)}
            className="min-h-10 px-3 rounded-lg bg-primary/10 text-primary text-sm font-semibold hover:bg-primary/20">
            Dzisiaj
          </button>
        )}
      </div>
      {warning ? <p id={hintId} role="alert" className="text-error text-sm">{warning}</p> : isError && (
        <p id={hintId} className="text-sm text-on-surface-variant">
          Lista dni jest niedostępna. Możesz wpisać datę.{' '}
          <button type="button" onClick={() => refetch()} disabled={isFetching}
            className="text-primary font-semibold underline">Ponów pobieranie listy dni</button>
        </p>
      )}
    </div>
  )
}

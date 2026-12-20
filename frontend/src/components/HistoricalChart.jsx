import { useTheme } from '../contexts/ThemeContext.jsx'
import { usePlanning } from '../contexts/Planning.jsx'
import { dashboardOptions } from './chartTheme.js'
import { dashboardSeries } from '../chartData.js'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import LineChart from './LineChart.jsx'
import MeasurementTable from './MeasurementTable.jsx'
import ChartUnits from './ChartUnits.jsx'
import { fetchHistoricalData } from '../services/api.js'
import { ChartSkeleton } from './Skeleton.jsx'

const DAY_NAMES_FULL = [
  'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela',
]

const REFRESH_MS = 5 * 60 * 1000
const formatDay = day => day.split('-').reverse().join('.')

export default function HistoricalChart() {
  const { theme } = useTheme()
  const { now } = usePlanning()
  const [choice, setSelectedDay] = useState(null)
  const [percent, setPercent] = useState(false)
  const selectedDay = choice ?? (now.weekday + 6) % 7

  // Shift the Warsaw calendar date without depending on the browser time zone.
  const yesterday = new Date(Date.parse(now.day) - 86400000).toISOString().slice(0, 10)
  const needsRefresh = result => result?.period?.end !== yesterday

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    // The collector refreshes the weekday averages at 00:05 Warsaw time.
    queryKey: ['historical', selectedDay, now.day],
    queryFn: () => fetchHistoricalData(selectedDay),
    staleTime: query => needsRefresh(query.state.data) ? REFRESH_MS : Infinity,
    refetchInterval: query => needsRefresh(query.state.data) ? REFRESH_MS : false,
  })

  const { categories, series, hasData } = dashboardSeries(data, { historical: true, percent })
  const title = percent ? 'Średnia zajętość w % pojemności' : 'Średnia liczba osób'
  const period = data?.period
  const range = period ? `${formatDay(period.start)} – ${formatDay(period.end)}` : 'Okres średnich nieznany'
  const caption = `${title} · ${DAY_NAMES_FULL[selectedDay]} · ${range}`

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-3 justify-between items-center border-b border-surface-variant/40 pb-4">
        <h3 className="font-headline-sm text-lg font-semibold">
          {title}
          {data && <span className="block text-sm font-medium text-on-surface-variant">{range}</span>}
        </h3>
        <ChartUnits label="Jednostka wykresu średnich" percent={percent} onChange={setPercent} />
      </div>
      <nav className="grid grid-cols-2 min-[450px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2" aria-label="Wybór dnia tygodnia">
        {DAY_NAMES_FULL.map((name, idx) => (
          <button
            key={idx}
            type="button"
            className={`min-h-10 px-2 py-1.5 rounded-full text-sm font-medium transition-colors ${
              idx === selectedDay
              ? 'bg-primary text-on-primary shadow-md'
              : 'bg-surface-control text-on-surface-variant border border-outline-variant/30 hover:bg-surface-container-low'
            }`}
            onClick={() => setSelectedDay(idx)}
            aria-pressed={idx === selectedDay}
          >
            {name}
          </button>
        ))}
      </nav>

      {data && (isError || needsRefresh(data)) && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-on-surface-variant">
          <span role="status">{period || isError ? 'Dane nieaktualne' : 'Nie można potwierdzić aktualności średnich'}</span>
          <button type="button" disabled={isFetching} onClick={() => refetch()} className="font-semibold underline">
            Odśwież średnie
          </button>
        </div>
      )}
      <div className="w-full h-[280px] relative" aria-busy={isLoading && !data}>
        {isLoading && !data ? (
          <ChartSkeleton />
        ) : isError && !hasData ? (
          <div className="text-error text-center p-8 bg-error/5 rounded-2xl" role="alert">
            Nie udało się pobrać średnich.{' '}
            <button type="button" onClick={() => refetch()} className="font-semibold underline">Spróbuj ponownie</button>
          </div>
        ) : !hasData ? (
          <div className="text-on-surface-variant text-center p-8 border border-dashed border-outline-variant/50 rounded-2xl">
            Brak danych historycznych dla tego dnia.
          </div>
        ) : (
          <LineChart
            key={String(percent)}
            type="line"
            height="100%"
            options={dashboardOptions(categories, theme, caption, series, percent)}
            series={series}
          />
        )}
      </div>
      {hasData && <MeasurementTable categories={categories} series={series}
        percent={percent} caption={caption}
        filename={`srednia-${DAY_NAMES_FULL[selectedDay].toLowerCase()}${percent ? '-procent' : ''}.csv`} />}
    </div>
  )
}

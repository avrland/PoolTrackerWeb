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

export default function HistoricalChart() {
  const { theme } = useTheme()
  const { now } = usePlanning()
  const [choice, setSelectedDay] = useState(null)
  const [percent, setPercent] = useState(false)
  const selectedDay = choice ?? (now.weekday + 6) % 7

  const { data, isLoading, isError, refetch } = useQuery({
    // The collector refreshes the weekday averages at 00:05 Warsaw time.
    queryKey: ['historical', selectedDay, now.day, now.minutes >= 10],
    queryFn: () => fetchHistoricalData(selectedDay),
    staleTime: 24 * 60 * 60 * 1000,
  })

  const { categories, series, hasData } = dashboardSeries(data, { historical: true, percent })
  const title = percent ? 'Średnia zajętość w % pojemności' : 'Średnia liczba osób'
  const caption = `${title} · ${DAY_NAMES_FULL[selectedDay]} · ostatnie 14 dni`

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-3 justify-between items-center border-b border-surface-variant/40 pb-4">
        <h3 className="font-headline-sm text-lg font-semibold">
          {title}
          <span className="block text-sm font-medium text-on-surface-variant">Ostatnie 14 pełnych dni</span>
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

      <div className="w-full h-[280px] relative" aria-busy={isLoading && !data}>
        {isError && hasData && <span role="status" className="absolute top-0 right-0 z-10 text-xs text-on-surface-variant">Dane nieaktualne</span>}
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

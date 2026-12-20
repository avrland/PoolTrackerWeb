import { useId, useState } from 'react'

/** Accept both dashboard values and the detail chart's {x, y} points. */
function tableRows(categories, series) {
  return categories.map((time, index) => [
    time,
    ...series.map(({ data }) => {
      const point = data[index]
      return point && typeof point === 'object' ? point.y : point
    }),
  ])
}

function csvUrl(headers, rows) {
  // All labels are local constants, and cells contain only HH:mm or validated counts.
  const text = [headers, ...rows].map(row => row.join(';')).join('\r\n')
  return 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + text)
}

export default function MeasurementTable({ caption, filename, categories, series, percent = false }) {
  const [expanded, setExpanded] = useState(false)
  const regionId = useId()
  const headers = ['Godzina', ...series.map(s => percent ? `${s.name} (%)` : s.name)]
  const rows = expanded ? tableRows(categories, series) : []
  return (
    <div className="min-w-0 text-sm">
      <div className="flex flex-wrap gap-x-5 items-center justify-between">
        <button type="button" className="flex items-center gap-2 min-h-11 text-primary font-semibold"
          aria-expanded={expanded} aria-controls={regionId} onClick={() => setExpanded(!expanded)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M3 9h18M3 14h18M9 9v11" />
          </svg>
          {expanded ? 'Ukryj tabelę' : 'Pokaż tabelę'}
        </button>
        {expanded && <a className="inline-flex items-center min-h-11 text-primary font-semibold underline"
          href={csvUrl(headers, rows)} download={filename}>Pobierz CSV</a>}
      </div>
      <div id={regionId} hidden={!expanded}>
        {expanded && <>
          <p className="text-xs text-on-surface-variant mb-3">Czas w Polsce. „Brak” oznacza brak pomiaru lub średniej.</p>
          <div className="max-h-72 overflow-auto rounded-xl border border-outline-variant"
            tabIndex={0} role="region" aria-label={caption}>
            <table className="w-full text-right tabular-nums text-sm">
              <caption className="sr-only">{caption}</caption>
              <thead className="sticky top-0 z-10 bg-surface-container">
                <tr>{headers.map(name => <th scope="col" key={name}
                  className="px-3 py-2 align-bottom first:sticky first:left-0 bg-surface-container">{name}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map(([time, ...values], index) => (
                  <tr key={index} className="even:bg-surface-container/50">
                    <th scope="row" className="sticky left-0 px-3 py-2 bg-surface-container-low">{time}</th>
                    {values.map((value, i) => <td key={headers[i + 1]} className="px-3 py-2">
                      {value == null ? <span className="text-xs text-on-surface-variant">Brak</span>
                        : percent ? `${value}%` : value}
                    </td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>}
      </div>
    </div>
  )
}

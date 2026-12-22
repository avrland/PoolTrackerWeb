import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { POOLS } from '../facilities.js'
import { people, warsawNow } from '../planning.js'
import { usePlanning } from '../contexts/Planning.jsx'

const pools = POOLS.filter(p => p.id !== 'ice')
const time = iso => iso.slice(11, 16)
const date = iso => iso.slice(0, 10).split('-').reverse().join('.')
const decimal = n => n.toFixed(2).replace('.', ',')
const panel = 'glass-panel p-5 md:p-6 space-y-4'

async function loadPilot({ signal }) {
  const response = await fetch('/api/forecast.json', { cache: 'no-store', signal })
  if (!response.ok) throw new Error('Brak prognozy')
  return response.json()
}

function Scores({ scores }) {
  return <div className="text-sm border-t border-outline-variant/40 pt-3">
    <p className="font-semibold">Średni błąd · 30 dni</p>
    {scores.n ? <p>ML {decimal(scores.ml)} · Statystyka {decimal(scores.base)} · Próbki {scores.n}</p>
      : <p className="text-on-surface-variant">Czekamy na pierwsze pomiary do porównania.</p>}
  </div>
}

function PoolCard({ pool, entry, now }) {
  const { current, scores } = entry
  const age = current ? now - Date.parse(current.at) : Infinity
  const fresh = age >= 0 && age <= 20 * 60000
  const isML = pool.id !== 'sport'
  const prediction = fresh && Math.round(isML ? current.ml : current.base)
  return <article className={panel}>
    <h3 className="text-xl font-bold">{pool.label}</h3>
    {fresh ? <>
      <div className="flex items-center justify-between gap-2 tabular-nums">
        <div><p className="text-sm">Pomiar · {time(current.at)}</p>
          <strong className="text-3xl">{current.count}</strong></div>
        <span aria-hidden="true" className="text-primary text-2xl">→</span>
        <div className="text-right text-primary"><p className="text-sm">{isML ? 'ML' : 'Statystyka'} · {time(current.target)}</p>
          <strong className="text-3xl">{people(prediction)}</strong></div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-variant" aria-hidden="true">
        <div className="h-full bg-primary rounded-full" style={{ width: Math.min(100, 100 * prediction / pool.capacity) + '%' }} />
      </div>
      <p className="text-sm text-on-surface-variant">
        {Math.round(100 * prediction / pool.capacity)}% pojemności · {isML ? 'Statystyka' : 'ML'} {people(Math.round(isML ? current.base : current.ml))}
      </p>
    </> : <p>Brak aktualnej prognozy dla tej pływalni.</p>}
    <Scores scores={scores} />
  </article>
}

function Tomorrow({ points, scores }) {
  const [index, setIndex] = useState(0)
  const point = points[index] ?? points[0]
  const max = Math.max(150, ...points.map(p => p.ml))
  return <section className={panel}>
    <h2 className="text-xl font-bold">Rodzinna jutro {point && '· ' + date(point.target)}</h2>
    {point ? <>
      <p aria-live="polite" className="tabular-nums">
        <strong className="text-primary">{time(point.target)} · ML {people(Math.round(point.ml))}</strong>
        {' · '}Średnia historyczna {people(Math.round(point.base))}
      </p>
      <div className="flex gap-px h-28 items-end" aria-hidden="true">
        {points.map((p, i) => <div key={p.target} className={`flex-1 rounded-t-sm ${p === point ? 'bg-primary' : 'bg-primary/35'}`}
          style={{ height: Math.max(1, p.ml / max * 100) + '%' }} onMouseEnter={() => setIndex(i)} />)}
      </div>
      <input type="range" min="0" max={points.length - 1} value={points.indexOf(point)} aria-label="Godzina prognozy"
        aria-valuetext={time(point.target)} onChange={e => setIndex(Number(e.target.value))} className="w-full accent-primary" />
      <div className="flex justify-between text-sm"><span>{time(points[0].target)}</span><span>{time(points.at(-1).target)}</span></div>
      <p className="text-sm">Przesuń suwak, aby porównać prognozy. Wykres obejmuje dostępne kwadranse. Sprawdź godziny otwarcia i rezerwacje przed wizytą.</p>
    </> : <p>Brak prognozy na jutro.</p>}
    <Scores scores={scores} />
  </section>
}

export default function Forecast() {
  const { now } = usePlanning()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['forecast-pilot'], queryFn: loadPilot, staleTime: 0, refetchInterval: 60000, retry: 1,
  })
  if (isLoading) return <p role="status">Ładowanie prognoz…</p>
  if (!data) return <p role="alert">Brak danych pilotażu. <button className="text-primary underline" onClick={() => refetch()}>Spróbuj ponownie</button></p>
  const stale = isError || Date.now() - Date.parse(data.updated) > 20 * 60000
  const missingInput = data.latestReading && Date.now() - Date.parse(data.latestReading) > 20 * 60000
  return <>
    <meta name="robots" content="noindex,nofollow" />
    <section className="space-y-4">
      <p className="text-primary text-xs font-bold uppercase tracking-widest">Pilotaż · Tylko pływalnie</p>
      <h2 className="text-3xl font-bold">Obłożenie 30 minut po pomiarze</h2>
      <p className="text-sm">Aktualizacja {date(data.updated)} o {time(data.updated)} · Ostatni trening {date(data.trained)} o {time(data.trained)} · Czas polski</p>
      {stale && <p role="alert">Brak świeżej aktualizacji. Wyniki historyczne mogą być niepełne.</p>}
      {!stale && missingInput && <p role="status">Ostatni odczyt w historii pochodzi z {date(data.latestReading)} z godziny {time(data.latestReading)}. Czekamy na nowe pomiary.</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        {pools.map(pool => <PoolCard key={pool.id} pool={pool} entry={data.pools[pool.id]} now={stale ? Infinity : Date.now()} />)}
      </div>
      <p className="text-sm text-on-surface-variant">ML przewiduje zmianę liczby osób. Statystyka dodaje do pomiaru typową zmianę z ostatnich ośmiu tygodni. Na Sportowej wyróżniamy statystykę. Błąd podajemy w osobach, im mniejszy, tym lepiej.</p>
    </section>
    <Tomorrow points={!stale && warsawNow(new Date(data.updated)).day === now.day ? data.tomorrow : []} scores={data.planScores} />
    <section className={panel}>
      <h2 className="text-xl font-bold">Ostatnie sprawdzone prognozy na 30 minut</h2>
      {data.recent.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm tabular-nums">
        <thead><tr>{['Termin', 'Pływalnia', 'ML', 'Statystyka', 'Pomiar'].map(h => <th className="py-2 pr-3" key={h}>{h}</th>)}</tr></thead>
        <tbody>{data.recent.map(r => <tr key={r.target + r.pool} className="border-t border-outline-variant/40">
          <td className="pr-3 py-2">{date(r.target)} {time(r.target)}</td>
          <td className="pr-3">{pools.find(p => p.id === r.pool).label.replace('Pływalnia ', '')}</td>
          <td>{Math.round(r.ml)}</td><td>{Math.round(r.base)}</td><td className="font-bold">{r.actual}</td>
        </tr>)}</tbody>
      </table></div> : <p>Wyniki pojawią się po zebraniu pomiarów dla zapisanych prognoz.</p>}
    </section>
  </>
}

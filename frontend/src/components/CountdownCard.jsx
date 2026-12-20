import Icon from './Icon.jsx'
import { useState, useEffect } from 'react'

const TARGET = new Date('2028-12-15T00:00:00+01:00') // Midnight in Warsaw (CET).

export default function CountdownCard() {
  const [countdown, setCountdown] = useState(null)

  useEffect(() => {
    function tick() {
      const distance = TARGET - new Date()
      if (distance <= 0) {
        setCountdown(null)
        return
      }
      setCountdown({
        days: Math.floor(distance / (1000 * 60 * 60 * 24)),
        hours: Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
        minutes: Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60)),
        seconds: Math.floor((distance % (1000 * 60)) / 1000),
      })
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <a href="https://www.lech.net.pl/pl/aktualnosci/bedziemy-budowac-aquapark-w-bialymstoku-.html" target="_blank" rel="noopener noreferrer" className="glass-card p-5 flex flex-col min-[450px]:flex-row md:flex-col items-center justify-between gap-4 hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] transition-all h-full">
      <div className="flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-surface-control flex items-center justify-center text-tertiary shadow-sm border border-tertiary/5 shrink-0">
          <Icon name="pool" variant="rounded" size={32} />
        </div>
        <div>
          <h4 className="font-headline-sm text-[15px] font-semibold text-on-surface">Aquapark Andersa ↗</h4>
          <p className="font-body-sm text-[13px] text-on-surface-variant mt-0.5">Grudzień 2028</p>
        </div>
      </div>
      <div className="text-center min-[450px]:text-right md:text-center mt-2">
        {countdown ? (
          <>
            <div className="text-[15px] font-bold text-primary">
              Do planowanego otwarcia
              <span className="block">{countdown.days} {countdown.days === 1 ? 'dzień' : 'dni'}</span>
            </div>
            <p className="text-[11px] font-medium text-outline font-mono mt-1 bg-surface-container-low px-2 py-0.5 rounded-md inline-block">
              {countdown.hours}h : {countdown.minutes}m : {countdown.seconds}s
            </p>
          </>
        ) : (
          <div className="text-[15px] font-bold text-primary">Sprawdź informacje o inwestycji</div>
        )}
      </div>
    </a>
  )
}

import { useEffect, useState } from 'react'

// Midnight in Warsaw immediately after the final campaign day.
const end = Date.parse('2027-01-06T00:00:00+01:00')

export default function WrappedBanner() {
  const [visible, setVisible] = useState(() => Date.now() < end)
  useEffect(() => {
    if (!visible) return
    let timer
    function check() {
      clearTimeout(timer)
      const remaining = end - Date.now()
      if (remaining <= 0) setVisible(false)
      else timer = setTimeout(check, Math.min(remaining, 86400000))
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [visible])

  if (!visible) return null
  return (
    <a href="/wrapped/2026/?utm_source=banner"
      className="relative isolate overflow-hidden rounded-2xl flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-white shadow-md transition-shadow hover:shadow-xl focus-visible:outline-4"
      style={{ background: 'linear-gradient(115deg,#061c46,#1049e9 74%)', color: '#fff' }}>
      <svg aria-hidden="true" className="absolute right-0 bottom-0 -z-10 opacity-40" width="270" height="96">
        {[0, 1, 2, 3, 4].map(i => <path key={i} d={`M0 ${43+i*13}q35 -30 70 0t70 0t70 0t70 0`}
          fill="none" stroke="#55edee" strokeWidth="5" />)}
      </svg>
      <span className="flex items-center gap-3">
        <img src="/assets/img/logo.png" alt="" width="56" height="56" className="shrink-0" />
        <span>
        <span className="block text-2xl font-black tracking-tight">Wrapped <span style={{color:'#dcff48'}}>2026</span></span>
        <span className="text-sm">Jak pływał Białystok? Zobacz rekordy trzech pływalni.</span>
        </span>
      </span>
      <span className="rounded-full px-4 py-2 text-sm font-bold" style={{background:'#dcff48',color:'#061c46'}}>Obejrzyj relację →</span>
    </a>
  )
}

export default function ChartUnits({ label, percent, onChange }) {
  return (
    <div role="group" aria-label={label}
      className="inline-flex w-fit gap-1 p-1 rounded-xl border border-outline-variant bg-surface-control">
      {['Osoby', '% pojemności'].map((name, index) => {
        const selected = percent === (index === 1)
        return (
          <button key={name} type="button" aria-pressed={selected} onClick={() => onChange(index === 1)}
            className={`min-h-9 px-3 rounded-lg text-sm font-semibold ${selected
              ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-primary/10'}`}>
            {name}
          </button>
        )
      })}
    </div>
  )
}

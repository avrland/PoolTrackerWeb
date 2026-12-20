export default function ChartError({ retry }) {
  return (
    <div role="alert" className="text-center rounded-2xl bg-error/5 p-6 text-error">
      <p>Nie udało się pobrać pomiarów.</p>
      <button type="button" className="mt-2 font-semibold underline" onClick={retry}>
        Ponów pobieranie wykresu
      </button>
    </div>
  )
}

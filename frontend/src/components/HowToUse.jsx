import Icon from './Icon.jsx'
export default function HowToUse() {
  return (
    <details className="glass-card self-start p-5 bg-surface-control/40 group">
      <summary className="flex items-center justify-between cursor-pointer list-none group-open:mb-4 group-open:border-b border-outline-variant/20 group-open:pb-3">
        <div className="flex items-center gap-2 text-primary">
          <Icon name="info" variant="rounded" size={22} />
          <h3 className="font-headline-sm text-[15px] font-semibold text-on-surface">Jak korzystać z serwisu</h3>
        </div>
        <span aria-hidden="true" className="text-primary text-xl group-open:rotate-180">⌄</span>
      </summary>
      <ul className="flex flex-col gap-3 font-body-sm text-[13px] text-on-surface-variant">
        <li className="flex items-start gap-3">
          <Icon name="location_on" variant="rounded" size={18} className="text-primary/60 mt-0.5" />
          Wybierz „Porównaj pływalnie” i ustaw dzień, godzinę wejścia oraz długość wizyty. Zobaczysz, ile torów będzie bez rezerwacji i jakie jest zwykle obłożenie.
        </li>
        <li className="flex items-start gap-3">
          <Icon name="calendar_month" variant="rounded" size={18} className="text-primary/60 mt-0.5" />
          Otwórz szczegóły obiektu, żeby sprawdzić numery torów. Po wybraniu dostępnego terminu możesz skopiować link lub pobrać wpis do kalendarza.
        </li>
        <li className="flex items-start gap-3">
          <Icon name="touch_app" variant="rounded" size={18} className="text-primary/60 mt-0.5" />
          Na wykresie wybierz „Osoby” lub „% pojemności”. Wybierz „Pokaż tabelę”, żeby odczytać wartości i pobrać plik CSV w tej samej jednostce.
        </li>
        <li className="flex items-start gap-3">
          <Icon name="visibility" variant="rounded" size={18} className="text-primary/60 mt-0.5" />
          Kliknij nazwę obiektu w legendzie, aby ukryć lub wyświetlić jego dane.
        </li>
        <li className="flex items-start gap-3">
          <Icon name="calendar_month" variant="rounded" size={18} className="text-primary/60 mt-0.5" />
          Strzałki przy dacie przeniosą Cię do poprzedniego lub następnego dnia z pomiarami.
        </li>
      </ul>
      <p className="text-right mt-4 font-label-caps text-[10px] text-outline tracking-wider">
        System monitoringu basenów BOSiR Białystok
      </p>
    </details>
  )
}

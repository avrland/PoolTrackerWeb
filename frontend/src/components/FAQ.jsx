export default function FAQ() {
  return (
    <details className="glass-card p-6 flex flex-col gap-4 bg-surface-control/60">
      <summary className="cursor-pointer font-headline-sm text-[16px] font-bold text-on-surface border-b border-surface-variant/40 pb-3">Pytania i odpowiedzi</summary>
      <div className="space-y-5 pt-2">
        <div>
          <h4 className="font-headline-sm text-[14px] font-semibold text-on-surface mb-1.5 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-primary/50"></span> 
            1. Co oznaczają liczby na kafelkach?
          </h4>
          <p className="font-body-sm text-[13px] text-on-surface-variant leading-relaxed pl-3.5">
            Duża liczba pokazuje, ile osób było w obiekcie przy ostatnim pomiarze. Procent określa, jaką część dostępnych miejsc zajmowały.
          </p>
        </div>
        <div>
          <h4 className="font-headline-sm text-[14px] font-semibold text-on-surface mb-1.5 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-primary/50"></span> 
            2. Jak wybrać inny dzień dla danych historycznych?
          </h4>
          <p className="font-body-sm text-[13px] text-on-surface-variant leading-relaxed pl-3.5">
            Kalendarz nad pierwszym wykresem pokazuje dane z konkretnej daty. Na drugim wykresie wybierz dzień tygodnia, np. poniedziałek, aby zobaczyć średnią z ostatnich 14 pełnych dni.
          </p>
        </div>
        <div>
          <h4 className="font-headline-sm text-[14px] font-semibold text-on-surface mb-1.5 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-primary/50"></span> 
            3. Czy zero oznacza, że obiekt jest zamknięty?
          </h4>
          <p className="font-body-sm text-[13px] text-on-surface-variant leading-relaxed pl-3.5">
            Zero oznacza, że licznik nie wykazał osób. Samo zero nie mówi, czy obiekt był otwarty. Brak pomiaru widać jako przerwę na wykresie i słowo „Brak” w tabeli.
            Średnie liczymy osobno dla każdego obiektu. Pomijamy dni z samymi zerami, ale uwzględniamy zera z dni, w których licznik wykazał też obecność osób.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-on-surface mb-1.5">4. Skąd biorą się propozycje godzin wizyty?</h4>
          <p className="text-[13px] text-on-surface-variant leading-relaxed pl-3.5">
            Sprawdzamy, czy cała wizyta mieści się w grafiku. Dla każdego kwadransa wymagamy pomiarów z co najmniej dwóch takich samych dni tygodnia
            z poprzednich ośmiu tygodni. Średnia pomaga wybrać porę, ale nie gwarantuje wolnego miejsca.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-on-surface mb-1.5">5. Czy zapis terminu rezerwuje tor?</h4>
          <p className="text-[13px] text-on-surface-variant leading-relaxed pl-3.5">
            Nie. Plik .ics pozwala dodać wizytę do własnego kalendarza. Na torze bez rezerwacji mogą pływać inne osoby.
            Godziny w planerze podajemy według czasu w Polsce. Przed wyjściem sprawdź aktualny grafik BOSiR.
          </p>
        </div>
        <p className="text-sm text-on-surface-variant">Pomiar odbywa się co 15 minut. Po 20 minutach dane uznajemy za nieaktualne. Polecamy pływalnię o najniższym procencie zajętości spośród dostępnych z ponad 30 minutami do zamknięcia.</p>
      </div>
    </details>
  )
}

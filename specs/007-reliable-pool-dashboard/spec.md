# Wiarygodne pomiary i planowanie wizyty

## Potrzeby użytkownika

1. Osoba wychodząca na basen musi odróżnić pusty obiekt od braku pomiaru.
   Awaria średnich, pogody lub grafiku nie może blokować bieżących odczytów.
2. Czytelnik przeglądający historię chce przeskoczyć do sąsiedniego dnia z danymi,
   wrócić do dziś i odczytać wartości bez obsługi wykresu myszą.
3. Przed wyjściem warto wiedzieć, czy w wybranym czasie da się odbyć całą
   wizytę, ile torów nie ma rezerwacji i jak zwykle wygląda obłożenie.
   Grafik i średnia nie gwarantują wejścia.
4. Błąd źródła lub pojedynczej aktualizacji nie może zatrzymać kolejnych pomiarów.

## Reguły

- Dzień, tydzień i godzina odnoszą się do Europe/Warsaw. Bieżący wykres obejmuje
  okres od 06:00 do teraz. Archiwum kończy się przed północą dnia następnego.
  Po północy wybór „Dzisiaj” i domyślny dzień tygodnia podążają za datą.
  Ręczny wybór dnia archiwalnego pozostaje bez zmian.
- Próg świeżości to 20 pełnych minut włącznie, przy pomiarach co 15 minut.
  Starszy odczyt i nieudane odświeżenie wymagają oznaczenia ostatniej znanej
  wartości i czasu. Nowy dzień nie dziedziczy poprzednich odczytów. Brak danych
  przed 06:00 jest normalny. Aktualny odczyt poza godzinami pracy nie oznacza,
  że obiekt jest otwarty. Rekomendacja wymaga potwierdzonej dostępności,
  wolnych miejsc i ponad 30 minut do końca.
- Zero oznacza pomiar. Nieznana wartość nie wchodzi do sumy jako zero. Przy
  niepełnych danych nie pokazujemy łącznej liczby osób. Nie interpolujemy
  brakujących odczytów. Brak danych i błąd pobrania mają różne komunikaty.
- Podpowiedź terminu wymaga ciągłego przedziału w grafiku, bez pełnej
  rezerwacji lub przerwy. Średnia wymaga co najmniej dwóch dni dla każdego
  kwadransa z poprzednich ośmiu wystąpień tego dnia tygodnia. Dla lodowiska
  potrzebna jest jawna ślizgawka. Przy braku potwierdzenia podajemy link do grafiku.
- Kolektor zapisuje tylko kompletny i poprawny odczyt dla czterech obiektów.
  Nie uzupełnia luk zerami i nie zapisuje limitu miejsc jako liczby osób.
  Codzienne średnie obejmują 14 poprzednich pełnych dni w Warszawie,
  niezależnie od strefy czasowej serwera bazy. Obliczenia nie zmieniają
  zapisanych znaczników czasu. Porównanie na wykresie obiektu przypisuje
  opóźniony pomiar do kwadransa, zachowując dokładną godzinę odczytu.

## Planowanie i dostęp do danych

W szczegółach obiektu można wybrać dzień od dziś do szóstego dnia włącznie
po dzisiejszym oraz pobyt 45, 60 lub 90 minut. Domyślna wizyta trwa godzinę.
Wybór dnia wizyty jest niezależny od daty archiwum. Podajemy najbliższe
dostępne godziny z grafiku także wtedy, gdy brakuje próby historycznej.
Rekomendujemy do dwóch niepokrywających się terminów o najniższej średniej.
Propozycje rozpoczynają się o pełnych kwadransach. Przy równej średniej
przed zaokrągleniem pierwszeństwo ma wcześniejsza godzina. Liczba torów
bez rezerwacji jest dolną granicą dla całego przedziału. Nie oznacza,
że tor jest pusty ani że ten sam tor jest wolny przez cały czas.

Wykres dnia, wykres średnich i wykres obiektu mają rozwijaną tabelę.
Eksport CSV powstaje lokalnie z wyświetlanych serii. Wiersz bez pomiaru
pozostaje pusty w odpowiedniej kolumnie, a zmierzone zero pozostaje zerem.

## Budżety i weryfikacja

Punkt odniesienia to `0595eb4`. Przed zmianami produkcyjny Vite wygenerował
1 324 kB JS (401 kB gzip). Cel to poniżej 200 kB gzip początkowego JS
bez modułu wykresów, brak pobierania tego modułu przy pustych danych oraz
nie większy łączny JS po otwarciu wykresów. Mierzymy ten sam lockfile
i produkcyjny build Vite na tej samej maszynie.

Odczyt bieżący ma wykonać jedno zapytanie o pomiary, bez zapytania o średnie
(wcześniej dwa zapytania poza obsługą sesji). Dla 72 punktów dziennych
i 448 wierszy średnich porównujemy medianę czasu obsługi widoku na 100
wywołaniach z podstawionym kursorem, na rozgrzanym procesie. Celem jest
brak regresji. Pomiar nie obejmuje PostgreSQL, sieci ani middleware.
Równoległe widoki mają dzielić jedno żądanie bieżących odczytów. Zmiana
długości wizyty ma wykorzystywać już pobrany grafik i średnie.

Na czterech przechowanych odpowiedziach grafiku (łącznie 3908 wydarzeń)
przetworzenie jednego dnia przed zmianą zajmuje lokalnie 3,13 ms
(mediana 20 prób, bez sieci). Budżet wyliczenia całego tygodnia wynosi
12 ms w tej samej próbie. Łącznie najwyżej jedno pobranie z BOSiR na
obiekt w ciągu 10 minut przy kolejnych zmianach dni w tym samym procesie.
Niedostępny obiekt można ponownie sprawdzić po minucie.

Najpierw odtwarzamy błędy testami. Wymagane jest co najmniej 80% pokrycia
nowych wykonywalnych linii osobno w React, Django i kolektorze. Sprawdzamy
także obie palety barw, telefon, komputer, nawigację klawiaturą i stany błędów.
Wyniki oraz ograniczenia zapisujemy oddzielnie od założeń.

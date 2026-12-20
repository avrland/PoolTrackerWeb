# Sprawdzenie porównań i planera

Stan lokalny z 20 grudnia 2026 r. względem `250a5de`.
[Specyfikacja i budżety](spec.md) opisują reguły oraz warunki pomiarów.

## Umowy i wycofanie

- React używa istniejących odpowiedzi `/api/timetable/` i `/api/typical/`
  dla wybranej daty. Dzień wizyty jest niezależny od dnia pomiarów.
  Przy zmianie godziny lub czasu trwania pozostają te same klucze zapytań.
  Błąd lub wstrzymane odświeżanie grafiku blokuje potwierdzenie terminu.
  Brak średnich pozwala pokazać godziny i numery torów bez szacowania obłożenia.
- Link do szczegółów ma postać
  `/pool/sport?visit=2026-12-20&at=17%3A00&duration=45`.
  Dzień i godzina dotyczą Warszawy. Domyślnie wizyta trwa 60 min.
  Bez godziny w szczegółach pojawiają się propozycje. Niepełny, błędny
  lub nieaktualny termin wymaga wyboru użytkownika. Zmiany w formularzu
  zastępują bieżący wpis historii, a powrót przywraca porównanie.
- Kopiowanie buduje adres wyłącznie z obiektu i parametrów wizyty.
  Przeglądarka tworzy pojedynczy wpis iCalendar z godzinami UTC, adresem
  i odnośnikiem do grafiku BOSiR. Adres i plik nie zawierają danych sesji.
  Plik nie wysyła zaproszeń. Czas w aplikacji kalendarzowej może być
  wyświetlany w lokalnej strefie urządzenia.
- Dla pływalni bierzemy część wspólną dostępnych numerów torów ze wszystkich
  przedziałów wizyty. Jeżeli część wspólna jest pusta, a w każdym przedziale
  jest dostępny tor, użytkownik zobaczy informację o konieczności zmiany toru.
  Grafik nie określa faktycznej liczby pływaków na poszczególnych torach.
- Django zachowuje dotychczasowy JSON. Kolektor zapisuje brak średniej
  w istniejących kolumnach `poolstats_history` jako SQL `NULL`, a API
  zwraca `null`. Wykres pomija taki punkt, tabela pokazuje „Brak”,
  pole w CSV pozostaje puste. Procent w CSV to liczba całkowita z jednostką
  w nagłówku. Wartości ponad 100% pozostają widoczne.
- Schemat i surowe pomiary pozostają bez zmian. Po aktualizacji kolektora
  nowe reguły zaczną obowiązywać po najbliższym udanym przeliczeniu historii
  (planowo o 00:05 w Warszawie). Przy wycofaniu przywrócić poprzednie
  wersje frontendu i kolektora, pozwolić poprzedniemu kolektorowi
  przeliczyć tabelę pochodną i sprawdzić wybrany dzień tygodnia w API.
  Nie usuwać wolumenu ani pomiarów.

## Testy i pokrycie

Najpierw odtworzono błędy na testach, m.in. zależność od pomiarów Rodzinnej,
nieprawidłowe traktowanie zer, powtórzenia w kwadransie, błędne tory,
czas po północy, utratę połączenia przy odświeżaniu oraz utratę fokusu.
Baza testowa PostgreSQL 16.16 działała jedynie na lokalnym gnieździe
w osobnym katalogu tymczasowym. Użyto środowisk Python 3.14 i Node.js 26
oraz zależności frontendu z pliku blokady.

| Środowisko | Wynik | Nowe wykonane linie / nowe wykonywalne linie |
| --- | ---: | ---: |
| React, Vitest i Testing Library | 165 / 165 | 211 / 211 |
| Kolektor, unittest z PostgreSQL | 25 / 25 | 15 / 15 |
| Django, testy i kontrola konfiguracji | 37 / 37 | bez zmian w kodzie |

Pokrycie wyznaczono z dodanych linii względem `250a5de`, wliczając nowe
pliki. Dla Reacta uwzględniono linie początkowe instrukcji z raportu
V8/Istanbul w `frontend/src/**/*.{js,jsx}` poza testami. Cały ten zakres
ma 610/690 wykonanych linii. W kolektorze użyto wierszy z coverage.py
dla `scrapper.py` i `db_handler.py` (150/163 łącznie). Nowe wykonywalne
wiersze znajdują się w `db_handler.py`.

Polecenia z katalogu głównego po przygotowaniu zależności i ustawieniu
`SCRAPPER_TEST_DATABASE_URL` na oddzielną bazę testową, zgodnie
z [instrukcją kolektora](../../scrapper/README.md), z zainstalowanym
`coverage` w środowisku Pythona, to

```sh
(cd frontend && npm run test:coverage -- --coverage.reporter=json --coverage.reporter=text \
  --coverage.include='src/**/*.{js,jsx}' --coverage.exclude='src/tests/**' && npm run build)
(cd tablechart && python manage.py check && python manage.py test chart_app chatbot_app)
python -m coverage run --source=scrapper -m unittest discover -s scrapper/tests
python -m coverage report --include='scrapper/scrapper.py,scrapper/db_handler.py'
```

Bez adresu bazy cztery testy transakcji są pomijane. W końcowej kontroli
na PostgreSQL wykonano wszystkie cztery, w tym wycofanie zapisu po błędzie
i rozróżnianie zera od braku danych. Dodatkowo w tymczasowej instalacji
uruchomiono migracje Django i zapisano siedem sztucznych pomiarów.
Sprawdzono odczyt za 14 dni, przeliczenie średnich, sesję Django, dane
bieżące, dostępne daty, archiwum oraz oba rodzaje średnich przez klienta
testowego Django. Wszystkie siedem surowych pomiarów pozostało w bazie.

## Porównania kontrolne i wydajność

- W kolejnych 14-dniowych oknach z `poolStats.csv` zestawiono wynik
  `generate_stats` z `chart_app.planning.averages` dla tych samych godzin
  i dni tygodnia. Zgadzały się wszystkie 38 268 niepustych wartości oraz
  zestawy kluczy. Przykładowo dla Sportowej w sobotę o 11:00 pomiar 78
  z 23 marca 2024 r. i dzień z samymi zerami 30 marca dają teraz 78.
  Poprzedni wynik wynosił 39.
- Dla czterech zapisanych grafików BOSiR na 19–25 grudnia 2026 r.
  porównano wynik planera z osobnym obliczeniem dostępnych torów minuta
  po minucie. Zgodność dla 5768 sprawdzonych terminów, z czego 1991 było
  dostępnych, a w 536 zmieniał się zestaw torów bez rezerwacji.
- Mediana 30 przeliczeń 1285 wierszy z 18–31 marca 2024 r. bez SQL
  wyniosła 3,27 ms po zmianie i 3,561 ms przed zmianą przy budżecie 8 ms.
- Początkowy JS po gzip wzrósł z 113,72 do 118,89 kB, całość z 312,90
  do 318,06 kB. Oba wyniki mieszczą się w budżetach 125 i 325 kB.
  Vite ostrzega o osobnym module wykresów (675,05 kB przed gzip,
  199,17 kB po gzip). Przy pustych wykresach moduł nie był pobierany.

## Kontrola w przeglądarce

W lokalnym Chromium na produkcyjnym buildzie i sztucznych odpowiedziach API
sprawdzono 7 stanów w 6 zestawach szerokości i palety. Użyto 320, 1024 i
1366 px w ciemnej oraz 390, 768 i 1366 px w jasnej palecie. Przeglądarka
korzystała ze strefy Nowego Jorku. Testy obejmowały dashboard, procenty
i tabelę, szczegóły, planer, porównanie, wybraną wizytę i rozwiniętą zmianę
torów. We wszystkich 42 kontrolach brak poziomego wyjścia strony poza
ekran, brak uszkodzonych obrazów oraz brak naruszeń zgłoszonych przez
axe-core 4.14.1 z regułami WCAG 2.0/2.1 A i AA. To częściowa kontrola
dostępności. Nie zastępuje testów z czytnikiem ekranu.

- Sprawdzono klawiaturę, powrót fokusu, zmianę daty oraz przełączenie
  motywu. Odstęp między etykietami godzin na wykresach zbiorczych przy
  320 px wzrósł z minimum −7 do minimum 13 px. Testy palety sprawdzają
  kontrast linii co najmniej 3:1 oraz tekstu osi co najmniej 4,5:1.
- Pobrano CSV i wpis kalendarza. Zweryfikowano liczby, puste pola, dzień
  oraz czas UTC. Schowek był symulowany łącznie z odmową zapisu.
  Testy jednostkowe obejmują przejście na czas letni i zimowy oraz północ.
- Zmiana czasu trwania, godziny i powrót do porównania nie powieliły
  żądań grafiku lub średnich. Dane testowe nie potwierdzają aktualności
  bieżących rezerwacji. Nie wykonywano wdrożenia ani pomiaru na produkcji.

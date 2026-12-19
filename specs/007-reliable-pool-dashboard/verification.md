# Wyniki weryfikacji

Punktem odniesienia jest `0595eb4`. Pomiary wykonano lokalnie na tej samej
maszynie, z osobną instalacją zależności, bez użycia produkcyjnej bazy
i kluczy usług. Wersje użyte w testach to Node.js 26, Vite 8.4.4,
Vitest 5.1.2, Python 3.14.2, Django 6.1.4 oraz coverage.py 7.18.0.

## Testy i pokrycie

| Obszar | Wynik | Nowe wykonywalne linie | Pełny zakres poniżej |
| --- | --- | --- | --- |
| React | 127 zaliczonych w 14 plikach | 269/269 (100%) | 446/530 (84,15%) |
| Django | 37 zaliczonych | 234/234 (100%) | 343/345 (99,42%) |
| Kolektor | 17 zaliczonych, 3 pominięte | 66/73 (90,41%) | 143/169 (84,62%) |

Nowe linie to część wspólna dodanych linii z `git diff -U0 0595eb4`
i linii wykonywalnych z raportów JSON. Dla całkiem nowych plików wliczono
wszystkie wykonywalne linie. W raporcie V8 wykonanie dowolnej instrukcji
zaczynającej się w danej linii pokrywa tę linię. W Pythonie wykorzystano
`executed_lines` i `missing_lines`. Wynik dotyczy linii, nie wszystkich
możliwych ścieżek działania.

- React obejmuje pliki JS i JSX w `frontend/src` poza `src/tests`, także
  istniejące moduły niewykorzystywane w aktywnym panelu.
- Django obejmuje `chart_app/views.py`, `chart_app/planning.py` i
  `tablechart/settings.py` w katalogu projektu Django.
- Kolektor obejmuje `scrapper/scrapper.py` i `scrapper/db_handler.py`.
  Nowe niepokryte linie to import w trybie skryptu i start pętli usługi.

### Powtórzenie pomiarów

Z katalogu głównego, po zainstalowaniu zależności odpowiednich usług
i pakietu `coverage` w środowisku testowym, można wykonać poniższe
polecenia. Dla Django wymagany jest lokalny `SECRET_KEY`.

```sh
(cd frontend && npm run test:coverage -- --coverage.reporter=json --coverage.reporter=text \
  --coverage.include='src/**/*.{js,jsx}' --coverage.exclude='src/tests/**')
(cd frontend && npm run build)
python tablechart/manage.py check
python -m coverage run --source=tablechart/chart_app,tablechart/tablechart \
  tablechart/manage.py test chart_app chatbot_app
python -m coverage json -o /tmp/pooltracker-django-coverage.json
python -m coverage run --source=scrapper -m unittest discover -s scrapper/tests -v
python -m coverage json -o /tmp/pooltracker-scrapper-coverage.json
```

Bazowy zestaw Vitest obejmował 71 testów. Przed poprawkami nowe testy
odtwarzały m.in. przerwanie zadania po błędzie źródła, zależność pomiarów
od tabeli średnich, utratę porównania dla pomiaru o 08:16, brak punktów
po przerwie, błędną kolejność terminów po zaokrągleniu i odmowę przesłania
nagłówka archiwum w lokalnym trybie CORS. Po zmianach przeszły również
testy dni świątecznych, przerw między kwadransami, zmiany roku, północy,
odnowienia sesji i nieudanego odświeżenia. Kontrola `manage.py check`
nie zgłosiła problemów.

## Wydajność

| Próba | Przed | Po | Kryterium |
| --- | --- | --- | --- |
| Początkowy JS po gzip | 401,18 kB | 113,72 kB | poniżej 200 kB |
| JS po doładowaniu wykresów, razem po gzip | 401,18 kB | 312,90 kB | bez wzrostu |
| Zapytania o dane przy pierwszym odczycie bieżącym | 2 | 1 | bez odczytu historii |
| Mediana czasu obsługi widoku bieżącego | 1,013 ms | 0,192 ms | bez regresji |
| Mediana przetworzenia czterech grafików | 3,13 ms za dzień | 3,717 ms za tydzień | poniżej 12 ms za tydzień |

Vite używał tego samego pliku blokady zależności. Moduł wykresów ma
675,05 kB przed gzip i 199,18 kB po gzip. Ostrzeżenie Vite o przekroczeniu
500 kB dla tej części pozostaje. Przy pustych seriach przeglądarka nie
pobrała modułu wykresów. Rozmiary JS nie uwzględniają czcionek ani CSS.

Dla widoku bieżącego wykonano 100 powtórzeń po rozgrzaniu procesu.
Kursor testowy udostępniał 72 odczyty i 448 wierszy średnich. Czas obejmuje
obsługę widoku z serializacją. Pomija sieć, middleware i czas wykonania SQL
przez PostgreSQL. Dla grafiku wykonano 20 powtórzeń na czterech zapisanych
odpowiedziach BOSiR obejmujących 3908 wydarzeń, bez czasu pobierania.
Test z pustą pamięcią podręczną odnotował cztery pobrania dla siedmiu
kolejno odwiedzanych dni w jednym procesie.

## Przeglądarka

Sprawdzono produkcyjny build w Chromium z testowymi odpowiedziami API,
językiem polskim i strefą przeglądarki `America/New_York`. Testowano
widok główny, szczegóły z porównaniem oraz planer z rozwiniętą tabelą.
Każdy sprawdzono w czterech konfiguracjach ekranu.

| Szerokość | Motyw | Widoki | Naruszenia wykryte przez axe |
| --- | --- | --- | --- |
| 320 px | ciemny | 3 | 0 |
| 390 px | jasny | 3 | 0 |
| 1366 px | ciemny | 3 | 0 |
| 1366 px | jasny | 3 | 0 |

Sprawdzono klawiaturą przejście do obiektu, zmianę dnia wizyty, otwarcie
i zamknięcie tabeli oraz przywrócenie fokusu. Zweryfikowano skok do
poprzedniego dnia z odczytami, powrót do dziś, niezależność archiwum
od planera, przełączanie motywu, rysowanie wykresów i pusty dzień.
Nie wykryto poziomego przewijania całej strony, błędów obrazów ani błędów
konsoli. Zmiana długości wizyty nie wywołała dodatkowych zapytań.
Axe 4.14.1 z regułami WCAG 2.0 i 2.1 A/AA uzupełnia kontrolę wizualną.
Wyniki dotyczą testowanych widoków i nie stanowią pełnego audytu WCAG.

## Ograniczenia

- Brak dostępnego serwera Docker i odizolowanego PostgreSQL. Trzy testy
  transakcji z `HistoryTransactionTests` wymagają `SCRAPPER_TEST_DATABASE_URL`.
  Bez tego ustawienia zostały pominięte. Testy API korzystały z klienta
  Django, sesji w pamięci i podstawionych kursorów. Granice 14 dni przy
  obu zmianach czasu sprawdzono na rzeczywistym zapytaniu SQLAlchemy
  w tymczasowej bazie SQLite w pamięci.
- Format odczytów źródłowych sprawdzono na przykładach z repozytorium.
  Nie potwierdzono pełnego cyklu pobrania i zapisu z działającej usługi.
- Nie wykonywano budowania obrazów, próby przywracania kopii ani wdrożenia.
  Obraz kolektora używa Pythona 3.11, a lokalny test korzystał z 3.14.2.
  Przed wydaniem pozostają kontrole na odizolowanym PostgreSQL i w Compose.

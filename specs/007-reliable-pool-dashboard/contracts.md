# Interfejsy panelu i planera

## Daty i pomiary

Daty kalendarzowe mają postać `YYYY-MM-DD` w strefie `Europe/Warsaw`.
Wszystkie opisane trasy przyjmują metodę GET. Cztery identyfikatory obiektów
to `sport`, `family`, `small` i `ice`. Tablice dla każdego obiektu są
wyrównane z tablicą czasu. Pomiar zerowy jest liczbą `0`. Wartość `null`
oznacza brak prawidłowej liczby osób. Puste tablice oznaczają brak odczytów.
Aplikacja oddziela ten stan od błędu HTTP.

| Trasa | Zawartość i ograniczenia |
| --- | --- |
| `/api/current/` | Dane od 06:00 do bieżącej chwili włącznie. `date` zawiera czas w formacie `YYYY-MM-DD HH:mm`, `lastdate` czas ostatniego pomiaru w formacie `DD.MM.YYYY HH:mm` albo komunikat o braku danych. `lastsport`, `sport_percent` i analogiczne pola pozostałych obiektów mogą być `null`. Odpowiedź zawiera też `opening` i `session_id`. |
| `/api/available-dates/` | Posortowana rosnąco lista `dates` z co najmniej jednym wpisem od 06:00 do teraz. Pamięć podręczna na 5 minut, osobny klucz dla każdego dnia. |
| `/get_date_data/?date=YYYY-MM-DD` | Sesja i nagłówek opisane poniżej. Tablice dnia od 06:00 do północy z wyłączeniem prawej granicy lub do teraz dla dnia bieżącego. Dodatkowe pole `display_date` ma format `DD.MM.YYYY`. Pusty dzień zwraca HTTP 200, puste serie i komunikat w polu `error`. |
| `/update_chart/stats0` … `/update_chart/stats6` | Średnie od poniedziałku do niedzieli. Pola `today`, `date_stat` z godzinami `HH:mm` i serie `sport_stat`, `family_stat`, `small_stat`, `ice_stat`. Historia w pamięci procesu przez 5 minut. |
| `/api/weather/` | Opcjonalna pogoda dla Białegostoku. Brak klucza lub wiarygodnej odpowiedzi daje HTTP 503. Udana odpowiedź jest przechowywana przez 10 minut. |

Niewłaściwe daty i numery dni tygodnia poza obsługiwanym zakresem zwracają
HTTP 400 po dopasowaniu trasy. Błąd odczytu pomiarów lub średnich zwraca
HTTP 503. Stan pogody, średnich i grafiku nie warunkuje odpowiedzi
`/api/current/`. Odczyt bieżący korzysta tylko z surowych pomiarów.

## Sesja archiwum

1. Przeglądarka pobiera `/api/current/` z obsługą ciasteczek. Dostaje
   ciasteczko sesji Django z flagą HttpOnly oraz losową wartość w polu
   `session_id`. Wartość w JSON jest oddzielnym tokenem zapisanym w sesji.
2. Żądanie archiwum przekazuje ten token przez `X-Session-Key` wraz
   z ciasteczkiem. Sam parametr URL nie wystarcza. Odpowiedzi obu tras mają
   `Cache-Control: no-store` wśród dyrektyw pamięci podręcznej.
3. Brak aktywnej sesji lub tokenu daje HTTP 401. Niezgodny token daje HTTP
   403. Po takim błędzie klient pobiera bieżące dane i ponawia żądanie
   archiwum najwyżej raz. Zmiana daty może anulować poprzednie pobranie.
   Użytkownik może ponowić nieudaną próbę ręcznie.

Produkcja używa wspólnego pochodzenia przez Nginx. W trybie deweloperskim
Django obsługuje nagłówek archiwum dla skonfigurowanych lokalnych adresów
Vite. Domyślna konfiguracja Vite korzysta z proxy. Dotychczasowe zasady
CSRF i bezpiecznych ciasteczek produkcyjnych pozostają w mocy.

## Planowanie

- `/api/timetable/` przyjmuje opcjonalne `?date=YYYY-MM-DD`. Pominięcie
  daty wybiera dzisiaj. Zakres obejmuje dzisiaj i sześć kolejnych dni.
  Każdy obiekt zawiera `day`, `tracks`, `holiday` i `events`. Przy błędzie
  źródła wartością obiektu jest `null`. Pusty zbiór wydarzeń również
  nie wystarcza do potwierdzenia dostępności.
- Wydarzenie ma początek `from` włącznie, koniec `to` wyłącznie, flagi
  `public` i `closed` oraz listę numerów torów `tracks`. Czas to lokalne
  minuty od północy. Wydarzenia przecinające północ są dzielone na dni.
  Niepełne minuty rezerwacji zwiększają czas blokady, a niepełne minuty
  wejść biletowanych skracają dostępność.
- Jeden udany odczyt kalendarza BOSiR obsługuje siedem dni i pozostaje
  w pamięci procesu przez 600 sekund. Błąd dotyczy konkretnego obiektu
  i jest zapamiętywany przez 60 sekund. Osobne procesy Gunicorna mają
  własne pamięci podręczne.
- `/api/typical/?date=YYYY-MM-DD` obsługuje archiwum oraz te same siedem
  dni. Zwraca obiekty z kwadransami jako kluczami, np.
  `{"sport":{"08:15":{"people":24,"days":5}}}` to fragment odpowiedzi.
  Pierwszy krok to średnia z odczytów w kwadransie dla każdej daty.
  Drugi nadaje każdej dacie równą wagę. Próbę stanowi do ośmiu poprzednich
  wystąpień wybranego dnia tygodnia. Pomijamy dni bez dodatnich pomiarów
  osobno dla każdego obiektu. Wynik pozostaje w pamięci przez godzinę.
- Planer wymaga minimum dwóch dni pomiarów na każdy kwadrans wizyty.
  Bierze pod uwagę każdą zmianę rezerwacji. Na lodowisku i w święta
  konieczne są jawne wejścia biletowane. Liczba wolnych od rezerwacji
  torów uwzględnia nakładające się rezerwacje tych samych torów.
  Zmiana długości wizyty nie wymaga nowego pobrania.

## Kolektor i zgodność

Kolektor pobiera wszystkie cztery liczby razem. W razie braku którejkolwiek
wartości, niejednoznaczności lub błędu źródła pomija zapis i zachowuje
harmonogram. O 00:05 w Warszawie wylicza średnie ze zbioru od północy
sprzed 14 dni do początku dzisiaj z wyłączeniem dzisiejszych danych.
W tabeli średnich obowiązują wcześniejsze reguły wyboru godzin od 06:00
do 21:59 i pomijania dni z samymi zerami dla pływalni Rodzinnej.
Planer liczy własne porównania z surowych odczytów.

Nie ma migracji ani zmiany typu kolumn. Wartości w `"poolStats"."date"`
pozostają lokalnym czasem warszawskim bez strefy. Odświeżenie historii
nadal zastępuje pochodną tabelę w jednej transakcji. Eksport CSV powstaje
w przeglądarce i nie przekazuje tokenu.

## Wydanie i wycofanie

Dla klientów archiwum istotne są wymagany nagłówek, odrębny token
i obsługa `null`. Frontend i API należy wydawać razem. Po wdrożeniu
trzeba sprawdzić odczyt bieżący, archiwum, planowanie, stan połączenia
z bazą i kolejny zapis kolektora. Przy wycofaniu uruchomić poprzednie
zgodne obrazy usług `frontend`, `web` i `scrapper` z tą samą konfiguracją
i wolumenem PostgreSQL. Przeładować aplikację, odnowić sesję i powtórzyć
kontrolę. Wycofanie kodu nie wymaga usuwania ani odtwarzania surowych
pomiarów. W tej gałęzi nie wykonywano wdrożenia.

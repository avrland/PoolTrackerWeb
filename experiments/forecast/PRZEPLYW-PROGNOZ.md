# PoolTracker | Jak powstaje prognoza obłożenia

**Dokumentacja pilotażu · 22 grudnia 2026 r.**
Zakres obejmuje Pływalnię Rodzinną, Kameralną i Sportową w Białymstoku. Wszystkie godziny są podane w czasie warszawskim.

## 1. Co przewidujemy

Wynik odpowiada na pytanie „Ile osób będzie jednocześnie na basenie o danej godzinie?”. Proces działa w tle bez otwierania strony. Każdą prognozę porównuje z prostą metodą statystyczną, a po nadejściu odczytu ocenia obie metody.

| Pływalnia | Horyzont | Co przewiduje model | Co wyróżnia podgląd |
|---|---|---|---|
| Rodzinna | 30 minut | Zmianę liczby osób | ML |
| Kameralna | 30 minut | Zmianę liczby osób | ML |
| Sportowa | 30 minut | Zmianę liczby osób | Statystykę |
| Rodzinna | Następny dzień | Liczbę osób co kwadrans | ML i średnią historyczną |

Na Sportowej prosta korekta wypadła lepiej w [badaniu historycznym](README.md). Pilotaż nadal mierzy skuteczność obu metod. Widok sam nie przełącza metody po jednym lepszym dniu.

## 2. Przepływ danych

```mermaid
flowchart TD
    A["API Miejskoaktywni"] --> B["Scraper co 15 minut"]
    B --> C[("PostgreSQL · poolStats")]
    C -->|Odczyt trzech basenów| D["Proces forecast"]
    E["Archiwum seed.csv.gz"] --> D
    D -->|Zakończone dni| F["Trening czterech modeli"]
    F --> G["Prognoza ML i statystyka"]
    D -->|Bieżące i historyczne pomiary| G
    G -->|Pierwsza prognoza na dany termin| H[("SQLite · pilot.sqlite")]
    D -->|Pomiar z godziny docelowej| H
    H --> I["forecast.json"]
    H --> J["daily.json"]
    I --> K["Nginx i React · /prognoza-test"]
    J --> L["Django · /admin/prognozy/ · CSV"]
```

**Źródło.** [Scraper](../../scrapper/scrapper.py) pobiera dane z API Miejskoaktywni o pełnych kwadransach. Obecny scraper wymaga kompletu danych wszystkich obiektów. Brak danych lodowiska może więc spowodować pominięcie odczytu, choć model korzysta tylko z pól `date`, `sport`, `family` i `small`.

**Historia.** Proces łączy archiwum do 19 grudnia 2026 r. z odczytami PostgreSQL. Na pierwszym uruchomieniu czyta bazę od początku ostatniego dnia archiwum, a następnie od początku dnia poprzedzającego ostatni zapisany odczyt. W razie nakładania się danych pierwszeństwo ma bieżąca baza. Pomiary trafiają do kwadransów. Brakujące wartości pozostają puste. Wartości ujemne i powyżej progów kontrolnych 360, 450 oraz 90 osób odpowiednio dla Sportowej, Rodzinnej i Kameralnej są odrzucane.

**Czas.** Około 20 sekund po każdym kwadransie proces sprawdza bazę. Między 06:00 a 21:59 przy opóźnieniu odczytu ponawia próbę co minutę. Prognozowane terminy przypadają od 07:00 do 20:45. Podgląd ukrywa prognozy krótkoterminowe po 20 minutach od pomiaru.

## 3. Trening i prognozowanie

[Proces forecast](worker.py) buduje cztery niezależne regresory przy starcie i po zmianie daty w Warszawie. Każdy trening zaczyna się od początku i obejmuje całą dostępną historię zakończonych dni. Modele są przechowywane w pamięci. Nowy odczyt od razu wpływa na kolejną prognozę, a do danych treningowych trafia po zakończeniu dnia.

Algorytm **HistGradientBoostingRegressor** buduje kolejne drzewa decyzyjne, które korygują błędy poprzednich. W konfiguracji pilotażu model ma 100 iteracji, do 15 liści na drzewo, minimum 40 przykładów na liść i stałe ziarno 42. Wczesne zatrzymanie jest wyłączone. Trening wymaga przynajmniej 500 poprawnych przykładów dla każdego modelu.

[Przygotowanie cech](evaluate.py) uwzględnia kwadrans, dzień tygodnia, weekend, miesiąc, rok oraz historię tego samego dnia tygodnia o tej samej godzinie. Model dostaje średnią i medianę z ośmiu tygodni, średnią z trzech tygodni, wynik sprzed tygodnia i liczbę dostępnych obserwacji. Statystyki obejmują dni z przynajmniej jednym dodatnim odczytem od 06:00.

### Prognoza za 30 minut

Model korzysta również z odczytu bieżącego, odczytów sprzed 15 i 60 minut, zmiany z ostatnich 30 minut i typowego obłożenia o bieżącej godzinie. Do bieżącego odczytu dodaje przewidywaną zmianę. Metoda porównawcza dodaje do ostatniego odczytu różnicę średnich historycznych dla terminu docelowego i godziny pomiaru. Obie prognozy mają dolną granicę zera.

Nowa prognoza wymaga pomiaru młodszego niż 15 minut, dodatniego odczytu tego dnia oraz historii z co najmniej dwóch aktywnych dni dla obu kwadransów. Brak wymaganych danych wstrzymuje prognozę.

**Przykład ilustracyjny.** O 17:00 na basenie jest 80 osób. Model przewiduje przyrost o 12 osób. Typowa zmiana z historii wynosi 8 osób. O 17:30 odczyt wskazuje 94 osoby.

| Metoda | Prognoza na 17:30 | Błąd bezwzględny | Trafienie w granicy 5 osób |
|---|---:|---:|---|
| ML | 92 | 2 | Tak |
| Statystyka | 88 | 6 | Nie |

### Prognoza na jutro

Dla Rodzinnej drugi model przewiduje obłożenie dla maksymalnie 56 kwadransów następnego dnia. Do porównania służy średnia z co najmniej dwóch dostępnych obserwacji z ośmiu poprzednich takich dni tygodnia. Prognoza na poniedziałek wystawiona w niedzielę trafia do raportu poniedziałkowego.

## 4. Ocena trafności w panelu administratora

**Panel → Trafność prognoz → [raporty dzienne](https://basen.bialystok.pl/admin/prognozy/).** Dostęp do raportu i eksportu CSV wymaga konta superużytkownika. Dostępne okresy obejmują dzisiaj, 7, 30 i 90 dni oraz całą historię pilotażu.

1. W SQLite unikatowy klucz łączy pływalnię, termin docelowy i horyzont. Ponowienie obliczeń nie nadpisuje pierwszej prognozy.
2. Po nadejściu prawidłowego pomiaru proces wpisuje wynik rzeczywisty. Zero jest prawidłowym wynikiem. Brak pomiaru pozostawia ocenę pustą.
3. Przy każdej publikacji proces przelicza historię według dat docelowych. Widok pokazuje dzisiejszy dzień w toku, po północy zachowuje go jako dzień historyczny. Późniejsze odczyty pobrane przez proces uzupełniają ocenę.
4. [Django](../../tablechart/chart_app/forecast_reports.py) czyta prywatny plik dzienny, filtruje okres i serię oraz generuje CSV. Publiczny podgląd prezentuje osobne podsumowanie z ostatnich 30 dni.

| Wskaźnik | Interpretacja |
|---|---|
| Ocenione / terminy | Ile prognoz ma wynik rzeczywisty spośród tych, których termin już minął. Nie obejmuje kwadransów bez wystawionej prognozy. |
| MAE | Średnia wartości bezwzględnych różnic między prognozą a pomiarem. Niższa wartość oznacza większą dokładność. |
| Trafienia ±5 | Odsetek ocenionych prognoz, których błąd nie przekracza pięciu osób. |
| Zysk ML w CSV | MAE statystyki minus MAE modelu. Wynik dodatni oznacza przewagę ML. |

Obie metody są oceniane na identycznych pomiarach. Błędy liczymy przed zaokrągleniem prognozy do liczby całkowitej. Przy porównywaniu wielu dni należy ważyć dzienne średnie liczbą ocenionych prognoz. Dzień z dwoma pomiarami daje znacznie słabsze podstawy do oceny niż dzień z kompletem 56 pomiarów.

## 5. Stos technologiczny

| Warstwa | Technologia | Rola |
|---|---|---|
| Uruchomienie | Docker Compose, Python 3.14 slim | Osobny proces na CPU, po jednym wątku OpenMP i OpenBLAS |
| Model | scikit-learn 1.8.0 | Regresja gradientowa z drzewami decyzyjnymi |
| Przetwarzanie | pandas 2.3.3, NumPy 2.4.1, SciPy 1.17.0 | Szeregi czasowe, statystyki i obliczenia numeryczne |
| Źródło | PostgreSQL 16, psycopg2-binary 2.9.13 | Odczyt pomiarów w sesji tylko do odczytu |
| Historia pilotażu | SQLite, wolumen Docker `forecast_state` | Odczyty, pierwsze prognozy i wyniki rzeczywiste |
| Podgląd | Nginx, React 19, TanStack Query | Pobieranie `/api/forecast.json` co minutę przy aktywnym widoku |
| Administracja | Django 6.1.4, szablony HTML, CSV | Sesja administratora, filtry i raporty |

Wersje dotyczą [obrazu prognoz](Dockerfile), jego [zależności](requirements.txt) i [aplikacji Django](../../tablechart/requirements.txt). Obliczenia odbywają się na serwerze bez zewnętrznej usługi ML, GPU i płatnego API modelu.

## 6. Eksploatacja i ograniczenia

- Wystarczy jedna instancja `forecast`. Proces sam wykonuje trening, predykcję i ocenę. Nie wymaga osobnego harmonogramu.
- [Kontrola stanu](health.py) sprawdza świeżość publikacji i treningu. Przy braku nowych odczytów należy porównać `latestReading` z `updated` i sprawdzić usługę `scrapper`.
- Wolumen `forecast_state` wymaga osobnej kopii zapasowej. Utrata SQLite oznacza utratę historii wystawionych prognoz. Samo odtworzenie odczytów PostgreSQL nie przywraca historycznych ocen.
- Model nie uwzględnia jeszcze rezerwacji torów, świąt, ferii, pogody ani przerw technicznych. Nawet trafna prognoza liczby osób nie potwierdza dostępności toru.
- [Instrukcja wdrożenia i powrotu do poprzedniej wersji](README.md#wdrożenie-na-działającym-serwerze) opisuje kolejność aktualizacji usług.

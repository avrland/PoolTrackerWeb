# Czy warto prognozować obłożenie pływalni w Białymstoku?

**Raport z testów wstępnych • 20 grudnia 2026**

Warto uruchomić pilotaż prognozy na 30 minut dla Rodzinnej i Kameralnej. Na Rodzinnej zysk jest największy w liczbie osób, na Kameralnej w procentach. Na Sportowej wystarczy na razie prosta korekta aktualnego pomiaru. W planerze na kolejne dni rekomenduję test ML tylko na Rodzinnej.

Prognozujemy liczbę osób przebywających jednocześnie na pływalni co 15 minut. Dane nie pozwalają policzyć unikalnych wejść ani zagwarantować wolnego toru. Wszystkie wyniki dotyczą wyłącznie trzech basenów. Eksperyment wykonano poza działającą aplikacją.

## Czy warto wyjść na basen teraz?

Porównałem prognozy na 30 minut na tych samych kwadransach. Prosta korekta dodaje do obecnego odczytu typową zmianę przez następne pół godziny według średnich planera. Model ML uczy się przewidywać zmianę liczby osób. MAE to średnia bezwzględna różnica między prognozą a pomiarem, w osobach. Niżej oznacza lepiej.

| Pływalnia | Liczba prognoz | Bez zmiany | Prosta korekta | ML | Redukcja MAE względem korekty | 90% błędów ML do |
|---|---:|---:|---:|---:|---:|---:|
| Rodzinna | 12 929 | 15,82 | 14,48 | **12,63** | 12,8% | 26,74 osoby |
| Kameralna | 9 951 | 8,19 | 3,69 | **3,04** | 17,7% | 6,38 osoby |
| Sportowa | 11 799 | 10,69 | **9,57** | 9,89 | −3,3% | 20,88 osoby |

Szacowany 95% przedział dla redukcji MAE w osobach wynosi od 1,55 do 2,15 na Rodzinnej, od 0,58 do 0,71 na Kameralnej i od −1,56 do 0,65 na Sportowej. Na Sportowej nie widać pewnej przewagi. W lipcu błąd ML sięgał tam 21,03 osoby wobec 9,03 przy powtórzeniu odczytu na wszystkich dostępnych parach. Prawie 48% lipcowych pomiarów w badanych godzinach aktywnych dni wynosiło zero. Z samych pomiarów nie ustalimy przyczyny.

Na Rodzinnej tylko 28,5% prognoz ML trafiło z dokładnością do pięciu osób. Lepiej pokazywać przybliżony poziom ruchu z informacją o niepewności. Na Kameralnej w tej samej tolerancji mieściło się 83,7% prognoz. Podane percentyle opisują historyczny błąd, nie gwarantują dokładności konkretnej prognozy.

## Czy model pomoże zaplanować wizytę?

Dla kolejnych 1–6 dni wykorzystałem wyłącznie informacje dostępne przed rozpoczęciem tego okresu. Prognoza dla danego terminu jest taka sama dla każdego z tych wyprzedzeń, gdyż najnowsza cecha pochodzi z tego samego dnia tygodnia tydzień wcześniej. Punktem odniesienia jest [obecny planer](../../tablechart/chart_app/planning.py) z co najmniej dwoma aktywnymi dniami z poprzednich ośmiu tygodni.

| Pływalnia | Kwadranse | MAE planera | ML od IX 2025 | ML z archiwum | Redukcja MAE wobec planera z 95% przedziałem w osobach |
|---|---:|---:|---:|---:|---:|
| Rodzinna | 12 932 | 20,03 | 20,94 | **18,42** | 1,61 [0,48 do 2,93] |
| Kameralna | 9 956 | 3,85 | 3,78 | **3,61** | 0,24 [0,11 do 0,39] |
| Sportowa | 11 804 | 16,25 | 17,19 | **15,63** | 0,62 [−1,37 do 2,37] |

**Starsze dane poprawiły średni wynik ML na wszystkich trzech basenach.** Jednak na Sportowej na podzbiorze ze znanym odczytem sprzed tygodnia samo powtórzenie tamtego wyniku dało MAE 14,11 wobec 15,84 dla ML. Przewaga zależy od sezonu.

### Praktyczny test wyboru godziny

Każdego dnia z kompletem danych metoda wybierała najspokojniejszą pełną godzinę zaczynającą się o 16, 17, 18, 19 lub 20. Porównałem rzeczywistą średnią z czterech kwadransów wybranej godziny z najlepszą dostępną tego wieczoru. W tabeli widać średnią liczbę dodatkowych osób względem idealnego wyboru. Przy remisie wygrywała wcześniejsza godzina.

| Pływalnia | Wieczory | Planer | ML z archiwum |
|---|---:|---:|---:|
| Rodzinna | 229 | 9,92 | **7,06** |
| Kameralna | 176 | **1,60** | 1,63 |
| Sportowa | 209 | **8,36** | 9,14 |

Na Rodzinnej ML pozwolił wybrać godzinę ze średnio **2,86 osoby mniej** niż planer. Na Kameralnej niewielka poprawa błędu prognozy nie przełożyła się na trafniejszy wybór. Test pomija rezerwacje i częściowe zamknięcia, więc godzina z zerami mogła być niedostępna. To symulacja wyboru na podstawie obłożenia, a nie ocena pełnej rekomendacji wizyty.

## Dane i wiarygodność

- Zweryfikowałem zgodność ośmiu CSV z [Data_snapshots na GitHubie](https://github.com/avrland/PoolTracker/tree/cf032e7e721a06e0b5536b8659d345a5873694f7/Data_snapshots) według identyfikatorów plików Git. Siedem eksportów z lat 2023–2024 dało 49 472 różne kwadranse ze 130 406 wierszy. Plik z 25.09.2026 odpowiada lokalnemu poolStats.csv. Uzupełnienie pochodzi z [publicznych wykresów](https://basen.bialystok.pl/) do 19.12.2026 włącznie.
- Łącznie 90 282 różne znaczniki kwadransów od 05.03.2023. Między 21.09.2024 a 29.09.2025 jest luka. Nie interpolowałem braków. Powtórzenia scaliłem medianą. Odrzuciłem 131 ujemnych wartości i jeden odczyt 2245 na Kameralnej. Próg kontrolny przyjąłem na poziomie trzykrotności pojemności z aplikacji.
- Test od 01.04 do 19.12.2026, godziny 07:00–20:45 czasu miejscowego. Modele trenowane osobno dla każdego basenu co miesiąc na wcześniejszych danych z siedmiodniowym buforem. Cechy obejmują kwadrans, dzień tygodnia, weekend, miesiąc, rok i statystyki z ośmiu tygodni. Model krótkoterminowy korzysta dodatkowo z dostępnych już odczytów i zmian. Porównałem drzewa ze wzmacnianiem gradientowym (HistGradientBoostingRegressor) przewidujące poziom lub zmianę z prostymi regułami. Oba warianty krótkoterminowe dały podobne wyniki.
- W ocenie uwzględniłem dni z co najmniej jednym dodatnim odczytem od 06:00, zachowując zera wewnątrz dnia. To filtr oceny znany po fakcie. Wyłączył odpowiednio 1784, 3976 i 2688 kwadransów na Rodzinnej, Kameralnej i Sportowej. Wyniki dotyczą dni z ruchem. Model nie rozpoznaje zamknięć. Nocne zera nie poprawiają wyników.
- Przedziały oszacowałem przez 5000 losowań całych tygodni z powtórzeniami, porównując metody na tych samych pomiarach. To orientacyjna ocena zmienności w jednym okresie testowym. Warianty porównano na tym samym okresie, więc potrzebne jest niezależne sprawdzenie na kolejnych tygodniach.

## Proponowany pilotaż

Przez 6–8 tygodni zapisywać prognozy obok wyników prostych reguł bez zmiany rekomendacji dla użytkownika. Dołączać grafik obowiązujący w momencie prognozy, liczbę wolnych torów, święta i ferie. Przy nieaktualnych danych lub zamknięciu wstrzymać prognozę. Sprawdzić osobno szczyt, weekendy i okresy zmian grafiku. Przed sezonem letnim powtórzyć test na dniach ze zmienionymi godzinami pracy.

Proponowany warunek publikacji prognozy na 30 minut to co najmniej 10% niższy MAE niż prosta korekta bez wzrostu 90. percentyla błędu. Dla planera na Rodzinnej sprawdzić, czy po uwzględnieniu dostępności torów pozostaje korzyść co najmniej dwóch osób przy wyborze godziny. To proponowane progi decyzji produktowej.

## Odtworzenie obliczeń

Z katalogu głównego PoolTrackerWeb, przy sąsiednim repozytorium PoolTracker z powyższej wersji i Pythonie 3.14, uruchom w osobnym środowisku:

```sh
python -m pip install -r experiments/forecast/requirements.txt
OMP_NUM_THREADS=1 python experiments/forecast/evaluate.py experiments/forecast/chart-days.csv --output /tmp/pool-predictions.csv
```

[Wyniki miesięczne](results.txt) zawierają kolejne porównania na wspólnych rekordach. Sekcja plan dotyczy planera, 30 min obejmuje wszystkie dostępne pary, matched wymaga także prostej korekty, weekly wymaga odczytu sprzed tygodnia. Gain CI oznacza przedział redukcji MAE względem pierwszej metody w sekcji. [Skrypt pobierania](download.py) przyjmuje ścieżkę nowego pliku CSV. Do odtworzenia testu wystarczy dołączony zapis danych.

## Pilotaż w tle

[Jak powstaje prognoza i jak oceniamy trafność](PRZEPLYW-PROGNOZ.md)

### Wdrożenie na działającym serwerze

Z gałęzi pilotażu wyślij commity do repozytorium poleceniem `git push -u origin feature/pool-forecast-pilot`. Poniższe kroki wykonuj wyłącznie na serwerze, w katalogu działającego projektu Compose z jego dotychczasowym plikiem `.env`. Zachowaj tę samą nazwę projektu i pliki konfiguracji. Potrzebny jest Docker Compose v2 z obsługą `up --wait`.

1. Sprawdź, czy katalog roboczy jest czysty i czy działają `db`, `web` i `scrapper`. Zapisz nazwę bieżącej gałęzi i identyfikator wdrożonego commita do ewentualnego powrotu.

```sh
git status -sb
git rev-parse HEAD
docker compose ps db web scrapper
```

2. Pobierz gałąź i zbuduj trzy obrazy. Budowa sprawdza m.in. plik historii, obsługę prognoz, kontrolę stanu i widok React. Zatrzymaj wdrożenie przy błędzie dowolnego polecenia. Nie trzeba importować CSV, tworzyć tabel w PostgreSQL, zmieniać zmiennych środowiska ani dodawać zadania cron.

```sh
git fetch origin
git switch feature/pool-forecast-pilot
git pull --ff-only origin feature/pool-forecast-pilot
docker compose config --quiet
docker compose build forecast web frontend
```

3. Najpierw uruchom jedną instancję procesu prognoz. Zaktualizuj panel Django i frontend dopiero po uzyskaniu stanu `healthy`. Parametr `--no-deps` pozostawia istniejące usługi bez zmian. Przy pierwszej instalacji całej aplikacji zastosuj zamiast tego standardową procedurę z głównego README.

```sh
docker compose up -d --no-deps --wait --wait-timeout 300 forecast
docker compose logs --tail=30 forecast
docker compose up -d --no-deps web
docker compose up -d --no-deps --force-recreate frontend
docker compose ps forecast web frontend
curl -fsSI https://basen.bialystok.pl/prognoza-test
curl -fsS https://basen.bialystok.pl/api/forecast.json
```

4. Sprawdź HTTP 200 na obu adresach. JSON zawiera `updated` (publikacja), `trained` (trening), `latestReading` (ostatni pomiar w historii) i trzy wpisy w `pools`. Kontrola stanu wymaga publikacji po uruchomieniu, odświeżenia w ostatnich 20 minutach i treningu w ostatnich 26 godzinach. Nie gwarantuje dopływu nowych pomiarów. Przy starych danych sprawdź `docker compose logs --tail=30 scrapper`. Po pierwszym trafieniu w termin prognozy i pobraniu odczytu powinny pojawić się wpisy w `recent` oraz wzrosnąć liczniki `scores.n`. Ocenę prognoz na jutro zobaczysz najwcześniej następnego dnia.

Strona `/prognoza-test` nie ma odsyłacza w serwisie i ma ustawione noindex. Każdy znający adres może odczytać wyniki. Nginx udostępnia tylko plik podsumowania pod `/api/forecast.json`. Jeśli serwer korzysta z dodatkowego proxy lub CDN, przekaż oba adresy do istniejącego frontendu i wyłącz cache dla JSON.

### Dzienna trafność w panelu

Po zalogowaniu kontem superużytkownika wejdź w **Trafność prognoz** pod adresem `/admin/prognozy/`. Widok i eksport CSV wymagają tej samej sesji co statystyki. Sprawdź, czy po wylogowaniu ten adres przekierowuje do logowania. Kontener web odczytuje z wolumenu plik `daily.json` w trybie tylko do odczytu. Nie wystawiaj tego pliku przez proxy.

Przy każdej aktualizacji proces forecast odtwarza dzienne zestawienie z zachowanych prognoz. Po północy czasu warszawskiego wczorajszy dzień przechodzi do historii. Raport dotyczy daty docelowej prognozy. Dane sprzed uruchomienia pilotażu służą wyłącznie do treningu. Dla każdej pływalni osobno porównujemy ML i statystykę na 30 minut. Rodzinna ma także odrębny wynik na kolejny dzień. MAE podajemy w osobach. Odsetek trafień obejmuje błędy do 5 osób włącznie. W CSV dodatni zysk oznacza mniejszy MAE modelu. Rzeczywiste zera wchodzą do obliczeń, brakujące pomiary i przyszłe terminy nie wchodzą. Ponowne uruchomienie z tym samym wolumenem zachowuje historię. Nie potrzeba crona ani nowej migracji Django.

### Wycofanie wdrożenia

Zatrzymaj proces poleceniem `docker compose stop forecast` jeszcze na gałęzi pilotażu. Przywróć wcześniej zapisaną wersję kodu i wykonaj `docker compose up -d --no-deps --build --force-recreate web frontend`. Zachowaj wolumen `forecast_state` na wypadek wznowienia pilotażu. Nie używaj `docker compose down -v`, bo usuwa również dane bazy projektu.

### Dane i harmonogram

Proces forecast czyta PostgreSQL, a w wolumenie forecast_state przechowuje własną bazę SQLite z odczytami i prognozami. Nie zmienia schematu aplikacji. Kopia PostgreSQL nie obejmuje tego wolumenu. Należy zachować go przy aktualizacji. Pierwsze uruchomienie korzysta z dołączonej historii trzech pływalni do 19.12.2026 i późniejszych danych z bazy. Polecenie `python experiments/forecast/seed.py` odtwarza tę historię z plików użytych w badaniu.

Przy starcie i po zmianie daty w Warszawie proces trenuje modele od początku na zakończonych dniach. Co kwadrans, około 20 sekund po pełnym kwadransie, odświeża pomiary. Przy opóźnieniu w dzień ponawia odczyt co minutę. Prognoza dotyczy 30 minut od pomiaru, niezależnie od chwili otwarcia strony. Cele obejmują 07:00–20:45. Potrzebne są dodatni odczyt w danym dniu i statystyki porównawcze dla obu godzin. Podgląd ukrywa odczyty starsze niż 20 minut. Prognozy na jutro dla Rodzinnej nie uwzględniają zamknięć ani rezerwacji.

Pierwsza prognoza dla danego terminu pozostaje w historii. Późniejszy prawidłowy pomiar pozwala obliczyć błąd obu metod. Średnia obejmuje ostatnie 30 dni z uwzględnieniem rzeczywistych zer, także podczas zamknięć. Wyniki pilotażu i testu historycznego mogą się różnić.

### Podgląd lokalny bez Dockera

Zainstaluj zależności eksperymentu oraz frontendu zgodnie z plikiem blokady. Uruchom w oddzielnych terminalach z katalogu projektu.

```sh
OMP_NUM_THREADS=1 python experiments/forecast/worker.py --state .forecast --public
```

```sh
cd frontend
FORECAST_PREVIEW=1 npm run dev -- --host 127.0.0.1 --port 5187
```

Adres podglądu to http://127.0.0.1:5187/prognoza-test. Tryb publiczny pobiera bieżący dzień z publicznego API, bez uzupełniania wcześniejszych dni po przestoju. Wymaga działającego komputera i obu procesów. Stan lokalny i wolumen Compose są niezależne.

Testy procesu można wykonać poleceniem `OMP_NUM_THREADS=1 python experiments/forecast/test_worker.py`. Testy widoku w katalogu frontend uruchamia `npm run test:run`.

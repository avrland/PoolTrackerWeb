# Uczciwe porównanie zajętości i terminów

## Czego brakuje

- Do tej pory brak aktywności na pływalni Rodzinnej eliminował odczyty
  pozostałych obiektów z wykresu średnich. W 6 dniach z `poolStats.csv`
  Rodzinna miała tylko zera między 06:00 a 21:59, choć inny obiekt miał
  dodatnie pomiary. W innych dniach brak aktywności jednego obiektu mógł
  obniżyć jego średnią o połowę. Dane zawierają też wartości ujemne.
- Łatwo pomylić mniejszą liczbę osób z mniejszym obłożeniem. Połowa
  pojemności to 15 osób na Kameralnej, 60 na Sportowej i 75 na Rodzinnej.
- Gdy ktoś ma czas np. jutro o 18:00, potrzebuje porównania dostępności
  basenów przez cały pobyt. Dotychczasowe propozycje dotyczyły pojedynczego
  obiektu i mogły omijać tę godzinę.

## Średnie

Okno obejmuje 14 pełnych dni w Warszawie i kwadranse od 06:00 do 21:45.
Ujemne liczby oraz braki odrzucamy przed liczeniem średniej. Dzień
uwzględniamy dla danego obiektu, jeśli ma co najmniej jeden dodatni
pomiar w tym zakresie. Bez informacji o otwarciu jest to przybliżenie,
które stosuje też porównanie z ośmiu tygodni. Same zera nie dowodzą
zamknięcia. Na aktywnym dniu zero pozostaje poprawnym pomiarem.

Każda data ma taki sam wpływ na wybrany kwadrans. Najpierw obliczamy
średnią dla kwadransa danego dnia, potem dla dni tygodnia. Dopiero
końcową wartość zaokrąglamy do liczby całkowitej. Bez prób zapisujemy
SQL NULL, a wiersz bez żadnego obiektu pomijamy. Zmiana dotyczy tylko
pochodnej tabeli przy najbliższym przeliczeniu. Bez zmiany schematu,
przepisywania pomiarów ani utraty atomowości odświeżania.

## Porównania

1. Oba wykresy zbiorcze mają przełącznik między liczbą osób a procentem
   pojemności obiektu. Jednostka jest czytelna również w dymku, tabeli
   i eksporcie CSV. Wartości powyżej 100% pozostają widoczne. Brak
   pozostaje brakiem. Przełączenie nie wykonuje żądania do serwera.
2. Użytkownik może porównać trzy pływalnie dla jednej daty, godziny
   i długości wizyty. Dostępne dni to dziś i sześć następnych dni,
   a pobyty trwają 45, 60 albo 90 minut. Początki przypadają na pełne
   kwadranse. O wyniku decydują cały przedział i wszystkie rezerwacje.
3. Porównanie informuje o najmniejszej liczbie torów bez rezerwacji,
   typowym procencie zajętości i wielkości próby. Brak średnich nie ukrywa
   godzin. Brak grafiku nie daje podstaw do polecenia pływalni. Przy braku
   miejsca można poszukać późniejszego terminu. Wynik nie jest rezerwacją.
   Dotychczasowe propozycje i ślizgawki w szczegółach pozostają dostępne.
4. Zmiana planów nie powinna zmieniać daty archiwum ani wymagać podawania
   danych osobowych. Czas odnosimy do Warszawy również na telefonie
   ustawionym w innej strefie.
5. Dla dokładnego terminu, który mieści się w grafiku, można skopiować
   link do szczegółów albo pobrać pojedyncze wydarzenie iCalendar.
   Brak dostępu do schowka pozostawia link do ręcznego zaznaczenia.
   Zapis pliku działa lokalnie, nie dodaje rezerwacji, nie wymaga
   konta i nie wysyła zaproszeń. Godzina w pliku ma wskazywać ten sam
   moment zimą i latem niezależnie od położenia użytkownika.
6. Osie wykresu muszą mieścić się przy szerokości 320 px. Kontrolujemy
   odstęp godzin i kontrast osi oraz linii względem tła obu motywów.
7. Przy jawnym wpisie biletowanym z numerami torów liczymy wyłącznie
   wskazane tory, po odjęciu rezerwacji. Przy zmianie rezerwacji pokazujemy
   różnicę między minimalną liczbą torów bez rezerwacji a numerami torów
   bez rezerwacji przez całą wizytę. Wniosek dotyczy grafiku, nie faktycznej
   liczby osób na każdym torze.

## Budżety i testy

Punkt odniesienia to `250a5de`. W 30 lokalnych powtórzeniach na 1285
wierszach z okresu 18–31 marca 2024 r. mediana generowania średnich przed
zmianą to 3,561 ms bez odczytu i zapisu SQL. Dla obliczeń osobno według
obiektów i dni cel wynosi do 8 ms w tych samych warunkach. Maksymalnie
448 kwadransów tygodnia. Sprawdzamy zachowanie poprzedniej wersji tabeli
przy nieudanym zapisie i zgodność z obliczeniami w Django.

Początkowy JS w produkcyjnym Vite ma 113,72 kB po gzip, całość z wykresami
312,90 kB. Budżet po zmianach wynosi odpowiednio 125 i 325 kB. Przed
otwarciem porównania pozostaje dotychczasowy zestaw żądań. Wybranie
innej godziny lub długości w ramach tego samego dnia korzysta z pobranych
danych. Nie dodajemy odpytywania per obiekt.

Nowe zachowanie najpierw odtwarzamy testem, potem wprowadzamy poprawkę.
Wymagane jest minimum 80% nowych wykonywalnych linii w każdym środowisku.
Sprawdzamy działanie klawiaturą, jasny i ciemny motyw, telefon, komputer,
niedostępność danych i zmianę dnia. Wyniki i ograniczenia wymagają zapisu.

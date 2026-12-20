# Aktualność średnich tygodniowych

Dotychczas zadanie o 00:05 mogło wypaść przy restarcie kolektora albo
awarii bazy. Transakcja słusznie pozostawiała stare dane po błędzie, ale
wykres opisywał je jako „Ostatnie 14 pełnych dni”. Przeglądarka mogła
następnie przez dobę używać nieaktualnej odpowiedzi.

## Zachowanie

1. Od 00:05 czasu w Warszawie proces ma spróbować przeliczyć średnie przy
   pierwszej kontroli, także po późniejszym uruchomieniu. Po powodzeniu
   kolejna próba przypada następnego dnia. Po niepowodzeniu ponawiamy
   zadanie po 15 minutach, najpóźniej w nowym dniu o 00:05. Pomyślne
   wyczyszczenie historii jest sukcesem. Nigdy nie usuwamy surowych danych.
2. Do istniejącej kolumny `poolstats_history.update_datetime` trafia wspólny
   czas rozpoczęcia obliczeń w Warszawie, niezależny od strefy PostgreSQL.
   Granice zapytania mają wynikać z tego samego zegara również przez północ.
3. Django dołącza do odpowiedzi `/update_chart/statsN` pole `period`.
   Okno obejmuje dni od 14 do 1 dnia przed datą przeliczenia włącznie.
   Gdy tabela jest pusta albo jej znaczniki są niespójne, okres pozostaje
   nieznany. Nie wnioskujemy o aktualności z czasu żądania HTTP.
4. Interfejs pokazuje rzeczywisty okres także w tabeli. Nowszy odczyt
   średnich nie może zmieniać dnia tygodnia ani wybranej jednostki.
   Starszy wynik pozostaje widoczny z ostrzeżeniem i możliwością ponowienia.
   Brak połączenia nie może wyglądać jak dzień bez pomiarów.
5. Stan bez sieci w nawigacji archiwum, szczegółach i na wykresach musi być
   odróżnialny od pustej odpowiedzi. Po odzyskaniu połączenia wystarcza
   automatyczne wznowienie zapytania, bez przeładowywania aplikacji.

## Budżety i kontrola

Punkt odniesienia to `4300afc`. Dla 448 wierszy i 100 wywołań w jednym
procesie z zastępczym kursorem mediana obsługi widoku w Django z serializacją
wynosi 0,189 ms po trafieniu do pamięci podręcznej i 0,278 ms po jej
wyczyszczeniu. Odpowiedź dla 64 kwadransów ma 1697 bajtów. Cel to poniżej
0,5 ms przy trafieniu i poniżej 1 ms przy braku wpisu oraz przyrost poniżej
150 bajtów. Bez dodatkowego SQL przy odczycie okresu. Aktualne wyniki nie
wymagają cyklicznych zapytań z przeglądarki. Przy zaległościach najwyżej
jedno automatyczne sprawdzenie co pięć minut w widocznej karcie poza
zwykłym wznowieniem po awarii. Początkowy JS po gzip 118,89 kB, budżet
125 kB. Całość z wykresami 318,06 kB, budżet 325 kB.

Przed wdrożeniem zmian w kodzie dodać testy i potwierdzić dotychczasowe
błędy. Wymagane co najmniej 80% wykonanych nowych linii osobno w każdym
środowisku. Zweryfikować transakcję w izolowanym PostgreSQL, przepływ
kolektor → Django, błędy i powrót sieci, zmianę dnia, klawiaturę, telefon
i komputer w obu motywach. Wyniki, ograniczenia i wycofanie opisać osobno.

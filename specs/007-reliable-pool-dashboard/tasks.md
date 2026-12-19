# Plan prac i kontroli

- [x] Zapisać wyniki początkowe i odtworzyć problemy w testach przed poprawkami.
- [x] Oddzielić pobieranie danych od harmonogramu kolektora i sprawdzić obsługę błędów źródła.
- [x] Odseparować API pomiarów od średnich. Zweryfikować granice dat, sesje i puste odpowiedzi.
- [x] Ujednolicić daty, świeżość i ponawianie żądań w obu widokach.
- [x] Ułatwić przeglądanie archiwum i dostęp do dokładnych wartości wykresów.
- [x] Uzupełnić szczegóły obiektu o planowanie terminu z uwzględnieniem rezerwacji.
- [x] Sprawdzić granice poprzednich 14 pełnych dni w Warszawie przy obu zmianach czasu.
- [x] Zmierzyć produkcyjny pakiet, zapytania, czasy i pokrycie nowych linii w każdym środowisku.
- [x] Sprawdzić klawiaturę, telefon i komputer w obu motywach. Zapisać [wyniki i ograniczenia](verification.md).
- [x] Uaktualnić [dokumentację interfejsów i wycofania zmian](contracts.md) oraz [uruchamiania](../../README.md).

Zachowujemy React, Django, PostgreSQL, kolektor i obecne tabele. Bez zmian
w przechowywaniu znaczników czasu, bez migracji i bez modyfikacji danych
produkcyjnych. Wdrożenie i scalanie gałęzi pozostają osobnymi operacjami.

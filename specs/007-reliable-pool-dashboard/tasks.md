# Plan prac i kontroli

- [ ] Zapisać wyniki początkowe, dla każdej zmiany najpierw uruchomić test odtwarzający problem.
- [x] Oddzielić pobieranie danych od harmonogramu kolektora i sprawdzić obsługę błędów źródła.
- [x] Odseparować API pomiarów od średnich. Zweryfikować granice dat, sesje i puste odpowiedzi.
- [x] Ujednolicić daty, świeżość i ponawianie żądań w obu widokach.
- [x] Ułatwić przeglądanie archiwum i dostęp do dokładnych wartości wykresów.
- [ ] Uzupełnić szczegóły obiektu o planowanie terminu z uwzględnieniem rezerwacji.
- [ ] Zmierzyć produkcyjny pakiet, zapytania, czasy i pokrycie nowych linii w każdym środowisku.
- [ ] Sprawdzić klawiaturę, telefon i komputer w obu motywach. Zapisać wyniki i ograniczenia.
- [ ] Uaktualnić dokumentację interfejsów, uruchamiania i wycofania zmian.

Zachowujemy React, Django, PostgreSQL, kolektor i obecne tabele. Bez zmian
w przechowywaniu znaczników czasu, bez migracji i bez modyfikacji danych
produkcyjnych. Wdrożenie i scalanie gałęzi pozostają osobnymi operacjami.

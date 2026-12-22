# PoolTrackerWeb

PoolTrackerWeb is the Polish dashboard for Białystok's three swimming pools
and ice rink. It is part of [PoolTracker](https://github.com/avrland/PoolTracker).

- The dashboard shows the last measurement, its age and the change over 30 minutes.
  After 20 minutes or a failed refresh it labels the reading as stale. Gaps stay
  visible in charts, accessible tables and downloadable CSV files.
- Browse dates with measurements or compare weekdays using the previous 14
  complete days. The dashboard charts, tables and CSV files support both
  people and percentage of capacity. Facility charts can also compare the
  chosen date with the same weekday in the preceding eight weeks.
- Plan a 45, 60 or 90 minute visit within the next seven calendar days, including
  today. Suggestions use BOSiR reservations and at least two days of observations
  for each quarter-hour. Check the linked schedule before leaving.
- Compare all three pools at the same time. In the details, see which lanes
  remain unreserved throughout the visit, copy a link or download an iCalendar
  event. Saving an event does not book a lane.

Times are local to `Europe/Warsaw`. The existing PostgreSQL column
`"poolStats"."date"` stores this local wall time without a time zone.
See the [dashboard specification](specs/007-reliable-pool-dashboard/spec.md),
[API contracts](specs/007-reliable-pool-dashboard/contracts.md) and
[verification results](specs/007-reliable-pool-dashboard/verification.md).
The [comparison rules](specs/008-comparable-visits/spec.md) and
[checks](specs/008-comparable-visits/verification.md) cover visit links,
lane changes, percentages and the new independent facility averages.

## Run with Docker Compose

Use Docker Engine and Compose v2. Run commands from the repository root.
For a new installation, copy the example and replace the placeholders.

```sh
cp -n .env.example .env
```

| Setting | Purpose |
| --- | --- |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Database credentials shared by the services |
| `DB_HOST`, `DB_PORT` | Use `db` and `5432` inside Compose |
| `SECRET_KEY` | A unique random Django secret, at least 50 characters |
| `DJANGO_DEBUG` | Keep `False` in production. Use `True` only in a private local development environment |
| `OPENWEATHER_API_KEY` | Optional weather card |
| `SCHEDULE`, `BACKUP_KEEP_DAYS`, `BACKUP_KEEP_WEEKS` | Backup schedule and retention |

Keep credentials in the ignored environment files. Values prefixed with
`VITE_` are visible to browsers. Production requires HTTPS at the reverse
proxy for secure session and CSRF cookies. The frontend serves the app and
proxies Django paths on the same origin.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail 50 web scrapper
```

For local use open [localhost on port 8008](http://localhost:8008).
The Compose stack has six services.

| Service | Role |
| --- | --- |
| `frontend` | React 19, Vite, Tailwind, TanStack Query and ApexCharts served by Nginx on host port 8008 |
| `web` | Django and Gunicorn on internal port 8000, with migrations and static collection on startup |
| `db` | PostgreSQL 16 with a persistent volume |
| `scrapper` | Collects readings every 15 minutes and refreshes weekday averages at 00:05 Warsaw time |
| `forecast` | Trains daily and stores pool predictions and evaluation history in `forecast_state` |
| `backup` | Writes compressed database backups to `./backups/` |

On an empty database volume PostgreSQL runs
[`poolStats.sql`](tablechart/initdb/poolStats.sql) and imports the bundled
`poolStats.csv`. Django migrations handle Django's own tables separately.
The seed covers historical dates. Today's data needs a successful collection
after 06:00. To inspect recent measurements, run

```sh
echo 'SELECT * FROM "poolStats" ORDER BY date DESC LIMIT 5;' |
  docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Use `docker compose down` to stop the stack while preserving named volumes.

## Develop outside Docker

Use the versions from the Dockerfiles as a reference. The web image uses
Python 3.14.2, the collector uses Python 3.11 and the frontend builds with
Node.js 26. Use a separate development PostgreSQL database with the two
measurement tables from [the initialization SQL](tablechart/initdb/poolStats.sql).
The SQL file's server-side CSV path is a Compose mount. On a standalone
server, supply a readable CSV path for the initial import.

```sh
cd tablechart
python -m venv "$HOME/.venvs/pooltracker-web"
. "$HOME/.venvs/pooltracker-web/bin/activate"
python -m pip install -r requirements.txt
cp -n .env.example .env
```

Set the development database connection, a fresh secret and
`DJANGO_DEBUG=True` in `tablechart/.env`. For a local PostgreSQL instance
use its actual host, usually `localhost`. Then run

```sh
python manage.py migrate
python manage.py runserver
```

In another terminal, from the repository root, start the frontend.

```sh
cd frontend
npm ci
npm run dev
```

Open the address printed by Vite. By default it proxies API requests to
`http://localhost:8000`. Leave `VITE_API_BASE_URL` empty to use this proxy.
For direct local Django access, use the same hostname in both URLs and the
development origins configured for port 5173. See the
[collector guide](scrapper/README.md) for its runtime and test configuration.

## Verify changes

Run these commands from the repository root using the corresponding Python
environments with each service's requirements installed.

```sh
(cd frontend && npm run test:run && npm run build)
(cd tablechart && python manage.py check && python manage.py test)
python -m unittest discover -s scrapper/tests -v
```

Set `SCRAPPER_TEST_DATABASE_URL` to an isolated test PostgreSQL database
to run the four transaction tests. Without it the test runner skips them.

## Backups and recovery

Compose currently defaults to `@weekly`, 30 days and four weekly backups.
The [project recovery policy](.specify/memory/constitution.md) calls for
daily backups. Configure `SCHEDULE=@daily` for that cadence and check the
service logs and the actual backup timestamps. Scheduling alone does not
verify recovery.

```sh
docker compose exec backup /bin/sh -c "/backup.sh"
docker compose logs --tail 50 backup
```

For a recovery check, use a fresh, separate PostgreSQL database. Set
`BACKUP_FILE` to a specific `.sql.gz` file under `./backups/` and
`RESTORE_DATABASE_URL` to the empty test database. With the PostgreSQL
client installed, run in a shell that supports `pipefail`.

```sh
set -o pipefail
gzip -t "${BACKUP_FILE:?choose a backup}" &&
  gzip -dc "$BACKUP_FILE" | psql -X -v ON_ERROR_STOP=1 "${RESTORE_DATABASE_URL:?choose an empty test database}"
psql -X "$RESTORE_DATABASE_URL" -c 'SELECT count(*), min(date), max(date) FROM "poolStats"'
psql -X "$RESTORE_DATABASE_URL" -c 'SELECT count(*) FROM poolstats_history'
```

Compare the dates and counts with the backup, point an isolated app at the
restored database and verify a known date in the archive. Record the result
and elapsed time. The dashboard changes include no schema migration.
A restore drill remains unverified for this branch.

## Credits

- Original template by [BootstrapMade](https://bootstrapmade.com/nice-admin-bootstrap-admin-html-template/)
- Favicon from [Flaticon](https://www.flaticon.com/free-icon/swimmer_3091014?term=swimming+pool&page=1&position=56&origin=tag&related_id=3091014)

## Panel statystyk i Wrapped

Przed wdrożeniem utwórz w Cloudflare Turnstile widget Managed dla
`basen.bialystok.pl`. W głównym pliku `.env` ustaw `TURNSTILE_API_KEY` (publiczny Site Key widgetu)
i `TURNSTILE_SECRET_KEY`. Dla innej domeny ustaw również `TURNSTILE_HOSTNAME`
(bez protokołu i portu). Sekret powinien pozostać na serwerze. Kontener web
potrzebuje dostępu HTTPS do `challenges.cloudflare.com`.

Bez pełnej konfiguracji logowanie zwraca 503. Tylko lokalnie przy
`DJANGO_DEBUG=True` i obu pustych kluczach można logować się bez widgetu.
Po wdrożeniu sprawdź logowanie w oknie prywatnym. Błąd weryfikacji lub
niedostępność Cloudflare powoduje 403 przed sprawdzeniem hasła.

Aby wdrożyć zmiany, uruchom w katalogu projektu:

```sh
docker compose up -d --build web frontend
docker compose logs --tail=30 web
docker compose exec web python manage.py createsuperuser
```

Kontener web uruchamia migracje przy starcie. Pomiń ostatnią komendę, jeśli masz
już konto superużytkownika. Hasło wpisz w terminalu. Panel działa pod
`https://basen.bialystok.pl/admin/`. Używaj HTTPS. Proxy przed Nginx musi
ustawiać X-Forwarded-Proto na https dla ruchu HTTPS. Ogranicz dostęp do portu 8008 do zaufanego proxy.
Nginx dla `/admin/` dopuszcza średnio 3 żądania/s na adres bezpośredniego
klienta (za proxy może być wspólny) i 12/s łącznie. Dla POST logowania
obowiązuje dodatkowo wspólny limit 6/min. Po wyczerpaniu zapasu krótkiej
serii (odpowiednio 10, 24 i 5) serwer zwraca 429. Sesja Django wygasa po 30 minutach lub po
zamknięciu przeglądarki. Panel nie jest publicznym formularzem rejestracji.

Zbieranie danych zaczyna się po wdrożeniu. Test ręczny: otwórz stronę główną
w nowej karcie, kliknij baner, otwórz relację i przejdź przez sześć plansz.
Odśwież panel z filtrem „Dzisiaj”. Powinna przybyć jedna odsłona z banera
i jedno ukończenie. Dla posta użyj adresu
`https://basen.bialystok.pl/wrapped/2026/?utm_source=facebook`.
Źródło to oznaczenie linku lub rozpoznany referrer, nie potwierdzenie kliknięcia.
Ponowne załadowanie strony liczy się jako nowa odsłona.

Tabela chart_app_pageview przechowuje identyfikator odsłony i losowy identyfikator
sesji z sessionStorage, czas wejścia, kategorię strony, źródło, typ urządzenia,
obejrzane plansze i aktywny czas relacji. Nie przechowuje IP ani pełnego URL.
Logi infrastruktury są osobne. Dane pozostają w bazie do usunięcia. Zamknięcie
karty zwykle kończy sesję, a blokada pamięci powoduje liczenie sesji na dokument.
Wyniki są orientacyjne. Skrypt pomija DNT i GPC, a serwer filtruje znane boty.
Czas zapisuje się przy zmianie planszy, widoczności i zamknięciu relacji.
CSV zawiera dzienne agregaty z wybranego okresu, według czasu w Warszawie.

Po wdrożeniu pilotażu dzienne oceny ML i statystyki są w zakładce
[Trafność prognoz](https://basen.bialystok.pl/admin/prognozy/).
[Instrukcja dla administratora](experiments/forecast/README.md#dzienna-trafność-w-panelu).

## Pool forecast pilot

The separate `forecast` service trains daily and compares predictions with later measurements.
See [pilot setup, local preview and evaluation](experiments/forecast/README.md#pilotaż-w-tle).

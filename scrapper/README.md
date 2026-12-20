# PoolTracker Scrapper

Pool occupancy data scrapper for PoolTrackerWeb. The scrapper runs as the
`pooltracker-scrapper` service in the root `docker-compose.yml` and writes to
the shared PostgreSQL database service named `db`.

## Database configuration

The scrapper uses the same root `.env` variables as the Django app:

```dotenv
DB_NAME=pooltracker
DB_USER=pooltracker_user
DB_PASSWORD=change-me
DB_HOST=db
DB_PORT=5432
```

There is no separate `db_config.json`. The database schema is initialized by
`tablechart/initdb/poolStats.sql` when the root PostgreSQL container starts for
the first time.

## Run

From the repository root:

```bash
docker compose up -d --build scrapper
```

To run the whole app stack:

```bash
docker compose up -d --build
```

Check scrapper logs:

```bash
docker compose logs -f scrapper
```

The scheduler fetches data every 15 minutes and updates generated history data
at 00:05 Europe/Warsaw. Requests have a 3 s connection timeout and a 10 s
read timeout. A transport error, an invalid response, a duplicate entry or
a missing facility skips that reading. The next scheduled job still runs.
The source must provide all four current counts. The collector does not
substitute a capacity or a zero for missing data.

## Weekday averages

History covers the previous 14 complete Warsaw calendar days, regardless of the
database time zone. It uses 15-minute slots from 06:00 inclusive to 22:00
exclusive. For example, 08:00:01 and 08:14:59 both fall in the 08:00 slot.

1. Discard missing and negative readings separately for each facility.
2. Include a date for that facility if at least one count in the interval is
   positive. This approximates activity when opening records are unavailable.
   Keep measured zeros on included dates. A day with only zeros in one pool
   has no effect on the other pools or the ice rink.
3. Average readings in each quarter on each date, then average those daily
   values by weekday and quarter with equal date weights. Round only the final
   result to whole people, with exact halves rounded to even.
4. Store unavailable means as SQL `NULL`. Omit slots with no means at all.

Each refresh replaces the entire derived history in one transaction, adding
new slots and removing expired ones. A successful read with no usable readings
clears history. Database failures preserve the previous snapshot. The raw
measurements and timestamps are untouched.

## Tests

After installing `scrapper/requirements.txt`, run from the repository root:

```bash
python -m unittest discover -s scrapper/tests -v
```

PostgreSQL transaction tests are enabled when `SCRAPPER_TEST_DATABASE_URL`
contains a test database connection URL. They use session-local temporary
tables and check replacement, clearing, SQL `NULL` versus measured zero, and
rollback after a failed insert.
Without that variable, transaction tests are skipped.

## Data fetched from API

The source API returns entries like:

```json
[
  {
    "title": "Pływalnia Sportowa",
    "content": "Aktualnie na pływalni: 96 osób<br />Maksymalnie: 120 osób"
  },
  {
    "title": "Pływalnia Rodzinna",
    "content": "Aktualnie na pływalni: 95 osób<br />Maksymalnie: 150 osób"
  },
  {
    "title": "Pływalnia Kameralna",
    "content": "Aktualnie na pływalni: 25 osób<br />Maksymalnie: 30 osób"
  },
  {
    "title": "Lodowisko",
    "content": "Aktualnie na ślizgawce: 0 osób<br />Maksymalnie: 300 osób"
  }
]
```

The scrapper stores those categories as `sport`, `family`, `small`, and `ice`
columns in PostgreSQL table `"poolStats"`.

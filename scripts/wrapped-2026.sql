-- Run with psql -XAt -v ON_ERROR_STOP=1 against the PoolTracker database.
WITH readings AS (
    SELECT date, sport, family, small, sport + family + small AS total
    FROM "poolStats"
    WHERE date >= '2026-01-01' AND date < '2027-01-01'
      AND date <= now() AT TIME ZONE 'Europe/Warsaw'
      AND sport IS NOT NULL AND family IS NOT NULL AND small IS NOT NULL
), hourly AS (
    SELECT extract(hour FROM date)::int AS hour, avg(total) AS mean
    FROM readings
    WHERE total > 0 AND extract(hour FROM date) BETWEEN 6 AND 21
    GROUP BY 1
)
SELECT json_build_object(
    'first', min(date), 'last', max(date), 'days', count(DISTINCT date::date),
    'count', count(*), 'minutes', count(DISTINCT date_trunc('minute', date)),
    'peak', (SELECT row_to_json(r) FROM readings r ORDER BY total DESC, date LIMIT 1),
    'records', (SELECT json_object_agg(pool, json_build_array(value, day))
        FROM (SELECT DISTINCT ON (pool) pool, value, date::date AS day
              FROM readings CROSS JOIN LATERAL
                (VALUES ('sport', sport), ('family', family), ('small', small)) AS pools(pool, value)
              ORDER BY pool, value DESC, date) ranked),
    'hour', (SELECT hour FROM hourly ORDER BY mean DESC, hour LIMIT 1),
    'means', (SELECT json_agg(round(mean) ORDER BY hour) FROM hourly)
) FROM readings;

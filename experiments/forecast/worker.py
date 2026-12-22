"""One writer per state directory. No training on the HTTP request path."""
import argparse
import json
import logging
import os
import sqlite3
import time
from contextlib import closing
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd
import requests
from sklearn.ensemble import HistGradientBoostingRegressor

from evaluate import POOLS, features, read

WARSAW = ZoneInfo('Europe/Warsaw')
LIMIT = dict(zip(POOLS, [360, 450, 90]))
HALF = pd.Timedelta(minutes=30)
DAY = pd.Timedelta(days=1)


def clock():
    return pd.Timestamp(datetime.now(WARSAW).replace(tzinfo=None))


def stamp(t):
    # Preserve the fold of the local clock during the repeated October hour.
    return t.to_pydatetime().replace(tzinfo=WARSAW).isoformat(timespec='seconds')


def public_rows():
    response = requests.get('https://basen.bialystok.pl/api/current/', timeout=15)
    response.raise_for_status()
    data = response.json()
    return list(zip(data['date'], *(data[p] for p in POOLS), strict=True))


def database_rows(since, now):
    import psycopg2
    with closing(psycopg2.connect(host=os.getenv('DB_HOST', 'db'), port=os.getenv('DB_PORT', '5432'),
                 dbname=os.environ['DB_NAME'], user=os.environ['DB_USER'],
                 password=os.environ['DB_PASSWORD'], connect_timeout=10,
                 options='-c default_transaction_read_only=on -c statement_timeout=30000')) as db:
        with db.cursor() as cur:
            cur.execute('SELECT date, sport, family, small FROM "poolStats" '
                        'WHERE date >= %s AND date <= %s ORDER BY date', (since, now))
            return cur.fetchall()


def init(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS readings(time TEXT PRIMARY KEY, sport REAL, family REAL, small REAL);
        CREATE TABLE IF NOT EXISTS predictions(
          pool TEXT, target TEXT, horizon TEXT, issued TEXT, observed REAL,
          ml REAL, baseline REAL, actual REAL, PRIMARY KEY(pool,target,horizon));
    """)


def ingest(db, rows, now):
    values = []
    for date, *counts in rows:
        t = pd.Timestamp(date)
        if t <= now:
            clean = [v if v is not None and 0 <= v <= LIMIT[p] else None
                     for p, v in zip(POOLS, counts, strict=True)]
            values.append((str(t.floor('15min')), *clean))
    db.executemany('INSERT OR REPLACE INTO readings VALUES(?,?,?,?)', values)
    for pool in POOLS:
        db.execute(f"""UPDATE predictions SET actual =
                        (SELECT {pool} FROM readings WHERE time=target)
                       WHERE pool=? AND actual IS NULL AND target <= ?""", (pool, str(now)))


def train(data, day):
    models = {}
    for pool in POOLS:
        y, plan, live = features(data.loc[data.index < day, pool])
        for kind in (['30m', 'tomorrow'] if pool == 'family' else ['30m']):
            inputs = live if kind == '30m' else plan
            target = y - live.now if kind == '30m' else y
            mask = target.notna()
            if mask.sum() < 500:
                raise ValueError('Insufficient training history')
            model = HistGradientBoostingRegressor(max_iter=100, max_leaf_nodes=15,
                min_samples_leaf=40, early_stopping=False, random_state=42)
            models[pool, kind] = model.fit(inputs.loc[mask], target.loc[mask])
    return models


def record(db, pool, target, kind, now, current, ml, base):
    if target <= now:
        return
    db.execute('INSERT OR IGNORE INTO predictions VALUES(?,?,?,?,?,?,?,NULL)',
               (pool, str(target), kind, str(now), current, max(0., float(ml)), max(0., float(base))))


def predict(db, data, models, now):
    day = now.normalize()
    latest = data.index[-1]
    target = latest + HALF
    tomorrow = day + DAY
    # Only calendar offsets from the preceding eight weeks are needed at inference.
    index = pd.date_range(day - 56 * DAY, tomorrow + pd.Timedelta(hours=21), freq='15min')
    for pool in POOLS:
        raw = data[pool].reindex(index)
        _, plan, live = features(raw)
        if pool == 'family':
            future = plan.loc[tomorrow:tomorrow + DAY]
            future = future[future.mean8.notna()]
            if len(future):
                estimates = models[pool, 'tomorrow'].predict(future)
                for t, estimate in zip(future.index, estimates):
                    record(db, pool, t, 'tomorrow', now, None, estimate, future.at[t, 'mean8'])
        if now - latest >= pd.Timedelta(minutes=15) or target not in live.index:
            continue
        row = live.loc[[target]]
        point = row.iloc[0]
        if pd.isna(point.now) or pd.isna(point.mean8) or pd.isna(point.prior_avg):
            continue
        if raw.loc[day:latest].max() <= 0:
            continue
        change = models[pool, '30m'].predict(row)[0]
        record(db, pool, target, '30m', now, point.now, point.now + change,
               point.now + point.mean8 - point.prior_avg)


def summary(db, now, trained):
    def scores(pool, kind):
        n, ml, base = db.execute("""SELECT count(*), avg(abs(ml-actual)), avg(abs(baseline-actual))
            FROM predictions WHERE pool=? AND horizon=? AND actual IS NOT NULL AND target>=?""",
            (pool, kind, str(now - 30 * DAY))).fetchone()
        return dict(n=n, ml=ml, base=base)

    cards = {}
    for pool in POOLS:
        row = db.execute("""SELECT target, observed, ml, baseline FROM predictions
            WHERE pool=? AND horizon='30m' AND target>? ORDER BY target DESC LIMIT 1""",
            (pool, str(now))).fetchone()
        current = None
        if row:
            t = pd.Timestamp(row[0])
            if now - (t - HALF) <= pd.Timedelta(minutes=20):
                current = dict(at=stamp(t - HALF), target=stamp(t), count=row[1], ml=row[2], base=row[3])
        cards[pool] = dict(current=current, scores=scores(pool, '30m'))
    tomorrow = now.normalize() + DAY
    plan = [dict(target=stamp(pd.Timestamp(t)), ml=ml, base=base) for t, ml, base in
            db.execute("""SELECT target,ml,baseline FROM predictions WHERE horizon='tomorrow'
                       AND target>=? AND target<? ORDER BY target""", (str(tomorrow), str(tomorrow + DAY)))]
    recent = [dict(pool=p, target=stamp(pd.Timestamp(t)), ml=m, base=b, actual=a)
              for p, t, m, b, a in db.execute("""SELECT pool,target,ml,baseline,actual FROM predictions
              WHERE horizon='30m' AND actual IS NOT NULL ORDER BY target DESC,pool LIMIT 12""")]
    return dict(updated=stamp(now), trained=stamp(trained), pools=cards, recent=recent,
                tomorrow=plan, planScores=scores('family', 'tomorrow'))


def daily_report(db, now):
    """Rebuild from the ledger so delayed readings also update earlier days."""
    rows = db.execute("""
        SELECT substr(target,1,10), pool, horizon, count(*), count(actual),
               avg(abs(ml-actual)), avg(abs(baseline-actual)),
               avg(abs(ml-actual) <= 5), avg(abs(baseline-actual) <= 5)
        FROM predictions WHERE target <= ?
        GROUP BY substr(target,1,10), pool, horizon
        ORDER BY 1 DESC, horizon, pool
    """, (str(now),))
    fields = ('day', 'pool', 'horizon', 'due', 'scored', 'ml', 'base', 'hits', 'base_hits')
    return dict(updated=stamp(now), rows=[dict(zip(fields, row, strict=True)) for row in rows])


def publish(path, report):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(report, allow_nan=False))
    tmp.replace(path)


def run(state, public, once):
    state.mkdir(parents=True, exist_ok=True)
    # A previous container's JSON must not pass the new worker's startup check.
    (state / 'started').touch()
    seed = read(Path(__file__).with_name('seed.csv.gz'))
    db = sqlite3.connect(state / 'pilot.sqlite')
    init(db)
    trained = None
    while True:
        try:
            now = clock()
            last = db.execute('SELECT max(time) FROM readings').fetchone()[0]
            since = pd.Timestamp(last).normalize() - DAY if last else seed.index.max().normalize()
            rows = public_rows() if public else database_rows(since, now)
            with db:
                ingest(db, rows, now)
            fresh = pd.read_sql('SELECT * FROM readings ORDER BY time', db,
                                parse_dates=['time'], index_col='time')
            data = pd.concat([seed.loc[:now], fresh]) if len(fresh) else seed.loc[:now]
            data = data[~data.index.duplicated(keep='last')].sort_index().asfreq('15min')
            if trained is None or trained.date() != now.date():
                models = train(data, now.normalize())
                trained = clock()
                logging.info('Daily fit complete through %s', now.normalize() - DAY)
            now = clock()
            with db:
                predict(db, data, models, now)
            report = summary(db, now, trained)
            report['latestReading'] = stamp(data.index[-1])
            publish(state / 'daily.json', daily_report(db, now))
            publish(state / 'forecast.json', report)
            logging.info('Updated forecast, latest reading %s', data.index[-1])
            if once:
                return
            # Poll after each quarter, retry missed readings every minute.
            next_slot = now.floor('15min') + pd.Timedelta(minutes=15, seconds=20)
            delay = (next_slot - now).total_seconds()
            if data.index[-1] < now.floor('15min') and 6 <= now.hour < 22:
                delay = min(delay, 60)
            time.sleep(max(1, delay))
        except Exception:
            if once:
                raise
            logging.exception('Forecast update failed')
            time.sleep(60)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--state', type=Path, default=Path('/state'))
    parser.add_argument('--public', action='store_true', help='Local preview with public current-day data')
    parser.add_argument('--once', action='store_true')
    logging.basicConfig(level=logging.INFO)
    run(**vars(parser.parse_args()))

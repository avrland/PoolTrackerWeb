"""Chronological pool occupancy backtest. Run from repository root."""
import argparse
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

POOLS = ['sport', 'family', 'small']
DAY = 96
END = '2026-12-19 23:45'


def read(path):
    if path.suffix == '.gz':
        return pd.read_csv(path, index_col='date', parse_dates=['date'])[POOLS]
    with path.open() as f:
        sep = ';' if ';' in f.readline() else ','
    df = pd.read_csv(path, sep=sep, usecols=['date', *POOLS])
    df.date = pd.to_datetime(df.date, format='mixed').dt.floor('15min')
    return df.set_index('date')[POOLS]


def load(archive, extra):
    files = sorted(p for p in archive.glob('*/*.csv') if p.parent.name != '25_09_2026')
    if not files:
        raise ValueError('No snapshots')
    old = pd.concat([read(p) for p in files])
    print('Archive rows, unique slots:', len(old), old.index.nunique())
    raw = pd.concat([old, read(Path('poolStats.csv')), read(extra)]).loc[lambda d: d.index <= END]
    unique = raw.groupby(level=0).median()
    print('Unique slots, negatives, >3x capacity:', len(unique),
          (unique < 0).sum().tolist(), (unique > [360, 450, 90]).sum().tolist())
    return unique.mask((unique < 0) | (unique > [360, 450, 90])).asfreq('15min')


def features(raw, *, report=False):
    t = raw.index
    daytime = raw.where(t.hour >= 6)
    active = daytime.groupby(t.normalize()).transform('max') > 0
    y = daytime.where(active)
    # Exact calendar offsets, even across gaps. Only completed past days enter lags.
    weeks = pd.concat([y.shift(7 * DAY * i) for i in range(1, 9)], axis=1)
    avg = weeks.mean(axis=1).where(weeks.count(axis=1) >= 2).round()
    x = pd.DataFrame(dict(slot=t.hour * 4 + t.minute // 15, dow=t.dayofweek,
                          weekend=t.dayofweek >= 5, month=t.month, year=t.year,
                          mean8=avg, median8=weeks.median(axis=1),
                          mean3=weeks.iloc[:, :3].mean(axis=1),
                          last=weeks.iloc[:, 0], n=weeks.count(axis=1)), index=t)
    # Live measurements must be available at issue time, regardless of day status.
    live = x.assign(prior_avg=avg.shift(2), now=raw.shift(2), previous=raw.shift(3),
                    change=raw.shift(2) - raw.shift(4), earlier=raw.shift(6))
    hours = (t.hour >= 7) & (t.hour < 21)
    if report:
        print('Observed, inactive, active test slots:', *[
            (hours & (t >= '2026-04-01') & m).sum()
            for m in (raw.notna(), raw.notna() & ~active, y.notna())])
    return y[hours], x[hours], live[hours]


def backtest(raw):
    y, x, live = features(raw, report=True)
    results = []
    for start in pd.date_range('2026-04-01', END, freq='MS'):
        # Freeze parameters a week early so even the earliest forecast is causal.
        train = (y.index < start - pd.Timedelta(days=7)) & y.notna()
        test = (y.index >= start) & (y.index < start + pd.offsets.MonthBegin()) & y.notna()
        frame = pd.DataFrame(dict(actual=y, planner=x.mean8, last=x['last'],
                                  current=live.now, corrected=(live.now + x.mean8 - live.prior_avg).clip(lower=0))).loc[test]
        for name, inputs, mask in [
            ('recent', x, train & (y.index >= '2025-09-29')),
            ('history', x, train), ('live', live, train & live.now.notna()),
            ('delta', live, train & live.now.notna())
        ]:
            model = HistGradientBoostingRegressor(max_iter=100, max_leaf_nodes=15,
                min_samples_leaf=40, early_stopping=False, random_state=42)
            target = y - live.now if name == 'delta' else y
            model.fit(inputs.loc[mask], target.loc[mask])
            if test.any():
                prediction = model.predict(inputs.loc[test])
                if name == 'delta':
                    prediction += frame.current.to_numpy()
                frame[name] = prediction.clip(min=0)
        results.append(frame)
    return pd.concat(results)


def scores(df, names, tag):
    d = df[['actual', *names]].dropna()
    errors = d[names].sub(d.actual, axis=0).abs()
    print(tag, len(d), 'days', d.index.normalize().nunique())
    print(pd.DataFrame(dict(mae=errors.mean(), p90=errors.quantile(.9),
                            within5=100 * (errors <= 5).mean())).round(2))
    print(errors.groupby(d.index.month).mean().round(2))
    # Paired resampling of calendar weeks, retaining within-week dependence.
    for name in names[1:]:
        delta = errors[names[0]] - errors[name]
        groups = delta.groupby(d.index.to_period('W')).agg(['sum', 'size'])
        ids = np.random.default_rng(42).integers(len(groups), size=(5000, len(groups)))
        boot = groups['sum'].values[ids].sum(1) / groups['size'].values[ids].sum(1)
        print(name, 'gain CI', np.quantile(boot, [.025, .975]).round(2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('extra', type=Path)
    parser.add_argument('--archive', type=Path, default=Path('../PoolTracker/Data_snapshots'))
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    data = load(args.archive, args.extra)
    frames = {}
    for pool in POOLS:
        print(pool)
        df = frames[pool] = backtest(data[pool])
        scores(df, ['planner', 'recent', 'history'], 'plan')
        scores(df, ['current', 'live', 'delta'], '30 min')
        scores(df, ['corrected', 'planner', 'current', 'live', 'delta'], 'matched')
        scores(df, ['last', 'planner', 'history'], 'weekly')
        # Choose one full hour among 16, 17, 18, 19, 20. Require all 20 points.
        evening = df.between_time('16:00', '20:45')[['actual', 'planner', 'history']].dropna()
        complete = evening.groupby(evening.index.normalize()).filter(lambda g: len(g) == 20)
        hours = complete.groupby(complete.index.floor('h')).mean()
        days = hours.index.normalize()
        best = hours.actual.groupby(days).min().to_numpy()
        print('Evening days', len(best))
        for method in ['planner', 'history']:
            chosen = hours.loc[hours[method].groupby(days).idxmin(), 'actual'].to_numpy()
            print(method, 'excess', round((chosen - best).mean(), 2))
    pd.concat(frames, names=['pool', 'date']).to_csv(args.output)

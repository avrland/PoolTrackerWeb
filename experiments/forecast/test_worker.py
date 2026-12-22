import json
import os
import sqlite3
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import pandas as pd

from health import check
from worker import HALF, POOLS, daily_report, features, ingest, init, predict, read, record, stamp, summary


class Fixed:
    def predict(self, rows):
        return [5] * len(rows) if len(rows) > 1 else pd.Series([5]).to_numpy()


class Pilot(unittest.TestCase):
    def test_daily_results_use_target_day_and_matched_observations(self):
        first = self.now + HALF
        second = first + HALF
        tomorrow = first + pd.Timedelta(days=1)
        for target in (first, second):
            record(self.db, 'family', target, '30m', self.now, 6, 5, 6)
        record(self.db, 'family', tomorrow, 'tomorrow', self.now, None, 7, 9)
        ingest(self.db, [(first, 1, 0, 0)], first)
        today, = daily_report(self.db, first)['rows']
        self.assertEqual((today['due'], today['scored'], today['hits'], today['base_hits']), (1, 1, 1, 0))
        following, today = daily_report(self.db, tomorrow)['rows']
        self.assertEqual((following['day'], following['horizon']), ('2026-12-21', 'tomorrow'))
        self.assertIsNone(following['ml'])
        self.assertEqual((today['due'], today['scored'], today['ml']), (2, 1, 5))
        ingest(self.db, [(second, 1, 5, 0)], tomorrow)
        following, today = daily_report(self.db, tomorrow)['rows']
        self.assertEqual((today['scored'], today['ml'], today['base'], today['base_hits']), (2, 2.5, 3.5, .5))
        self.assertNotIn('rows', summary(self.db, tomorrow, tomorrow))

    def test_seed_in_image(self):
        data = read(Path(__file__).with_name('seed.csv.gz'))
        self.assertTrue(data.index.is_unique and data.index.is_monotonic_increasing)
        self.assertGreaterEqual(data.index[-1], pd.Timestamp('2026-12-19'))
        self.assertTrue((data.count() > 500).all())

    def test_health_requires_new_publication_and_recent_training(self):
        with TemporaryDirectory() as folder:
            state = Path(folder)
            snapshot = state / 'forecast.json'
            started = state / 'started'
            started.touch()
            now = self.now.tz_localize('Europe/Warsaw')
            snapshot.write_text(json.dumps(summary(self.db, self.now, self.now)))
            daily = state / 'daily.json'
            daily.write_text(json.dumps(daily_report(self.db, self.now - HALF)))
            with self.assertRaisesRegex(ValueError, 'Daily report overdue'):
                check(state, now)
            daily.write_text(json.dumps(daily_report(self.db, self.now)))
            check(state, now)
            with self.assertRaisesRegex(ValueError, 'publication overdue'):
                check(state, now + pd.Timedelta(minutes=21))
            snapshot.write_text(json.dumps(summary(self.db, self.now, self.now - pd.Timedelta(days=2))))
            with self.assertRaisesRegex(ValueError, 'training overdue'):
                check(state, now)
            os.utime(snapshot, (1, 1))
            with self.assertRaisesRegex(ValueError, 'Waiting'):
                check(state, now)

    def test_repeated_warsaw_hour(self):
        for fold, offset in [(0, '+02:00'), (1, '+01:00')]:
            t = pd.Timestamp('2026-10-25 02:15').replace(fold=fold)
            self.assertTrue(stamp(t).endswith(offset))

    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        init(self.db)
        self.now = pd.Timestamp('2026-12-20 10:30:00')
        self.data = pd.DataFrame(10., columns=POOLS, index=pd.date_range(
            self.now.normalize() - pd.Timedelta(days=60), self.now, freq='15min'))
        self.models = {(p, '30m'): Fixed() for p in POOLS}
        self.models['family', 'tomorrow'] = Fixed()

    def test_scoring_survives_restart_and_missing_reading(self):
        predict(self.db, self.data, self.models, self.now)
        init(self.db)
        t = self.now + HALF
        record(self.db, 'sport', t, '30m', self.now, 0, 100, 100)
        ingest(self.db, [(t, 12, -1, 2245)], t)
        out = summary(self.db, t, self.now)
        self.assertEqual(out['pools']['sport']['scores'], dict(n=1, ml=3., base=2.))
        self.assertEqual(len(out['recent']), 1)
        self.assertEqual(len(out['tomorrow']), 56)
        self.assertIsNone(out['pools']['family']['current'])
        ingest(self.db, [(t, 15, 11, 0)], t)
        self.assertEqual(summary(self.db, t, self.now)['pools']['sport']['scores']['ml'], 3.)

    def test_stale_and_inactive(self):
        self.data.loc[self.now.normalize():, 'small'] = 0
        predict(self.db, self.data, self.models, self.now)
        out = summary(self.db, self.now, self.now)
        self.assertIsNone(out['pools']['small']['current'])
        self.assertEqual(out['pools']['family']['current']['ml'], 15)
        later = self.now + pd.Timedelta(minutes=21)
        self.assertIsNone(summary(self.db, later, self.now)['pools']['family']['current'])
        self.db.execute('DELETE FROM predictions')
        predict(self.db, self.data, self.models, later)
        self.assertFalse(self.db.execute("SELECT 1 FROM predictions WHERE horizon='30m'").fetchall())

    def test_future_readings_never_change_live_features(self):
        target = self.now + HALF
        series = self.data.sport.reindex(pd.date_range(self.data.index.min(), target, freq='15min'))
        before = features(series)[2].loc[target]
        series.loc[target] = 100
        pd.testing.assert_series_equal(before, features(series)[2].loc[target])


if __name__ == '__main__':
    unittest.main()

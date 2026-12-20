import sqlite3
import unittest

import pandas as pd

from worker import HALF, POOLS, features, ingest, init, predict, record, summary


class Fixed:
    def predict(self, rows):
        return [5] * len(rows) if len(rows) > 1 else pd.Series([5]).to_numpy()


class Pilot(unittest.TestCase):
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

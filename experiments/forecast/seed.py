"""Rebuild the pilot seed from the same files as the backtest."""
from pathlib import Path
from evaluate import load

root = Path(__file__).parent
data = load(Path('../PoolTracker/Data_snapshots'), root / 'chart-days.csv')
data.dropna(how='all').to_csv(root / 'seed.csv.gz', float_format='%g',
                             compression={'method': 'gzip', 'mtime': 0})

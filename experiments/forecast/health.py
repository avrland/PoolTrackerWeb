"""Check the published snapshot without importing the training dependencies."""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path


def check(state, now):
    snapshot = state / 'forecast.json'
    if snapshot.stat().st_mtime_ns < (state / 'started').stat().st_mtime_ns:
        raise ValueError('Waiting for this worker to publish')
    report = json.loads(snapshot.read_text())
    if set(report['pools']) != {'sport', 'family', 'small'}:
        raise ValueError('Unexpected pool list')
    if not timedelta(0) <= now - datetime.fromisoformat(report['updated']) <= timedelta(minutes=20):
        raise ValueError('Forecast publication overdue')
    if now - datetime.fromisoformat(report['trained']) > timedelta(hours=26):
        raise ValueError('Daily training overdue')
    daily = json.loads((state / 'daily.json').read_text())
    if now - datetime.fromisoformat(daily['updated']) > timedelta(minutes=20):
        raise ValueError('Daily report overdue')


if __name__ == '__main__':
    check(Path('/state'), datetime.now(timezone.utc))

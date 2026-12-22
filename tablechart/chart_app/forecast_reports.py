"""Private daily comparisons from the forecast worker's atomic snapshot."""
import csv
import json
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from django.http import HttpResponse
from django.shortcuts import redirect, render
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

SNAPSHOT = Path('/forecast/daily.json')
WARSAW = ZoneInfo('Europe/Warsaw')
SERIES = {
    'family': ('family', '30m', 'Rodzinna · 30 min'),
    'small': ('small', '30m', 'Kameralna · 30 min'),
    'sport': ('sport', '30m', 'Sportowa · 30 min'),
    'tomorrow': ('family', 'tomorrow', 'Rodzinna · kolejny dzień'),
}


def comparison(row):
    result = dict(due=row['due'], scored=row['scored'], missing=row['due'] - row['scored'])
    if row['scored']:
        gain = round(row['base'] - row['ml'], 2)
        result.update(ml=row['ml'], base=row['base'], gain=gain,
                      hits=100 * row['hits'], base_hits=100 * row['base_hits'],
                      winner='ML' if gain > 0 else 'Statystyka' if gain < 0 else 'Remis')
    return result


def daily_rows(snapshot, today, period, series):
    selected = [s for key, s in SERIES.items() if series in ('all', key)]
    index = {(date.fromisoformat(r['day']), r['pool'], r['horizon']): r for r in snapshot['rows']}
    first = min((key[0] for key in index), default=today)
    if period != 'all':
        first = max(first, today - timedelta(days=int(period) - 1))
    day = today
    while day >= first:
        for pool, horizon, label in selected:
            row = index.get((day, pool, horizon), dict(due=0, scored=0))
            yield dict(day=day, label=label, partial=day == today, **comparison(row))
        day -= timedelta(days=1)


def export(rows):
    response = HttpResponse(content_type='text/csv; charset=utf-8')
    response['Content-Disposition'] = 'attachment; filename="trafnosc-prognoz.csv"'
    writer = csv.writer(response)
    writer.writerow(['Data', 'Prognoza', 'Dzień w toku', 'Terminy', 'Ocenione', 'Brak pomiaru',
                     'MAE ML', 'MAE statystyki', 'Zysk ML', 'ML ±5 (%)', 'Statystyka ±5 (%)'])
    for r in rows:
        writer.writerow([r['day'], r['label'], 'tak' if r['partial'] else 'nie',
                         r['due'], r['scored'], r['missing'],
                         *(round(r[k], 2) if k in r else '' for k in ('ml', 'base', 'gain', 'hits', 'base_hits'))])
    return response


@never_cache
@require_GET
def report(request):
    if not (request.user.is_active and request.user.is_superuser):
        return redirect('/admin/login/')
    period = request.GET.get('days', '7')
    series = request.GET.get('series', 'all')
    if period not in ('1', '7', '30', '90', 'all') or series not in ('all', *SERIES):
        return HttpResponse(status=400)
    now = timezone.now().astimezone(WARSAW)
    context = dict(period=period, series=series, choices={k: v[2] for k, v in SERIES.items()})
    try:
        snapshot = json.loads(SNAPSHOT.read_text())
        updated = datetime.fromisoformat(snapshot['updated']).astimezone(WARSAW)
        rows = list(daily_rows(snapshot, now.date(), period, series))
    except (OSError, ValueError, KeyError, TypeError):
        return render(request, 'analytics/forecast.html', {**context, 'unavailable': True}, status=503)
    if request.GET.get('format') == 'csv':
        return export(rows)
    context.update(rows=rows, updated=updated.strftime('%d.%m.%Y %H:%M'),
                   stale=now - updated > timedelta(minutes=20),
                   scored=sum(r['scored'] for r in rows), missing=sum(r['missing'] for r in rows))
    return render(request, 'analytics/forecast.html', context)

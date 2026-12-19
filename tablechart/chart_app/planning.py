"""Public BOSiR calendars and same-weekday comparisons in Warsaw local time."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from statistics import mean
from zoneinfo import ZoneInfo

import requests
from dateutil.easter import easter
from django.core.cache import cache
from django.db import connection
from django.http import JsonResponse
from django.views.decorators.http import require_GET

WARSAW = ZoneInfo("Europe/Warsaw")
CALENDARS = {"sport": 13, "family": 3, "small": 12, "ice": 15}


def sessions(calendar, day):
    start = datetime.combine(day, datetime.min.time(), WARSAW)
    end = start + timedelta(days=1)
    if not calendar["isActive"] or not calendar["tracksCount"]:
        raise ValueError("Inactive calendar")
    events = []
    for item in calendar["schedules"]:
        if not item["isActive"]:
            continue
        a = datetime.fromisoformat(item["startAt"]).astimezone(WARSAW)
        b = datetime.fromisoformat(item["endAt"]).astimezone(WARSAW)
        if b <= start or a >= end or b <= a:
            continue
        events.append({
            "from": max(0, int((a - start).total_seconds() // 60)),
            "to": min(1440, int((b - start).total_seconds() // 60)),
            "public": item["type"] == "wejścia biletowane" and not item.get("closed"),
            "tracks": str(item["tracksReserved"]).split(","),
            "closed": bool(item.get("closed")) or item["type"] == "przerwa techniczna",
        })
    holiday = day.strftime("%m-%d") in {
        "01-01", "01-06", "05-01", "05-03", "08-15", "11-01", "11-11", "12-24", "12-25", "12-26",
    } or (day - easter(day.year)).days in (0, 1, 49, 60)
    return {"day": day.isoformat(), "tracks": int(calendar["tracksCount"]),
            "events": events, "holiday": holiday}


def _calendar(pool, day):
    key = f"calendar:{pool}:{day}"
    result = cache.get(key)
    if result is None:
        try:
            response = requests.get(
                f"https://miejskoaktywni.pl/api/schedules_calendars/{CALENDARS[pool]}",
                timeout=(2, 5),
            )
            response.raise_for_status()
            result = sessions(response.json(), day)
        except (requests.RequestException, ValueError, TypeError, KeyError):
            return None
        cache.set(key, result, 600)
    return result


@require_GET
def timetable(request):
    day = datetime.now(WARSAW).date()
    key = f"timetable:{day}"
    cached = cache.get(key)
    if cached is not None:
        return JsonResponse(cached)
    # One request leaves the other web workers free to serve measurements.
    with ThreadPoolExecutor(max_workers=4) as executor:
        results = executor.map(lambda pool: _calendar(pool, day), CALENDARS)
        payload = dict(zip(CALENDARS, results))
    cache.set(key, payload, 600 if all(payload.values()) else 60)
    return JsonResponse(payload)


def averages(rows):
    # Give each date one vote per quarter-hour, ignoring days without activity
    # separately for each facility (e.g. summer closure of the rink).
    days = defaultdict(lambda: defaultdict(list))
    for stamp, *values in rows:
        slot = stamp.strftime("%H:") + f"{stamp.minute // 15 * 15:02}"
        for pool, value in zip(CALENDARS, values):
            if value is not None and value >= 0:
                days[pool, stamp.date()][slot].append(value)
    samples = {pool: defaultdict(list) for pool in CALENDARS}
    for (pool, _), slots in days.items():
        if any(max(values) > 0 for values in slots.values()):
            for slot, values in slots.items():
                samples[pool][slot].append(mean(values))
    return {pool: {slot: {"people": round(mean(values)), "days": len(values)}
                   for slot, values in slots.items()} for pool, slots in samples.items()}


@require_GET
def typical(request):
    try:
        day = datetime.strptime(request.GET.get("date", ""), "%Y-%m-%d").date()
        if day > datetime.now(WARSAW).date():
            raise ValueError
        since = day - timedelta(weeks=8)
    except (ValueError, OverflowError):
        return JsonResponse({}, status=400)
    key = f"typical:{day}"
    result = cache.get(key)
    if result is None:
        with connection.cursor() as cursor:
            cursor.execute("""
                SELECT date, sport, family, small, ice FROM "poolStats"
                WHERE date >= %s AND date < %s AND EXTRACT(ISODOW FROM date) = %s
                  AND EXTRACT(HOUR FROM date) BETWEEN 6 AND 23
            """, [since, day, day.isoweekday()])
            result = averages(cursor.fetchall())
        cache.set(key, result, 3600)
    return JsonResponse(result)

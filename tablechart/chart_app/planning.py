"""Public BOSiR calendars and same-weekday comparisons in Warsaw local time."""

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time, timedelta
from math import ceil, floor
from statistics import mean
from typing import Any
from zoneinfo import ZoneInfo

import requests
from dateutil.easter import easter
from django.core.cache import cache
from django.db import DatabaseError, connection
from django.http import HttpRequest, JsonResponse
from django.views.decorators.http import require_GET

WARSAW = ZoneInfo("Europe/Warsaw")
CALENDARS = {"sport": 13, "family": 3, "small": 12, "ice": 15}
PLANNING_DAYS = 7
FIXED_HOLIDAYS = {
    (1, 1), (1, 6), (5, 1), (5, 3), (8, 15), (11, 1), (11, 11), (12, 24), (12, 25), (12, 26),
}


def _parse_day(value: str, today: date) -> date:
    day = date.fromisoformat(value)
    if value != day.isoformat() or (day - today).days >= PLANNING_DAYS:
        raise ValueError("Invalid planning date")
    return day


def _local_time(value: str) -> datetime:
    stamp = datetime.fromisoformat(value)
    if stamp.tzinfo is None:
        raise ValueError("Missing time zone")
    return stamp.astimezone(WARSAW)


def _tracks(raw: object, count: int) -> list[str]:
    lanes = sorted({int(value.strip()) for value in str(raw).split(",")})
    if lanes[0] < 1 or lanes[-1] > count:
        raise ValueError("Invalid lane number")
    return [str(lane) for lane in lanes]


def _calendar_days(calendar: dict, first: date, length: int) -> dict[date, dict[str, Any]]:
    """Parse each source event once, clipping sessions at local midnight."""
    count = int(calendar["tracksCount"])
    if not calendar["isActive"] or count <= 0 or not isinstance(calendar["schedules"], list):
        raise ValueError("Invalid calendar")

    days = {}
    for offset in range(length):
        day = first + timedelta(days=offset)
        holiday = (day.month, day.day) in FIXED_HOLIDAYS or (day - easter(day.year)).days in (0, 1, 49, 60)
        days[day] = {"day": day.isoformat(), "tracks": count, "events": [], "holiday": holiday}

    start = datetime.combine(first, time.min, WARSAW)
    end = start + timedelta(days=length)
    for item in calendar["schedules"]:
        if not item["isActive"]:
            continue
        a = _local_time(item["startAt"])
        b = _local_time(item["endAt"])
        if b <= start or a >= end or b <= a:
            continue
        closed = bool(item.get("closed")) or item["type"] == "przerwa techniczna"
        public = item["type"] == "wejścia biletowane" and not closed
        tracks = _tracks(item["tracksReserved"], count)
        # Round reservations outwards and ticket windows inwards. A fractional
        # minute must never create extra public availability.
        left = (a - start).total_seconds() / 60
        right = (b - start).total_seconds() / 60
        begin = max(0, ceil(left) if public else floor(left))
        finish = min(length * 1440, floor(right) if public else ceil(right))
        while begin < finish:
            index, minute = divmod(begin, 1440)
            day = first + timedelta(days=index)
            until = min(finish - index * 1440, 1440)
            days[day]["events"].append({
                "from": minute, "to": until, "public": public, "tracks": tracks, "closed": closed,
            })
            begin = (index + 1) * 1440

    for value in days.values():
        value["events"].sort(key=lambda event: (event["from"], event["to"]))
    return days


def sessions(calendar: dict, day: date) -> dict[str, Any]:
    """Return one day's local sessions, rejecting ambiguous calendar data."""
    return _calendar_days(calendar, day, 1)[day]


def _download(pool: str, today: date) -> dict[date, dict]:
    try:
        response = requests.get(
            f"https://miejskoaktywni.pl/api/schedules_calendars/{CALENDARS[pool]}",
            timeout=(2, 5),
        )
        response.raise_for_status()
        return _calendar_days(response.json(), today, PLANNING_DAYS)
    except (requests.RequestException, ValueError, TypeError, KeyError, OverflowError):
        return {}


@require_GET
def timetable(request: HttpRequest) -> JsonResponse:
    """Return today or one of the next six days. An unavailable calendar is null."""
    today = datetime.now(WARSAW).date()
    try:
        day = _parse_day(request.GET.get("date", today.isoformat()), today)
        if day < today:
            raise ValueError
    except ValueError:
        return JsonResponse({"error": "Data poza zakresem grafiku."}, status=400)

    keys = {pool: f"calendar-week:{pool}:{today}" for pool in CALENDARS}
    weeks = cache.get_many(list(keys.values()))
    missing = [pool for pool, key in keys.items() if key not in weeks]
    if missing:
        with ThreadPoolExecutor(max_workers=len(missing)) as executor:
            results = executor.map(lambda pool: _download(pool, today), missing)
            for pool, week in zip(missing, results):
                cache.set(keys[pool], week, 600 if week else 60)
                weeks[keys[pool]] = week
    return JsonResponse({pool: weeks[key].get(day) for pool, key in keys.items()})


def _active_quarters(rows: list[tuple]):
    """Keep actual zeros on active dates and combine duplicate readings in a slot."""
    days = defaultdict(lambda: defaultdict(list))
    for stamp, *values in rows:
        slot = (stamp.hour, stamp.minute // 15 * 15)
        for pool, value in zip(CALENDARS, values):
            if value is not None and value >= 0:
                days[pool, stamp.date()][slot].append(value)
    for (pool, day), slots in days.items():
        if any(max(values) > 0 for values in slots.values()):
            yield pool, day, {slot: mean(values) for slot, values in slots.items()}


def _sample(values: list[float]) -> dict[str, int]:
    return {"people": round(mean(values)), "days": len(values)}


def averages(rows: list[tuple]) -> dict[str, dict]:
    """Give each active date one vote per quarter-hour, independently for each facility."""
    samples = {pool: defaultdict(list) for pool in CALENDARS}
    for pool, _, slots in _active_quarters(rows):
        for (hour, minute), value in slots.items():
            samples[pool][f"{hour:02}:{minute:02}"].append(value)
    return {
        pool: {slot: _sample(values) for slot, values in slots.items()}
        for pool, slots in samples.items()
    }


def hourly_averages(rows: list[tuple]) -> dict[str, list]:
    """Monday first. Average within dates before comparing the same hour across weeks."""
    samples = {pool: [defaultdict(list) for _ in range(7)] for pool in CALENDARS}
    for pool, day, slots in _active_quarters(rows):
        hours = defaultdict(list)
        for (hour, _), value in slots.items():
            hours[hour].append(value)
        for hour, quarters in hours.items():
            samples[pool][day.weekday()][hour].append(mean(quarters))
    return {
        pool: [{hour: _sample(values) for hour, values in day.items()} for day in week]
        for pool, week in samples.items()
    }


@require_GET
def heatmap(request: HttpRequest) -> JsonResponse:
    """One shared snapshot for the last four complete weeks in Warsaw wall time."""
    today = datetime.now(WARSAW).date()
    key = f"heatmap:{today}"
    result = cache.get(key)
    if result is None:
        try:
            with connection.cursor() as cursor:
                cursor.execute("""
                    SELECT date, sport, family, small, ice FROM "poolStats"
                    WHERE date >= %s AND date < %s AND EXTRACT(HOUR FROM date) BETWEEN 6 AND 21
                """, [today - timedelta(weeks=4), today])
                result = hourly_averages(cursor.fetchall())
        except DatabaseError:
            return JsonResponse({"error": "Nie udało się pobrać mapy obłożenia."}, status=503)
        cache.set(key, result, 3600)
    return JsonResponse(result)


@require_GET
def typical(request: HttpRequest) -> JsonResponse:
    """Compare a selected visit or archive day with its eight previous complete weekdays."""
    today = datetime.now(WARSAW).date()
    try:
        day = _parse_day(request.GET.get("date", ""), today)
        since = day - timedelta(weeks=8)
    except (ValueError, OverflowError):
        return JsonResponse({"error": "Nieprawidłowa data."}, status=400)
    key = f"typical:{day}"
    result = cache.get(key)
    if result is None:
        try:
            with connection.cursor() as cursor:
                cursor.execute("""
                    SELECT date, sport, family, small, ice FROM "poolStats"
                    WHERE date >= %s AND date < %s AND EXTRACT(ISODOW FROM date) = %s
                      AND EXTRACT(HOUR FROM date) BETWEEN 6 AND 23
                """, [since, min(day, today), day.isoweekday()])
                result = averages(cursor.fetchall())
        except DatabaseError:
            return JsonResponse({"error": "Nie udało się pobrać średnich."}, status=503)
        cache.set(key, result, 3600)
    return JsonResponse(result)

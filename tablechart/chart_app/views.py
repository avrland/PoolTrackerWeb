"""Public dashboard data and session-bound daily measurement archives."""

import secrets
from datetime import date, datetime, time, timedelta
from typing import Any

import requests
from django.conf import settings
from django.core.cache import cache
from django.db import DatabaseError, connection
from django.http import HttpRequest, JsonResponse
from django.utils.crypto import constant_time_compare
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET
from django_ratelimit.decorators import ratelimit

from .planning import WARSAW

CAPACITIES = {"sport": 120, "family": 150, "small": 30, "ice": 300}
WEEKDAYS = (
    ("Monday", "Poniedziałek"), ("Tuesday", "Wtorek"), ("Wednesday", "Środa"),
    ("Thursday", "Czwartek"), ("Friday", "Piątek"), ("Saturday", "Sobota"),
    ("Sunday", "Niedziela"),
)
FIRST_READING = time(6)
PLANNED_OPENING = date(2028, 12, 15)
WEATHER_URL = "https://api.openweathermap.org/data/2.5/weather"


def _unavailable() -> JsonResponse:
    return JsonResponse({"error": "Nie udało się pobrać danych. Spróbuj ponownie."}, status=503)


def _count(value: int | None) -> int | None:
    return value if value is not None and value >= 0 else None


def _load_fulldata() -> list[tuple]:
    data = cache.get("fulldata:v2")
    if data is None:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT weekday, time, sport, family, small, ice, update_datetime FROM poolstats_history ORDER BY time ASC"
            )
            data = cursor.fetchall()
        cache.set("fulldata:v2", data, 300)
    return data


@require_GET
def update_chart(request: HttpRequest, day: int) -> JsonResponse:
    """Return aligned weekday means, indexed from Monday (0) to Sunday (6)."""
    if not 0 <= day < len(WEEKDAYS):
        return JsonResponse({"error": "Nieprawidłowy dzień tygodnia."}, status=400)
    weekday, label = WEEKDAYS[day]
    try:
        rows = _load_fulldata()
    except DatabaseError:
        return _unavailable()

    series = {f"{pool}_stat": [] for pool in CAPACITIES}
    times = []
    # All weekdays belong to one atomic snapshot in Warsaw wall time.
    stamps = {row[-1] for row in rows}
    period = None
    if len(stamps) == 1 and None not in stamps:
        day_after = stamps.pop().date()
        period = {"start": day_after - timedelta(days=14), "end": day_after - timedelta(days=1)}

    for name, slot, *values, _stamp in rows:
        if name != weekday or slot is None:
            continue
        times.append(slot.isoformat(timespec="minutes"))
        for counts, value in zip(series.values(), values):
            counts.append(_count(value))
    return JsonResponse({"today": label, "period": period, "date_stat": times, **series})


def _measurements(day: date, now: datetime) -> dict[str, Any]:
    # The PostgreSQL column is TIMESTAMP WITHOUT TIME ZONE, in Warsaw wall time.
    start = datetime.combine(day, FIRST_READING)
    local_now = now.replace(tzinfo=None)
    rows = []
    if start <= local_now:
        if day == now.date():
            end_clause, end = "date <= %s", local_now
        else:
            end_clause = "date < %s"
            end = datetime.combine(day + timedelta(days=1), time.min)
        with connection.cursor() as cursor:
            cursor.execute(
                'SELECT date, sport, family, small, ice FROM "poolStats" '
                f"WHERE date >= %s AND {end_clause} ORDER BY date ASC",
                [start, end],
            )
            rows = cursor.fetchall()

    series = {pool: [] for pool in CAPACITIES}
    times = []
    for stamp, *values in rows:
        times.append(stamp.isoformat(sep=" ", timespec="minutes"))
        for counts, value in zip(series.values(), values):
            counts.append(_count(value))
    lastdate = rows[-1][0].strftime("%d.%m.%Y %H:%M") if rows else None
    return {"date": times, "lastdate": lastdate, **series}


@never_cache
@require_GET
@ratelimit(key="ip", rate="60/m", method="GET", block=True)
def get_date_data(request: HttpRequest) -> JsonResponse:
    """Read one calendar day using the proof issued to this browser session."""
    token = request.headers.get("X-Session-Key")
    if not token:
        return JsonResponse({"error": "Brak autoryzacji"}, status=401)
    expected = request.session.get("chart_token")
    if not expected:
        return JsonResponse({"error": "Sesja wygasła"}, status=401)
    if not constant_time_compare(token, expected):
        return JsonResponse({"error": "Nieprawidłowa sesja"}, status=403)

    now = datetime.now(WARSAW)
    value = request.GET.get("date", "")
    try:
        day = date.fromisoformat(value)
        if value != day.isoformat() or day > now.date():
            raise ValueError
    except ValueError:
        return JsonResponse({"error": "Nieprawidłowa data."}, status=400)

    try:
        data = _measurements(day, now)
    except DatabaseError:
        return _unavailable()
    data["display_date"] = day.strftime("%d.%m.%Y")
    if not data["date"]:
        data.update(error="Brak danych dla wybranej daty.", lastdate="Brak danych")
    return JsonResponse(data)


@ensure_csrf_cookie
@require_GET
def api_available_dates_view(request: HttpRequest) -> JsonResponse:
    """List only dates that can actually produce points in the day chart."""
    now = datetime.now(WARSAW)
    key = f"available-dates:{now.date()}"
    dates = cache.get(key)
    if dates is None:
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    'SELECT DISTINCT DATE(date) AS day FROM "poolStats" '
                    'WHERE EXTRACT(HOUR FROM date) >= %s AND date <= %s ORDER BY day ASC',
                    [FIRST_READING.hour, now.replace(tzinfo=None)],
                )
                dates = [row[0].isoformat() for row in cursor.fetchall()]
        except DatabaseError:
            return _unavailable()
        cache.set(key, dates, 300)
    return JsonResponse({"dates": dates})


@never_cache
@ensure_csrf_cookie
@require_GET
def api_current_view(request: HttpRequest) -> JsonResponse:
    """Return today's raw series without depending on the derived history table."""
    now = datetime.now(WARSAW)
    try:
        data = _measurements(now.date(), now)
    except DatabaseError:
        return _unavailable()

    # Retain the SPA's opaque field name without exposing the HttpOnly cookie.
    token = request.session.get("chart_token")
    if not token:
        token = request.session["chart_token"] = secrets.token_urlsafe(24)
    data.update(session_id=token, opening=days_until_opening())
    if not data["date"]:
        data["lastdate"] = "Brak danych z bieżącego dnia."
    for pool, capacity in CAPACITIES.items():
        count = data[pool][-1] if data[pool] else None
        data[f"last{pool}"] = count
        data[f"{pool}_percent"] = round(count * 100 / capacity) if count is not None else None
    return JsonResponse(data)


def days_until_opening() -> int:
    """Return remaining Warsaw calendar days until the planned opening."""
    return max(0, (PLANNED_OPENING - datetime.now(WARSAW).date()).days)


def get_weather_data() -> dict[str, Any] | None:
    """Load Białystok weather, caching successful responses for ten minutes."""
    if not settings.OPENWEATHER_API_KEY:
        return None
    cached = cache.get("weather_data")
    if cached is not None:
        return cached
    try:
        response = requests.get(
            WEATHER_URL,
            params={"q": "Białystok,pl", "appid": settings.OPENWEATHER_API_KEY, "units": "metric", "lang": "pl"},
            timeout=5,
        )
        response.raise_for_status()
        data = response.json()
        conditions = data["weather"][0]
        main = data["main"]
        if not all(isinstance(conditions[key], str) and conditions[key].strip()
                   for key in ("description", "icon")):
            return None
        if any(type(main[key]) not in (float, int) for key in ("temp", "feels_like", "humidity")):
            return None
        if not 0 <= main["humidity"] <= 100:
            return None
        weather = {
            "icon": conditions["icon"],
            "description": conditions["description"].capitalize(),
            "temp": round(main["temp"]),
            "feels_like": round(main["feels_like"]),
            "humidity": main["humidity"],
        }
    except (requests.RequestException, ValueError, TypeError, KeyError, IndexError, OverflowError):
        return None
    cache.set("weather_data", weather, 600)
    return weather


@require_GET
def api_weather_view(request: HttpRequest) -> JsonResponse:
    """Return weather independently of measurement availability."""
    weather = get_weather_data()
    if weather is None:
        return JsonResponse({"error": "Usługa pogodowa niedostępna"}, status=503)
    response = JsonResponse(weather)
    response["Cache-Control"] = "public, max-age=600"
    return response

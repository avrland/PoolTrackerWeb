"""API contracts exercised through Django middleware without a live data source."""

from datetime import datetime, time
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.db import OperationalError
from django.http import HttpResponse
from django.test import SimpleTestCase, override_settings

from . import views

WARSAW = ZoneInfo("Europe/Warsaw")
NOW = datetime(2026, 12, 19, 10, 5, tzinfo=WARSAW)
ROW = (datetime(2026, 12, 19, 10, 0, 3), 60, 75, 15, 0)
POOLS = ("sport", "family", "small", "ice")


@override_settings(SESSION_ENGINE="django.contrib.sessions.backends.cache", STATIC_ROOT=None)
class MeasurementsTests(SimpleTestCase):
    def setUp(self) -> None:
        cache.clear()
        self.addCleanup(cache.clear)
        connection = self.enterContext(patch.object(views, "connection"))
        self.cursor = connection.cursor.return_value.__enter__.return_value
        self.cursor.fetchall.return_value = [ROW]
        self.clock = self.enterContext(patch.object(views, "datetime", wraps=datetime))
        self.clock.now.return_value = NOW

    def current(self) -> dict:
        response = self.client.get("/api/current/")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def archive(self, day: str, token: str) -> HttpResponse:
        return self.client.get("/get_date_data/", {"date": day}, headers={"X-Session-Key": token})

    def test_only_one_measurements_query_bounded_in_warsaw_time(self) -> None:
        data = self.current()
        self.cursor.execute.assert_called_once()
        query, bounds = self.cursor.execute.call_args.args
        self.assertNotIn("poolstats_history", query)
        self.assertIn("date <=", query)
        self.assertEqual(list(bounds), [datetime(2026, 12, 19, 6), NOW.replace(tzinfo=None)])
        self.assertEqual(data["lastdate"], "19.12.2026 10:00")
        self.assertEqual(data["date"], ["2026-12-19 10:00"])
        for pool, count in zip(POOLS, ROW[1:]):
            self.assertEqual(data[pool], [count])
            self.assertEqual(data["last" + pool], count)
            self.assertEqual(data[pool + "_percent"], 0 if pool == "ice" else 50)

    def test_before_six_makes_no_measurements_query(self) -> None:
        self.clock.now.return_value = NOW.replace(hour=5, minute=59)
        data = self.current()
        self.cursor.execute.assert_not_called()
        self.assertEqual(data["date"], [])
        self.assertTrue(data["session_id"])

    def test_no_readings_are_distinct_from_zero(self) -> None:
        self.cursor.fetchall.return_value = []
        data = self.current()
        self.assertEqual(data["date"], [])
        for pool in POOLS:
            self.assertEqual(data[pool], [])
            self.assertIsNone(data["last" + pool])
            self.assertIsNone(data[pool + "_percent"])

    def test_negative_or_absent_values_leave_only_their_own_gaps(self) -> None:
        self.cursor.fetchall.return_value = [ROW, (NOW.replace(tzinfo=None), 123, -1, None, 0)]
        data = self.current()
        self.assertEqual(data["sport_percent"], 102)
        self.assertEqual(data["ice_percent"], 0)
        self.assertEqual(data["family"], [75, None])
        self.assertEqual(data["small"], [15, None])
        self.assertIsNone(data["lastfamily"])
        self.assertIsNone(data["small_percent"])

    def test_session_proof_is_stable_private_and_independent_of_cookie(self) -> None:
        response = self.client.get("/api/current/")
        token = response.json()["session_id"]
        self.assertTrue(token)
        self.assertNotEqual(token, self.client.cookies["sessionid"].value)
        self.assertTrue(self.client.cookies["sessionid"]["httponly"])
        self.assertIn("csrftoken", self.client.cookies)
        self.assertIn("no-store", response.headers["Cache-Control"])
        self.assertEqual(self.current()["session_id"], token)
        response = self.archive("2026-12-18", token)
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response.headers["Cache-Control"])

    @override_settings(MIDDLEWARE=["corsheaders.middleware.CorsMiddleware"])
    def test_development_preflight_permits_the_archive_header_for_vite(self) -> None:
        headers = {
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "x-session-key",
        }
        response = self.client.options("/get_date_data/", headers=headers)
        self.assertEqual(response["Access-Control-Allow-Origin"], headers["Origin"])
        self.assertEqual(response["Access-Control-Allow-Credentials"], "true")
        self.assertIn("x-session-key", response["Access-Control-Allow-Headers"].lower())
        headers["Origin"] = "https://other.invalid"
        self.assertNotIn("Access-Control-Allow-Origin", self.client.options("/get_date_data/", headers=headers))

    def test_archive_requires_a_matching_active_session_and_header(self) -> None:
        self.assertEqual(self.archive("2026-12-18", "unmatched").status_code, 401)
        token = self.current()["session_id"]
        self.cursor.reset_mock()
        response = self.client.get("/get_date_data/", {"date": "2026-12-18", "session_id": token})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(self.archive("2026-12-18", "unmatched").status_code, 403)
        cache.clear()  # Simulate the server expiring the session while the tab stays open.
        self.assertEqual(self.archive("2026-12-18", token).status_code, 401)
        self.cursor.execute.assert_not_called()
        renewed = self.current()["session_id"]
        self.assertNotEqual(renewed, token)
        self.assertEqual(self.archive("2026-12-18", renewed).status_code, 200)

    def test_archive_rejects_bad_or_future_days_without_querying(self) -> None:
        token = self.current()["session_id"]
        self.cursor.reset_mock()
        for value in ["", "not-a-day", "2026-2-2", "2026-02-29", "2026-12-20", "9999-12-31"]:
            with self.subTest(value=value):
                self.assertEqual(self.archive(value, token).status_code, 400)
        self.cursor.execute.assert_not_called()

    def test_archive_uses_half_open_local_bounds_and_preserves_fractional_last_second(self) -> None:
        token = self.current()["session_id"]
        self.cursor.fetchall.return_value = [(datetime(2026, 10, 25, 23, 59, 59, 990000), 1, 2, 3, 4)]
        data = self.archive("2026-10-25", token).json()
        query, bounds = self.cursor.execute.call_args.args
        self.assertIn("date <", query)
        self.assertEqual(list(bounds), [datetime(2026, 10, 25, 6), datetime(2026, 10, 26)])
        self.assertEqual(data["date"], ["2026-10-25 23:59"])
        self.assertEqual(data["display_date"], "25.10.2026")
        self.assertEqual(data["ice"], [4])

    def test_archive_empty_response_keeps_display_date(self) -> None:
        token = self.current()["session_id"]
        self.cursor.fetchall.return_value = []
        response = self.archive("2026-10-25", token)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["date"], [])
        self.assertEqual(response.json()["display_date"], "25.10.2026")

    def test_date_list_excludes_mornings_and_future_rows_and_caches_results(self) -> None:
        self.cursor.fetchall.return_value = [(NOW.date(),)]
        for _ in range(2):
            response = self.client.get("/api/available-dates/")
            self.assertEqual(response.json(), {"dates": ["2026-12-19"]})
        self.cursor.execute.assert_called_once()
        query, bounds = self.cursor.execute.call_args.args
        self.assertIn("EXTRACT(HOUR FROM date)", query)
        self.assertIn(NOW.replace(tzinfo=None), bounds)
        self.clock.now.return_value = NOW.replace(day=20)
        self.client.get("/api/available-dates/")
        self.assertEqual(self.cursor.execute.call_count, 2)

    def test_invalid_weekday_short_circuits_and_missing_history_is_cached(self) -> None:
        self.assertEqual(self.client.get("/update_chart/stats7").status_code, 400)
        self.cursor.execute.assert_not_called()
        self.cursor.fetchall.return_value = []
        for _ in range(2):
            self.assertEqual(self.client.get("/update_chart/stats1").json()["date_stat"], [])
        self.cursor.execute.assert_called_once()

    def test_history_period_uses_the_snapshot_even_for_an_absent_weekday(self):
        stamp = datetime(2026, 1, 3, 0, 20)
        row = ("Monday", time(10), 1, 2, 3, 4)
        self.cursor.fetchall.return_value = [(*row, stamp)]
        for day in (0, 1):
            data = self.client.get(f"/update_chart/stats{day}").json()
            self.assertEqual(data["period"], {"start": "2025-12-06", "end": "2026-01-02"})
        self.cursor.execute.assert_called_once()
        self.assertIn("update_datetime", self.cursor.execute.call_args.args[0])

    def test_unknown_period_for_empty_missing_or_mixed_timestamps(self):
        row = ("Monday", time(10), 1, 2, 3, 4)
        other = ("Tuesday", time(10), 1, 2, 3, 4)
        for rows in ([], [(*row, None)], [(*row, NOW), (*other, NOW.replace(minute=20))]):
            cache.clear()
            self.cursor.fetchall.return_value = rows
            self.assertIsNone(self.client.get("/update_chart/stats0").json()["period"])

    def test_null_history_values_are_valid_json_and_unusable_slots_are_skipped(self) -> None:
        self.cursor.fetchall.return_value = [
            ("Monday", None, 1, 2, 3, 4, None),
            ("Monday", time(10), 0, 10, None, -1, None),
            ("Monday", time(11), 9, 0, 1, 2, None),
        ]
        data = self.client.get("/update_chart/stats0").json()
        self.assertEqual(data["date_stat"], ["10:00", "11:00"])
        self.assertEqual(data["ice_stat"], [None, 2])
        self.assertEqual(data["small_stat"], [None, 1])
        self.assertEqual(data["sport_stat"], [0, 9])

    def test_read_errors_are_retryable_not_empty_measurements(self) -> None:
        token = self.current()["session_id"]
        self.cursor.execute.side_effect = OperationalError("private database detail")
        for url in ["/api/current/", "/api/available-dates/", "/update_chart/stats0",
                    "/get_date_data/?date=2026-12-18"]:
            with self.subTest(url=url):
                response = self.client.get(url, headers={"X-Session-Key": token})
                self.assertEqual(response.status_code, 503)
                self.assertIn("error", response.json())
                self.assertNotIn("private database detail", str(response.content))

    def test_get_only_endpoints(self) -> None:
        for path in ["/api/current/", "/api/available-dates/", "/get_date_data/", "/update_chart/stats0"]:
            with self.subTest(path=path):
                self.assertEqual(self.client.post(path).status_code, 405)

    @override_settings(OPENWEATHER_API_KEY="")
    @patch.object(views.requests, "get")
    def test_weather_without_key_is_unavailable_without_an_external_call(self, get: Mock) -> None:
        self.assertEqual(self.client.get("/api/weather/").status_code, 503)
        get.assert_not_called()

    @override_settings(OPENWEATHER_API_KEY="test-weather")
    @patch.object(views.requests, "get")
    def test_weather_validates_payload_and_caches_real_zero(self, get: Mock) -> None:
        for bad in [{}, {"weather": []}, {"weather": [{"description": None}], "main": {}}]:
            get.return_value.json.return_value = bad
            self.assertEqual(self.client.get("/api/weather/").status_code, 503)
        get.return_value.json.return_value = {
            "weather": [{"icon": "01d", "description": "bezchmurnie"}],
            "main": {"temp": 0.1, "feels_like": -2, "humidity": 70},
        }
        for _ in range(2):
            response = self.client.get("/api/weather/")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {
                "description": "Bezchmurnie", "icon": "01d", "temp": 0, "feels_like": -2, "humidity": 70,
            })
        self.assertEqual(get.call_count, 4)

    @override_settings(OPENWEATHER_API_KEY="test-weather")
    @patch.object(views.requests, "get")
    def test_bad_weather_values_do_not_reach_the_browser(self, get: Mock) -> None:
        for invalid in [{"humidity": {}}, {"humidity": 130}, {"temp": True}]:
            get.return_value.json.return_value = {
                "weather": [{"icon": "01d", "description": "bezchmurnie"}],
                "main": {"temp": 0.1, "feels_like": -2, "humidity": 70, **invalid},
            }
            self.assertEqual(self.client.get("/api/weather/").status_code, 503)

    def test_tokens_are_not_interchangeable_between_browsers(self) -> None:
        token = self.current()["session_id"]
        self.client.cookies.clear()
        other = self.current()["session_id"]
        self.assertNotEqual(token, other)
        self.assertEqual(self.archive("2026-10-25", token).status_code, 403)
        self.assertEqual(self.archive("2026-10-25", other).status_code, 200)

    def test_planned_opening_uses_warsaw_dates_and_never_goes_negative(self) -> None:
        for year, month, day, expected in [(2028, 12, 14, 1), (2028, 12, 15, 0), (2029, 1, 1, 0)]:
            self.clock.now.return_value = datetime(year, month, day, 23, 45, tzinfo=WARSAW)
            self.assertEqual(views.days_until_opening(), expected)

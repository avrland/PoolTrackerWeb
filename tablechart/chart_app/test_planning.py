"""Public calendar and weekday sampling contracts for the seven-day planner."""

from datetime import date, datetime, timedelta
from unittest.mock import Mock, patch

import requests
from django.core.cache import cache
from django.db import OperationalError
from django.test import SimpleTestCase, override_settings

from . import planning


def event(**changes: object) -> dict:
    item = {
        "isActive": True,
        "type": "rezerwacja",
        "tracksReserved": "1, 2,1",
        "startAt": "2026-12-19T10:15:00+01:00",
        "endAt": "2026-12-19T10:45:00+01:00",
    }
    return {**item, **changes}


def calendar(*items: dict) -> dict:
    return {"isActive": True, "tracksCount": 4, "schedules": list(items)}


class SessionsTests(SimpleTestCase):
    def test_multiday_reservations_are_clipped_deduplicated_and_sorted(self) -> None:
        source = calendar(event(), event(startAt="2026-12-18T21:15:00Z", endAt="2026-12-19T09:00:00Z"),
                          event(startAt="2026-12-19T23:10:00+01:00", endAt="2026-12-20T01:00:00+01:00"))
        data = planning.sessions(source, date(2026, 12, 19))
        self.assertEqual([(e["from"], e["to"]) for e in data["events"]], [(0, 600), (615, 645), (1390, 1440)])
        self.assertEqual(data["events"][0]["tracks"], ["1", "2"])
        self.assertFalse(data["holiday"])

    def test_closure_and_ticket_respect_subminute_boundaries(self) -> None:
        source = calendar(
            event(startAt="2026-12-19T09:59:30+01:00", endAt="2026-12-19T10:00:01+01:00",
                  type="przerwa techniczna"),
            event(startAt="2026-12-19T11:00:01+01:00", endAt="2026-12-19T11:45:48+01:00",
                  type="wejścia biletowane"),
            event(startAt="2026-12-19T13:00:00+01:00", endAt="2026-12-19T14:00:00+01:00",
                  type="wejścia biletowane", closed=True),
        )
        events = planning.sessions(source, date(2026, 12, 19))["events"]
        self.assertEqual([(e["from"], e["to"], e["public"], e["closed"]) for e in events],
                         [(599, 601, False, True), (661, 705, True, False), (780, 840, False, True)])

    def test_uses_local_wall_time_on_the_clock_change(self) -> None:
        for day, expected in [(date(2026, 3, 29), 600), (date(2026, 10, 25), 540)]:
            data = planning.sessions(calendar(event(
                startAt=f"{day}T08:00:00Z", endAt=f"{day}T09:30:00Z",
            )), day)
            self.assertEqual(data["events"][0]["from"], expected)
            self.assertEqual(data["events"][0]["to"], expected + 90)

    def test_cannot_infer_free_lanes_from_invalid_reservations(self) -> None:
        for value in ["", "0", "2,7", "?", None]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                planning.sessions(calendar(event(tracksReserved=value)), date(2026, 12, 19))

    def test_requires_an_active_calendar_with_lanes_and_time_offsets(self) -> None:
        for value in [dict(calendar(), isActive=False), dict(calendar(), tracksCount=-1),
                      dict(calendar(), tracksCount="0"), calendar(event(startAt="2026-12-19T10:15:00"))]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                planning.sessions(value, date(2026, 12, 19))


@override_settings(STATIC_ROOT=None)
class PlannerApiTests(SimpleTestCase):
    def setUp(self) -> None:
        cache.clear()
        self.addCleanup(cache.clear)
        self.clock = self.enterContext(patch.object(planning, "datetime", wraps=datetime))
        self.clock.now.return_value = datetime(2026, 12, 19, 23, 45, tzinfo=planning.WARSAW)
        self.source = self.enterContext(patch.object(planning.requests, "get"))
        self.source.return_value.json.return_value = calendar(
            event(), event(startAt="2026-12-20T08:00:00Z", endAt="2026-12-20T09:00:00Z"),
        )
        db = self.enterContext(patch.object(planning, "connection"))
        self.cursor = db.cursor.return_value.__enter__.return_value
        self.cursor.fetchall.return_value = []

    def test_seven_days_share_four_calendar_downloads(self) -> None:
        response = self.client.get("/api/timetable/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["small"]["day"], "2026-12-19")
        self.assertEqual(response.json()["small"]["events"][0]["from"], 615)
        for day in range(19, 26):
            value = f"2026-12-{day}"
            data = self.client.get("/api/timetable/", {"date": value}).json()
            for pool in planning.CALENDARS:
                self.assertEqual(data[pool]["day"], value)
                self.assertEqual(data[pool]["holiday"], day in {24, 25})
            if day == 20:
                self.assertEqual(data["sport"]["events"][0]["from"], 540)
            if day > 20:
                self.assertEqual(data["sport"]["events"], [])
        self.assertEqual(self.source.call_count, 4)
        self.assertTrue(all(call.kwargs["timeout"] == (2, 5) for call in self.source.call_args_list))

    def test_partial_outage_only_retries_the_failed_facility(self) -> None:
        def retrieve(url: str, **kwargs: object) -> Mock:
            if url.endswith("/13"):
                raise requests.Timeout()
            return self.source.return_value

        self.source.side_effect = retrieve
        with patch.object(cache, "set", wraps=cache.set) as store:
            data = self.client.get("/api/timetable/").json()
            self.assertIsNone(data["sport"])
            self.assertEqual(data["family"]["day"], "2026-12-19")
            self.assertEqual(self.client.get("/api/timetable/").json(), data)
            self.assertEqual(self.source.call_count, 4)
            short_lived = [args for args, _ in store.call_args_list if args[-1] == 60]
        self.assertEqual(len(short_lived), 1)
        cache.delete(short_lived[0][0])
        self.source.side_effect = None
        self.assertTrue(self.client.get("/api/timetable/").json()["sport"])
        self.assertEqual(self.source.call_count, 5)

    def test_unavailable_schedule_is_not_an_empty_open_day(self) -> None:
        self.source.return_value.json.return_value = {"unknown": "format"}
        data = self.client.get("/api/timetable/").json()
        self.assertEqual(data, {pool: None for pool in planning.CALENDARS})

    def test_invalid_queries_fail_before_source_or_database_work(self) -> None:
        for endpoint in ["/api/timetable/", "/api/typical/"]:
            for day in ["", "2026-12-26", "2026-2-2", "20261220", "2026-11-31", "2026-12-21/"]:
                with self.subTest(endpoint=endpoint, day=day):
                    self.assertEqual(self.client.get(endpoint, {"date": day}).status_code, 400)
            self.assertEqual(self.client.post(endpoint).status_code, 405)
        self.assertEqual(self.client.get("/api/timetable/", {"date": "2026-12-18"}).status_code, 400)
        self.source.assert_not_called()
        self.cursor.execute.assert_not_called()

    def test_future_comparison_uses_only_previous_complete_matching_days(self) -> None:
        self.cursor.fetchall.return_value = [
            (datetime(2026, 12, 11, 12, 1), 0, 90, 2, 9),
            (datetime(2026, 12, 18, 12, 0), 11, 30, 2, 9),
        ]
        for _ in range(2):
            result = self.client.get("/api/typical/", {"date": "2026-12-25"})
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json()["family"], {"12:00": {"people": 60, "days": 2}})
        self.cursor.execute.assert_called_once()
        query, bounds = self.cursor.execute.call_args.args
        self.assertIn("ISODOW", query)
        self.assertEqual(list(bounds), [date(2026, 10, 30), date(2026, 12, 19), 5])

    def test_historical_comparisons_end_before_the_displayed_day(self) -> None:
        self.client.get("/api/typical/", {"date": "2026-11-01"})
        self.assertEqual(self.cursor.execute.call_args.args[1][-2:], [date(2026, 11, 1), 7])

    def test_database_error_is_not_cached_as_empty_history(self) -> None:
        self.cursor.execute.side_effect = OperationalError("temporary")
        query = {"date": "2026-12-19"}
        self.assertEqual(self.client.get("/api/typical/", query).status_code, 503)
        self.cursor.execute.side_effect = None
        self.assertEqual(self.client.get("/api/typical/", query).status_code, 200)
        self.assertEqual(self.cursor.execute.call_count, 2)

    def test_heatmap_weights_dates_equally_and_uses_four_complete_warsaw_weeks(self):
        self.cursor.fetchall.return_value = [
            (datetime(2026, 11, 21, 8, 1), 10, 0, None, 5),
            (datetime(2026, 11, 21, 8, 2), 30, 0, -1, 5),
            (datetime(2026, 11, 21, 8, 15), 40, 0, -1, 5),
            (datetime(2026, 11, 28, 8, 30), 50, 20, 0, 5),
            (datetime(2026, 12, 5, 8, 0), 30, None, 0, 5),
            (datetime(2026, 12, 12, 8, 0), 10, -1, 0, 5),
            (datetime(2026, 12, 12, 9, 0), 0, 0, 4, 5),
            (datetime(2026, 12, 14, 8, 0), 17, 0, 0, 0),
        ]
        for _ in range(2):
            data = self.client.get("/api/heatmap/").json()
            self.assertEqual(data["sport"][5]["8"], {"people": 30, "days": 4})
            self.assertEqual(data["sport"][0], {"8": {"people": 17, "days": 1}})
            self.assertEqual(data["family"][5], {"8": {"people": 20, "days": 1}})
            self.assertEqual(data["small"][5]["8"], {"people": 0, "days": 1})
            self.assertEqual(data["ice"][6], {})
        self.cursor.execute.assert_called_once()
        query, bounds = self.cursor.execute.call_args.args
        self.assertIn("date >= %s AND date < %s", query)
        self.assertEqual(bounds, [date(2026, 11, 21), date(2026, 12, 19)])
        self.clock.now.return_value += timedelta(minutes=16)
        self.client.get("/api/heatmap/")
        self.assertEqual(self.cursor.execute.call_args.args[1][-1], date(2026, 12, 20))

    def test_heatmap_retries_after_database_error(self):
        self.cursor.execute.side_effect = OperationalError("temporary")
        self.assertEqual(self.client.get("/api/heatmap/").status_code, 503)
        self.cursor.execute.side_effect = None
        self.assertEqual(self.client.get("/api/heatmap/").json()["sport"], [{} for _ in range(7)])
        self.assertEqual(self.client.post("/api/heatmap/").status_code, 405)

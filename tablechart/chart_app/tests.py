import json
from datetime import time
from unittest.mock import patch

from django.test import RequestFactory, SimpleTestCase

from . import views


class RinkHistoryTests(SimpleTestCase):
    @patch.object(views, "_load_fulldata")
    def test_rink_measurements_follow_selected_weekday(self, load):
        load.return_value = [
            ("Monday", time(10), 1, 2, 3, 0, None),
            ("Tuesday", time(10), 4, 5, 6, 90, None),
            ("Monday", time(11), 7, 8, 9, 210, None),
        ]
        data = json.loads(views.update_chart(RequestFactory().get("/"), 0).content)
        self.assertEqual(data["ice_stat"], [0, 210])
        self.assertEqual(data["date_stat"], ["10:00", "11:00"])

    @patch.object(views, "_load_fulldata", return_value=[])
    def test_empty_history_uses_the_same_empty_series_for_all_facilities(self, load):
        data = json.loads(views.update_chart(RequestFactory().get("/"), 0).content)
        self.assertEqual(data["ice_stat"], [])
        self.assertEqual(data["ice_stat"], data["sport_stat"])


class PlanningTests(SimpleTestCase):
    def test_equal_day_weights_and_independent_closures(self):
        from datetime import datetime
        from .planning import averages

        data = averages([
            (datetime(2026, 12, 5, 9), 10, 0, 0, 12),
            (datetime(2026, 12, 5, 9, 1), 20, 0, 0, 12),
            (datetime(2026, 12, 12, 9), 25, 30, 0, 0),
        ])
        self.assertEqual(data["sport"]["09:00"], {"people": 20, "days": 2})
        self.assertEqual(data["family"]["09:00"], {"people": 30, "days": 1})
        self.assertEqual(data["small"], {})
        self.assertEqual(data["ice"]["09:00"], {"people": 12, "days": 1})

    def test_only_active_local_sessions_on_selected_holiday(self):
        from datetime import date
        from .planning import sessions

        ticket = {"startAt": "2026-04-05T08:00:00Z", "endAt": "2026-04-05T09:00:00Z",
                  "isActive": True, "type": "wejścia biletowane", "tracksReserved": "1"}
        data = sessions({"isActive": True, "tracksCount": 1, "schedules": [
            ticket, dict(ticket, isActive=False), dict(ticket, startAt="2026-04-06T09:00:00Z"),
        ]}, date(2026, 4, 5))
        self.assertTrue(data["holiday"])
        self.assertEqual(data["events"], [
            {"from": 600, "to": 660, "public": True, "closed": False, "tracks": ["1"]},
        ])

    def test_invalid_comparison_dates(self):
        from .planning import typical

        for value in ["", "invalid", "9999-12-31", "0001-01-01"]:
            response = typical(RequestFactory().get("/", {"date": value}))
            self.assertEqual(response.status_code, 400)

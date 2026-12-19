import json
from datetime import time
from unittest.mock import patch

from django.test import SimpleTestCase

from . import views


class RinkHistoryTests(SimpleTestCase):
    @patch.object(views, "_load_fulldata")
    def test_rink_measurements_follow_selected_weekday(self, load):
        load.return_value = [
            ("Monday", time(10), 1, 2, 3, 0),
            ("Tuesday", time(10), 4, 5, 6, 90),
            ("Monday", time(11), 7, 8, 9, 210),
        ]
        data = json.loads(views.update_chart(None, 0).content)
        self.assertEqual(data["ice_stat"], [0, 210])
        self.assertEqual(len(data["date_stat"]), len(data["ice_stat"]))

    @patch.object(views, "_load_fulldata", return_value=[])
    def test_empty_history_uses_the_same_sentinel_for_all_facilities(self, load):
        data = json.loads(views.update_chart(None, 0).content)
        self.assertEqual(data["ice_stat"], data["sport_stat"])

import unittest
from datetime import datetime
from unittest.mock import Mock, patch

import requests

from scrapper import scrapper


def activities() -> list[dict[str, str]]:
    return [
        {"title": "Pływalnia Sportowa", "content": "Aktualnie na pływalni: 96 osób<br />Maksymalnie: 120 osób"},
        {"title": "Pływalnia Rodzinna", "content": "Aktualnie na pływalni: 95 osób"},
        {"title": "Pływalnia Kameralna", "content": "Aktualnie na pływalni: 1 osoba"},
        {"title": "Lodowisko", "content": "Aktualnie na ślizgawce: 0 osób<br />Maksymalnie: 300 osób"},
    ]


class ReadingTests(unittest.TestCase):
    def test_reads_counts_in_any_order_and_ignores_unrelated_items(self) -> None:
        rows = activities()
        rows[0]["content"] = "Aktualnie na pływalni:&nbsp;<strong>96</strong> osób<br/>Maksymalnie: 100"
        rows[1]["title"] = "PŁYWALNIA RODZINNA"
        result = scrapper.parse_reading([None, {}, {"title": "Sauna"}, *reversed(rows)])
        self.assertEqual(result, {"small": 1, "sport": 96, "ice": 0, "family": 95})

    def test_incomplete_ambiguous_or_malformed_data_never_produces_a_reading(self) -> None:
        rows = activities()
        for value in [None, {}, [], "awaria", rows[1:], rows + [rows[1]]]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                scrapper.parse_reading(value)

    def test_handles_alternate_current_labels_and_markup(self) -> None:
        rows = activities()
        for label in ["Obecnie", "Liczba osób na pływalni", "Aktualnie na lodowisku", "Na ślizgawce"]:
            rows[3]["content"] = f"<b>{label}:</b> 48 osób<br>Maksymalnie: 300 osób"
            with self.subTest(label=label):
                self.assertEqual(scrapper.parse_reading(rows)["ice"], 48)

    def test_never_uses_a_capacity_fallback_or_a_partial_number(self) -> None:
        for text in [None, "", 42, "Maksymalnie: 150 osób", "Zamknięte<br/>Maksymalnie: 30",
                     "Aktualnie: -1", "Aktualnie: 1.5", "Aktualnie: 2,5 osoby",
                     "Aktualnie zamknięte<br />Maksymalnie: 150 osób",
                     "Aktualnie: brak<br/>Maksymalnie: 30 osób", "Aktualnie: 23abc",
                     "Aktualnie: 45 osób<br>Aktualnie: 12 osób", "Aktualnie: 4294967296 osób"]:
            rows = activities()
            rows[0]["content"] = text
            with self.subTest(content=text), self.assertRaises(ValueError):
                scrapper.parse_reading(rows)

    @patch.object(scrapper, "insert_stats")
    @patch.object(scrapper.requests, "get")
    def test_writes_once_with_warsaw_timestamp_and_a_timeout(self, get: Mock, insert: Mock) -> None:
        get.return_value.json.return_value = activities()
        scrapper.push_to_db()
        get.assert_called_once_with(scrapper.SOURCE_URL, timeout=(3, 10))
        get.return_value.raise_for_status.assert_called_once_with()
        insert.assert_called_once()
        self.assertEqual(str(insert.call_args.args[0].tzinfo), "Europe/Warsaw")
        self.assertEqual(insert.call_args.kwargs, {
            "people_sport": 96, "people_family": 95, "people_small": 1, "people_ice": 0,
        })

    @patch.object(scrapper, "insert_stats")
    @patch.object(scrapper.requests, "get")
    def test_http_json_and_partial_data_failures_skip_only_one_run(self, get: Mock, insert: Mock) -> None:
        broken_status, broken_json, partial, valid = (Mock() for _ in range(4))
        broken_status.raise_for_status.side_effect = requests.HTTPError("sensitive source content")
        broken_json.json.side_effect = ValueError("sensitive source content")
        partial.json.return_value = activities()[1:]
        valid.json.return_value = activities()
        get.side_effect = [requests.Timeout(), broken_status, broken_json, partial, valid]
        with self.assertLogs(scrapper.__name__, level="WARNING") as logs:
            for _ in range(4):
                scrapper.push_to_db()
        self.assertNotIn("sensitive source content", str(logs.output))
        insert.assert_not_called()
        broken_status.json.assert_not_called()
        scrapper.push_to_db()
        insert.assert_called_once()

    @patch.object(scrapper, "datetime", wraps=datetime)
    def test_scheduler_survives_an_exception_and_has_no_import_time_jobs(self, clock: Mock) -> None:
        clock.now.return_value = datetime(2026, 12, 19, 12, tzinfo=scrapper.WARSAW)
        self.assertFalse(scrapper.schedule.jobs)
        with patch.object(scrapper, "push_to_db") as push, patch.object(scrapper, "update_history") as history:
            jobs = scrapper.build_scheduler()
            self.assertEqual(len(jobs.jobs), 5)
            self.assertEqual(sorted(job.at_time.minute for job in jobs.jobs if job.unit == "hours"),
                             [0, 15, 30, 45])
            history.side_effect = RuntimeError("sensitive database detail")
            push.side_effect = [RuntimeError(), None, None, None]
            with self.assertLogs(scrapper.__name__, level="ERROR") as logs:
                jobs.run_all()
            self.assertNotIn("sensitive database detail", str(logs.output))
            self.assertEqual(push.call_count, 4)
            self.assertEqual(history.call_count, 1)
            self.assertEqual(len(jobs.jobs), 5)


class HistoryScheduleTests(unittest.TestCase):
    def setUp(self) -> None:
        self.clock = self.enterContext(patch.object(scrapper, "datetime", wraps=datetime))
        self.refresh = self.enterContext(patch.object(scrapper, "update_history", return_value=True))
        self.jobs = scrapper.build_scheduler()

    def tick(self, when: str) -> None:
        self.clock.now.return_value = datetime.fromisoformat(when).astimezone(scrapper.WARSAW)
        history, = [job for job in self.jobs.jobs if job.unit != "hours"]
        self.assertEqual((history.unit, history.interval), ("minutes", 1))
        history.run()

    def test_after_restart_runs_once_even_when_the_scheduled_time_was_missed(self) -> None:
        self.refresh.assert_not_called()
        self.tick("2026-12-19T17:13:00+01:00")
        self.tick("2026-12-19T17:28:00+01:00")
        self.tick("2026-12-20T00:04:59+01:00")
        self.refresh.assert_called_once_with()
        self.tick("2026-12-20T00:05:00+01:00")
        self.tick("2026-12-20T00:06:00+01:00")
        self.assertEqual(self.refresh.call_count, 2)

    def test_waits_until_warsaw_midnight_plus_five_even_across_dst(self) -> None:
        self.tick("2026-03-28T23:04:00Z")
        self.refresh.assert_not_called()
        self.tick("2026-03-28T23:05:00Z")
        self.tick("2026-03-29T22:04:00Z")
        self.refresh.assert_called_once_with()
        self.tick("2026-03-29T22:05:00Z")
        self.assertEqual(self.refresh.call_count, 2)

    def test_retries_a_failed_read_write_or_exception_then_stops_after_success(self) -> None:
        self.refresh.side_effect = [False, RuntimeError("sensitive details"), True]
        self.tick("2026-12-20T00:05:00+01:00")
        self.tick("2026-12-20T00:19:00+01:00")
        self.refresh.assert_called_once_with()
        with self.assertLogs(scrapper.__name__, level="ERROR") as logs:
            self.tick("2026-12-20T00:20:00+01:00")
        self.assertNotIn("sensitive details", str(logs.output))
        self.tick("2026-12-20T00:34:00+01:00")
        self.assertEqual(self.refresh.call_count, 2)
        self.tick("2026-12-20T00:35:00+01:00")
        self.tick("2026-12-20T14:00:00+01:00")
        self.assertEqual(self.refresh.call_count, 3)

    def test_a_late_failure_does_not_delay_the_next_days_run(self) -> None:
        self.refresh.return_value = False
        self.tick("2026-12-20T23:57:00+01:00")
        self.tick("2026-12-21T00:01:00+01:00")
        self.refresh.assert_called_once_with()
        self.tick("2026-12-21T00:05:00+01:00")
        self.assertEqual(self.refresh.call_count, 2)

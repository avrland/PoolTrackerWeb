import os
import unittest
from contextlib import nullcontext
from datetime import datetime, time, timedelta, timezone
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

import pandas as pd
import psycopg2
from sqlalchemy import create_engine

from scrapper import db_handler


def readings(*rows):
    return pd.DataFrame([
        {
            "guid": str(index),
            "date": datetime.fromisoformat(date),
            "sport": sport,
            "family": family,
            "small": small,
            "ice": ice,
        }
        for index, (date, sport, family, small, ice) in enumerate(rows)
    ])


class ReadingStorageTests(unittest.TestCase):
    @patch.dict(os.environ, {}, clear=True)
    @patch.object(psycopg2, "connect")
    def test_missing_database_configuration_fails_before_connecting(self, connect: Mock) -> None:
        with self.assertRaisesRegex(RuntimeError, "DB_NAME"):
            db_handler.get_db_connection()
        os.environ.update(DB_NAME="example", DB_USER="test", DB_PASSWORD="local", DB_PORT="broken")
        with self.assertRaisesRegex(RuntimeError, "DB_PORT"):
            db_handler.get_db_connection()
        connect.assert_not_called()

    @patch.dict(os.environ, {"DB_NAME": "example", "DB_USER": "test", "DB_PASSWORD": "local"}, clear=True)
    @patch.object(psycopg2, "connect")
    def test_preserves_warsaw_wall_time_and_measurement_order_on_insert(self, connect: Mock) -> None:
        stamp = datetime(2026, 7, 8, 9, 15, 2, 123456, tzinfo=ZoneInfo("Europe/Warsaw"))
        db_handler.insert_stats(stamp, 41, 56, 0, 12)
        connect.assert_called_once_with(dbname="example", user="test", password="local", host="db", port=5432)
        cursor = connect.return_value.cursor.return_value.__enter__.return_value
        cursor.execute.assert_called_once()
        query, values = cursor.execute.call_args.args
        self.assertIn('INSERT INTO "poolStats"', query)
        self.assertEqual(values[1:], (stamp.replace(tzinfo=None), 41, 56, 0, 12))
        connect.return_value.close.assert_called_once_with()


class GenerateStatsTests(unittest.TestCase):
    def test_averages_same_quarter_hour_across_four_weeks(self):
        source = readings(
            ("2026-08-31 08:00:00", 50, 60, 10, 100),
            ("2026-09-07 08:00:00", 70, 80, 14, 140),
            ("2026-09-14 08:00:00.123456", 10, 20, 2, 40),
            ("2026-09-21 08:00:01.654321", 30, 40, 6, 80),
            ("2026-09-21 08:15:00.456789", 50, 60, 10, 100),
        )
        original = source.copy(deep=True)

        result = db_handler.generate_stats(source).set_index(["weekday", "time"])

        self.assertEqual(len(result), 2)
        self.assertEqual(
            result.loc[("Monday", time(8))].to_dict(),
            {"sport": 40, "family": 50, "small": 8, "ice": 90},
        )
        self.assertEqual(result.loc[("Monday", time(8, 15)), "sport"], 50)
        pd.testing.assert_frame_equal(source, original)

    def test_slot_boundaries_and_opening_hours(self):
        source = readings(*[
            (f"2026-09-21 {clock}", value, 10, 1, 0)
            for clock, value in [
                ("05:59:59.999999", 100),
                ("06:00:00.000001", 10),
                ("06:14:59.999999", 30),
                ("06:15:00", 50),
                ("21:59:59.999999", 70),
                ("22:00:00", 100),
            ]
        ])

        result = db_handler.generate_stats(source)

        self.assertEqual(list(result["time"]), [time(6), time(6, 15), time(21, 45)])
        self.assertEqual(list(result["sport"]), [20, 50, 70])

    def test_inactive_family_day_is_excluded_only_from_family_means(self) -> None:
        source = readings(
            ("2026-09-14 08:00:00.123456", 100, 0, 20, 40),
            ("2026-09-21 08:00:00.654321", 30, 10, 6, 80),
        )

        result = db_handler.generate_stats(source)

        self.assertEqual(len(result), 1)
        self.assertEqual(result.iloc[0].to_dict(), {
            "weekday": "Monday", "time": time(8), "sport": 65,
            "family": 10, "small": 13, "ice": 60,
        })

    def test_only_active_facilities_contribute_but_individual_zeros_count(self) -> None:
        source = readings(
            ("2026-09-14 08:00:00", 0, 20, None, 0),
            ("2026-09-14 08:15:00", 12, 0, 4, -1),
            ("2026-09-14 08:30:00", -1, None, -1, 0),
            ("2026-09-21 08:00:00", 10, 0, -1, 0),
            ("2026-09-21 08:15:00", -1, 0, 0, 0),
            ("2026-09-21 22:00:00", 20, 18, 14, 32),
        )
        original = source.copy(deep=True)
        result = db_handler.generate_stats(source).set_index("time")
        self.assertEqual(list(result.index), [time(8), time(8, 15)])
        self.assertEqual(result["sport"].tolist(), [5, 12])
        self.assertEqual(result["family"].tolist(), [20, 0])
        self.assertTrue(pd.isna(result.loc[time(8), "small"]))
        self.assertEqual(result.loc[time(8, 15), "small"], 4)
        self.assertTrue(result["ice"].isna().all())
        pd.testing.assert_frame_equal(source, original)

    def test_one_vote_per_day_and_round_only_the_weekday_result(self) -> None:
        source = readings(
            ("2026-09-21 09:00:00", 24, 2, 0, 42),
            ("2026-09-14 09:13:00", 9, 4, 0, 12),
            ("2026-09-14 09:01:00", 8, 5, 0, 12),
        )
        result = db_handler.generate_stats(source)
        self.assertEqual(len(result), 1)
        self.assertEqual(result.iloc[0]["sport"], 16)
        self.assertEqual(result.iloc[0]["family"], 3)
        self.assertEqual(result.iloc[0]["ice"], 27)

    def test_zeros_in_a_wholly_inactive_day_do_not_halve_an_active_week(self) -> None:
        source = readings(
            ("2024-03-23 11:00:00", 78, 134, 16, 0),
            ("2024-03-30 11:00:00", 0, 126, 0, 49),
        )
        result = db_handler.generate_stats(source)
        self.assertEqual(result.iloc[0].to_dict(), {
            "weekday": "Saturday", "time": time(11), "sport": 78,
            "family": 130, "small": 16, "ice": 49,
        })

    @patch.object(db_handler, "get_db_connection")
    def test_missing_means_are_written_as_sql_nulls_in_the_same_transaction(self, connect: Mock) -> None:
        result = db_handler.generate_stats(readings(
            ("2026-09-14 08:00:00", 0, 12, 0, -1),
            ("2026-09-14 08:15:00", 7, 15, 0, 0),
        ))
        self.assertIs(db_handler.replace_history_from_df(result), result)
        cursor = connect.return_value.cursor.return_value.__enter__.return_value
        calls = cursor.execute.call_args_list
        self.assertIn("LOCK TABLE", calls[0].args[0])
        self.assertIn("DELETE FROM", calls[1].args[0])
        self.assertEqual([call.args[1][1:7] for call in calls[2:]], [
            ("Monday", time(8), 0, 12, None, None),
            ("Monday", time(8, 15), 7, 15, None, None),
        ])
        self.assertIn("update_datetime", calls[2].args[0])
        self.assertEqual(calls[2].args[1][7], calls[3].args[1][7])
        self.assertIsNone(calls[2].args[1][7].tzinfo)
        connect.return_value.__exit__.assert_called_once_with(None, None, None)


class UpdateHistoryTests(unittest.TestCase):
    @patch.object(db_handler, "get_db_config", return_value={
        "dbname": "test", "user": "test", "password": "test", "host": "localhost", "port": 5432,
    })
    def test_loads_four_complete_weeks_in_warsaw_independent_of_database_clock(self, config: Mock) -> None:
        # Exercise the actual query and parameter binding with a disposable in-memory table.
        for clock, start, end in [
            ("2026-03-29T22:05:00", "2026-03-02", "2026-03-30"),
            ("2026-10-25T23:05:00", "2026-09-28", "2026-10-26"),
        ]:
            with self.subTest(clock=clock):
                engine = create_engine("sqlite://")
                now = datetime.fromisoformat(clock).replace(tzinfo=timezone.utc)
                with engine.begin() as connection:
                    connection.exec_driver_sql('CREATE TABLE "poolStats" (date TIMESTAMP, sport INTEGER)')
                    connection.exec_driver_sql('INSERT INTO "poolStats" VALUES (?, ?)', [
                        (start + " 00:00:00", 1), (end + " 00:00:00", 3),
                        (end + " 06:00:00", 4),
                        ((datetime.fromisoformat(start) - timedelta(seconds=1)).isoformat(" "), 0),
                        (now.date().isoformat() + " 23:59:59.999999", 2),
                    ])
                with patch.object(db_handler, "create_engine", return_value=engine), \
                        patch.object(db_handler, "datetime", wraps=datetime) as current:
                    current.now.side_effect = lambda tz: now.astimezone(tz)
                    result = db_handler.get_pools_data()
                self.assertIsNotNone(result)
                self.assertEqual(result["sport"].tolist(), [1, 2])
                current.now.assert_called_once_with(ZoneInfo("Europe/Warsaw"))

    @patch.object(db_handler, "replace_history_from_df")
    @patch.object(db_handler, "get_pools_data", return_value=None)
    def test_read_failure_preserves_previous_history(self, load, replace):
        self.assertFalse(db_handler.update_history())
        replace.assert_not_called()

    @patch.object(db_handler, "replace_history_from_df", return_value=None)
    @patch.object(db_handler, "get_pools_data")
    @patch.object(db_handler, "datetime", wraps=datetime)
    def test_failed_write_signals_retry_and_preserves_the_start_day(
        self, clock: Mock, load: Mock, replace: Mock,
    ) -> None:
        started = datetime(2026, 12, 20, 23, 59, 59, tzinfo=db_handler.WARSAW)
        clock.now.return_value = started
        load.return_value = readings(("2026-12-19 08:00:00", 0, 8, 4, 12))
        self.assertIs(db_handler.update_history(), False)
        load.assert_called_once_with(started.date())
        self.assertEqual(replace.call_args.kwargs, {"refreshed_at": started})
        clock.now.assert_called_once_with(db_handler.WARSAW)

    @patch.object(db_handler, "replace_history_from_df")
    @patch.object(db_handler, "get_pools_data", return_value=pd.DataFrame())
    def test_successful_empty_read_clears_stale_history(self, load, replace):
        self.assertIs(db_handler.update_history(), True)
        replace.assert_called_once()
        self.assertTrue(replace.call_args.args[0].empty)

    @patch.object(db_handler, "replace_history_from_df")
    @patch.object(db_handler, "get_pools_data")
    def test_all_excluded_days_clear_stale_history(self, load, replace):
        load.return_value = readings(("2026-09-21 08:00:00", 0, 0, -1, 0))

        db_handler.update_history()

        replace.assert_called_once()
        self.assertTrue(replace.call_args.args[0].empty)

    @patch.object(db_handler, "get_db_config")
    @patch.object(db_handler, "create_engine")
    @patch.object(db_handler.pd, "read_sql")
    def test_empty_database_result_is_distinct_from_read_failure(self, read_sql, engine, config):
        config.return_value = {
            "dbname": "test", "user": "test", "password": "test",
            "host": "localhost", "port": 5432,
        }
        read_sql.return_value = pd.DataFrame()
        self.assertTrue(db_handler.get_pools_data().empty)

        read_sql.side_effect = RuntimeError("private database details")
        with self.assertLogs(db_handler.__name__, level="ERROR") as logs:
            self.assertIsNone(db_handler.get_pools_data())
        self.assertNotIn("private database details", str(logs.output))

    @patch.object(db_handler, "get_db_connection", side_effect=psycopg2.OperationalError("private connection"))
    def test_database_error_details_do_not_leak_to_the_scheduler_log(self, connect: Mock) -> None:
        with self.assertLogs(db_handler.__name__, level="ERROR") as logs:
            db_handler.insert_stats(datetime.now(db_handler.WARSAW), 8, 10, 0, 0)
            self.assertIsNone(db_handler.replace_history_from_df(pd.DataFrame()))
        self.assertNotIn("private connection", str(logs.output))
        self.assertEqual(connect.call_count, 2)
        self.assertEqual(len(logs.output), 2)


@unittest.skipUnless(
    os.getenv("SCRAPPER_TEST_DATABASE_URL"),
    "Set SCRAPPER_TEST_DATABASE_URL to run PostgreSQL transaction tests",
)
class HistoryTransactionTests(unittest.TestCase):
    def setUp(self):
        self.connection = psycopg2.connect(os.environ["SCRAPPER_TEST_DATABASE_URL"])
        self.addCleanup(self.connection.close)
        with self.connection:
            with self.connection.cursor() as cursor:
                # A session-local table shadows the real table; no persistent
                # application data is modified by these tests.
                cursor.execute("""
                    CREATE TEMP TABLE poolstats_history (
                        guid VARCHAR(36) PRIMARY KEY,
                        weekday VARCHAR(10), time TIME,
                        sport INTEGER, family INTEGER, small INTEGER, ice INTEGER,
                        update_datetime TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    )
                """)
        factory = patch.object(db_handler, "get_db_connection", return_value=self.connection)
        closer = patch.object(db_handler, "closing", nullcontext)
        factory.start()
        closer.start()
        self.addCleanup(factory.stop)
        self.addCleanup(closer.stop)

    @staticmethod
    def snapshot(*rows):
        return pd.DataFrame([
            {"weekday": day, "time": clock, "sport": sport, "family": 10, "small": 2, "ice": 0}
            for day, clock, sport in rows
        ])

    def stored_rows(self):
        with self.connection:
            with self.connection.cursor() as cursor:
                cursor.execute("SELECT weekday, time, sport FROM poolstats_history ORDER BY weekday, time")
                return cursor.fetchall()

    def test_refresh_adds_new_slots_updates_existing_and_removes_expired(self):
        initial = self.snapshot(("Monday", time(8), 10), ("Wednesday", time(9), 30))
        self.assertIsNotNone(db_handler.replace_history_from_df(initial))

        updated = self.snapshot(("Monday", time(8), 20), ("Tuesday", time(8, 15), 40))
        self.assertIsNotNone(db_handler.replace_history_from_df(updated))
        self.assertEqual(self.stored_rows(), [
            ("Monday", time(8), 20), ("Tuesday", time(8, 15), 40),
        ])

    def test_empty_snapshot_removes_expired_history(self):
        db_handler.replace_history_from_df(self.snapshot(("Monday", time(8), 10)))

        self.assertIsNotNone(db_handler.replace_history_from_df(pd.DataFrame()))

        self.assertEqual(self.stored_rows(), [])

    def test_refresh_persists_null_for_unsampled_facilities_only(self) -> None:
        history = db_handler.generate_stats(readings(
            ("2026-09-21 08:00:00", 0, 25, 0, 0),
            ("2026-09-21 08:15:00", 10, 0, -1, 0),
        ))
        self.assertIsNotNone(db_handler.replace_history_from_df(history))
        with self.connection, self.connection.cursor() as cursor:
            cursor.execute("SELECT sport, family, small, ice FROM poolstats_history ORDER BY time")
            self.assertEqual(cursor.fetchall(), [(0, 25, None, None), (10, 0, None, None)])

    def test_snapshot_records_one_warsaw_timestamp_in_any_database_timezone(self) -> None:
        with self.connection, self.connection.cursor() as cursor:
            cursor.execute("SET TIME ZONE 'America/New_York'")
        refresh = datetime(2026, 3, 29, 22, 5, tzinfo=timezone.utc)
        history = self.snapshot(("Monday", time(8), 20), ("Tuesday", time(9), 30))
        self.assertIsNotNone(db_handler.replace_history_from_df(history, refreshed_at=refresh))
        with self.connection, self.connection.cursor() as cursor:
            cursor.execute("SELECT DISTINCT update_datetime FROM poolstats_history")
            self.assertEqual(cursor.fetchall(), [(datetime(2026, 3, 30, 0, 5),)])

    def test_failed_insert_rolls_back_delete_and_partial_inserts(self):
        db_handler.replace_history_from_df(self.snapshot(("Monday", time(8), 10)))
        invalid = self.snapshot(("Tuesday", time(9), 20), ("Wednesday", "invalid-time", 30))

        self.assertIsNone(db_handler.replace_history_from_df(invalid))

        self.assertEqual(self.stored_rows(), [("Monday", time(8), 10)])


if __name__ == "__main__":
    unittest.main()

"""Collect complete quarter-hour readings without stopping the scheduler on failure."""

import logging
import re
import time
from collections.abc import Callable
from datetime import datetime, timedelta
from html import unescape

import requests
import schedule

if __package__:
    from .db_handler import WARSAW, insert_stats, update_history
else:  # The Docker entry point runs python scrapper.py.
    from db_handler import WARSAW, insert_stats, update_history


logger = logging.getLogger(__name__)
SOURCE_URL = "https://miejskoaktywni.pl/api/activities_table_items"
FACILITIES = {
    "sportowa": "sport",
    "rodzinna": "family",
    "kameralna": "small",
    "lodowisko": "ice",
}
MAX_INTEGER = 2**31 - 1  # PostgreSQL INTEGER
HISTORY_RETRY_SECONDS = 15 * 60
COUNT = re.compile(
    r"^\s*(?:(?:aktualnie|obecnie|liczba osób)(?:\s+na\s+\w+)?"
    r"|na\s+(?:pływalni|ślizgawce|lodowisku))\s*:\s*([0-9]+)(?=\s|$)",
    re.IGNORECASE | re.MULTILINE,
)


def parse_reading(items: object) -> dict[str, int]:
    """Return one count per facility or raise ValueError for an unusable snapshot."""
    if not isinstance(items, list):
        raise ValueError("Expected an activity list")

    counts = {}
    for item in items:
        if not isinstance(item, dict) or not isinstance(item.get("title"), str):
            continue
        title = item["title"].casefold()
        pool = next((key for name, key in FACILITIES.items() if name in title), None)
        if pool is None:
            continue
        content = item.get("content")
        if pool in counts or not isinstance(content, str):
            raise ValueError("Ambiguous activity")
        # A second number on the card can be the capacity, even on closure days.
        lines = re.sub(r"<br\b[^>]*>", "\n", content, flags=re.IGNORECASE)
        matches = COUNT.findall(unescape(re.sub(r"<[^>]*>", " ", lines)))
        if len(matches) != 1 or int(matches[0]) > MAX_INTEGER:
            raise ValueError("Invalid current occupancy")
        counts[pool] = int(matches[0])

    if len(counts) != len(FACILITIES):
        raise ValueError("Incomplete activity list")
    return counts


def single_api_request() -> dict[str, int] | None:
    """Fetch one complete snapshot, skipping transport errors and invalid responses."""
    try:
        response = requests.get(SOURCE_URL, timeout=(3, 10))
        response.raise_for_status()
        return parse_reading(response.json())
    except (requests.RequestException, ValueError) as error:
        logger.warning("Skipping source reading (%s)", type(error).__name__)
        return None


def push_to_db() -> None:
    """Store the snapshot with the Warsaw time at which collection started."""
    timestamp = datetime.now(WARSAW)
    counts = single_api_request()
    if counts is not None:
        insert_stats(
            timestamp,
            people_sport=counts["sport"],
            people_family=counts["family"],
            people_small=counts["small"],
            people_ice=counts["ice"],
        )


def _run_job(job: Callable[[], None], name: str) -> None:
    # Let schedule advance next_run even if this job fails unexpectedly.
    try:
        job()
    except Exception as error:
        logger.error("%s failed (%s), keeping schedule", name, type(error).__name__)


class _HistoryRefresh:
    """Catch up after restarts without reading the database on every tick."""

    def __init__(self) -> None:
        self.next_attempt = 0.0

    def __call__(self) -> None:
        now = datetime.now(WARSAW)
        if now.timestamp() < self.next_attempt:
            return
        due = now.replace(hour=0, minute=5, second=0, microsecond=0)
        if now < due:
            self.next_attempt = due.timestamp()
            return

        # Schedule the retry before entering the job so exceptions also back off.
        tomorrow = (due + timedelta(days=1)).timestamp()
        self.next_attempt = min(now.timestamp() + HISTORY_RETRY_SECONDS, tomorrow)
        if update_history():
            self.next_attempt = tomorrow
            logger.info("History refreshed for %s", now.date())


def build_scheduler() -> schedule.Scheduler:
    """Register local Warsaw jobs without starting them when this module is imported."""
    scheduler = schedule.Scheduler()
    for minute in ("00", "15", "30", "45"):
        scheduler.every().hour.at(f":{minute}").do(_run_job, push_to_db, "Reading")
    scheduler.every().minute.at(":00").do(_run_job, _HistoryRefresh(), "History")
    return scheduler


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    jobs = build_scheduler()
    logger.info("Scheduler started.")
    while True:
        jobs.run_pending()
        time.sleep(1)

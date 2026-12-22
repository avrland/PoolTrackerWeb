import logging
import os
import uuid
from contextlib import closing
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pandas as pd
import psycopg2
from psycopg2.extensions import connection as PsycopgConnection
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

logger = logging.getLogger(__name__)
WARSAW = ZoneInfo("Europe/Warsaw")
HISTORY_WINDOW = timedelta(weeks=4)
POOLS = ("sport", "family", "small", "ice")
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def get_db_config() -> dict[str, Any]:
    """Read PostgreSQL connection settings from the shared Docker .env file."""
    required_vars = ("DB_NAME", "DB_USER", "DB_PASSWORD")
    missing_vars = [name for name in required_vars if not os.getenv(name)]

    if missing_vars:
        raise RuntimeError(
            "Missing required database environment variables: "
            + ", ".join(missing_vars)
        )

    try:
        port = int(os.getenv("DB_PORT", "5432"))
    except ValueError as error:
        raise RuntimeError("DB_PORT must be an integer") from error

    return {
        "dbname": os.environ["DB_NAME"],
        "user": os.environ["DB_USER"],
        "password": os.environ["DB_PASSWORD"],
        "host": os.getenv("DB_HOST", "db"),
        "port": port,
    }


def get_db_connection() -> PsycopgConnection:
    """Create a PostgreSQL connection using the shared Docker Compose config."""
    return psycopg2.connect(**get_db_config())


def insert_stats(
    date: datetime,
    people_sport: int,
    people_family: int,
    people_small: int,
    people_ice: int,
) -> None:
    """Insert one scraper reading into the PostgreSQL poolStats table."""
    insert_query = """
        INSERT INTO "poolStats" ("guid", "date", "sport", "family", "small", "ice")
        VALUES (%s, %s, %s, %s, %s, %s)
    """
    values = (
        str(uuid.uuid4()),
        date.replace(tzinfo=None),
        int(people_sport),
        int(people_family),
        int(people_small),
        int(people_ice),
    )

    try:
        with closing(get_db_connection()) as connection:
            with connection:
                with connection.cursor() as cursor:
                    cursor.execute(insert_query, values)
    except (psycopg2.Error, RuntimeError) as error:
        logger.error("Measurement insert failed (%s)", type(error).__name__)


def get_pools_data(as_of: date | None = None) -> pd.DataFrame | None:
    """Load complete Warsaw days in the history window before as_of (default today), or None on failure."""
    engine = None

    try:
        config = get_db_config()
        connection_url = URL.create(
            "postgresql+psycopg2",
            username=config["user"],
            password=config["password"],
            host=config["host"],
            port=config["port"],
            database=config["dbname"],
        )
        engine = create_engine(connection_url)

        # At 00:05 in Warsaw the database's CURRENT_DATE can still be yesterday.
        # Use calendar dates with the existing local TIMESTAMP column across DST.
        today = as_of or datetime.now(WARSAW).date()
        query = text("""
            SELECT *
            FROM "poolStats"
            WHERE "date" >= :start AND "date" < :end
            ORDER BY "date" ASC
        """)

        with engine.connect() as connection:
            df = pd.read_sql(query, connection, params={
                "start": today - HISTORY_WINDOW, "end": today,
            })

        return df

    except Exception as error:
        logger.error("History read failed (%s), preserving previous averages", type(error).__name__)
        return None
    finally:
        if engine is not None:
            engine.dispose()


def generate_stats(df: pd.DataFrame) -> pd.DataFrame:
    """Average each facility's active dates equally for every weekday and quarter."""
    readings = df.loc[:, list(POOLS)].set_index(pd.to_datetime(df["date"]))
    readings = readings.between_time("06:00", "22:00", inclusive="left")
    readings = readings.where(readings >= 0)

    # A facility with only zeros that day may have been closed. Its missing
    # activity must neither suppress other facilities nor dilute another week.
    active = readings.groupby(readings.index.normalize()).transform("max").gt(0)
    daily = readings.where(active).groupby(readings.index.floor("15min")).mean()
    weekly = daily.groupby([daily.index.day_of_week, daily.index.time]).mean()
    weekly.index.names = ["weekday", "time"]
    result = weekly.dropna(how="all").round().reset_index()
    result["weekday"] = result["weekday"].map(dict(enumerate(WEEKDAYS)))
    return result


def _history_count(value: float) -> int | None:
    """Convert a missing pandas mean to PostgreSQL NULL, preserving measured zero."""
    return None if pd.isna(value) else int(value)


def replace_history_from_df(
    df: pd.DataFrame, *, refreshed_at: datetime | None = None,
) -> pd.DataFrame | None:
    """Replace the snapshot atomically, recording one Warsaw wall time for all rows."""
    started = refreshed_at or datetime.now(WARSAW)
    stamp = started.astimezone(WARSAW).replace(tzinfo=None)
    insert_query = """
        INSERT INTO poolstats_history (guid, weekday, time, sport, family, small, ice, update_datetime)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
    """

    try:
        with closing(get_db_connection()) as connection:
            with connection:
                with connection.cursor() as cursor:
                    # Serialize refreshes while allowing API SELECTs to read
                    # the previous committed snapshot until this one commits.
                    cursor.execute("LOCK TABLE poolstats_history IN SHARE ROW EXCLUSIVE MODE")
                    cursor.execute("DELETE FROM poolstats_history")
                    for row in df.itertuples(index=False):
                        cursor.execute(
                            insert_query,
                            (
                                str(uuid.uuid4()),
                                row.weekday,
                                row.time,
                                *(_history_count(getattr(row, pool)) for pool in POOLS),
                                stamp,
                            ),
                        )

        return df

    except (psycopg2.Error, RuntimeError) as error:
        logger.error("History replacement failed (%s), preserving previous averages", type(error).__name__)
        return None


def update_history() -> bool:
    """Return True after a committed refresh, including a valid empty snapshot."""
    started = datetime.now(WARSAW)
    df = get_pools_data(started.date())
    if df is None:
        return False

    df_stats = generate_stats(df) if not df.empty else pd.DataFrame()
    return replace_history_from_df(df_stats, refreshed_at=started) is not None


if __name__ == "__main__":
    update_history()

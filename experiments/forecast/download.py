"""Download missing chart days via the dashboard's public session API."""
import csv
import sys
import time
import requests

base = "https://basen.bialystok.pl"
session = requests.Session()


def get(path, **kwargs):
    response = session.get(base + path, timeout=15, **kwargs)
    response.raise_for_status()
    return response.json()


token = get("/api/current/")["session_id"]
days = sorted(d for d in get("/api/available-dates/")["dates"]
              if "2024-09-21" <= d < "2025-09-30" or "2026-09-25" <= d < "2026-12-20")
print(len(days), days[:1], days[-1:], flush=True)
fields = ["date", "sport", "family", "small"]
with open(sys.argv[1], "x") as out:
    writer = csv.writer(out)
    writer.writerow(fields)
    for day in days:
        data = get("/get_date_data/", params={"date": day}, headers={"X-Session-Key": token})
        writer.writerows(zip(*(data[k] for k in fields), strict=True))
        out.flush()
        time.sleep(0.25)

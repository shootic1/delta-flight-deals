#!/usr/bin/env python3
"""Refresh the bundled airport autocomplete data from OurAirports.

The generated data includes active facilities with scheduled service and a
three-letter IATA code. OurAirports publishes its data in the public domain.
"""

from __future__ import annotations

import csv
import io
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src" / "airports.json"
BASE = "https://davidmegginson.github.io/ourairports-data"
AIRPORTS_URL = f"{BASE}/airports.csv"
COUNTRIES_URL = f"{BASE}/countries.csv"


def download_csv(url: str) -> list[dict[str, str]]:
    request = Request(url, headers={"User-Agent": "CheapTicketsDeal airport directory updater"})
    with urlopen(request, timeout=90) as response:
        raw = response.read().decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(raw)))


def main() -> None:
    countries = {
        row["code"].strip().upper(): row["name"].strip()
        for row in download_csv(COUNTRIES_URL)
        if row.get("code", "").strip() and row.get("name", "").strip()
    }

    records: dict[str, list[str]] = {}
    for row in download_csv(AIRPORTS_URL):
        code = row.get("iata_code", "").strip().upper()
        if not re.fullmatch(r"[A-Z]{3}", code):
            continue
        if row.get("type", "").strip().lower() == "closed":
            continue
        if row.get("scheduled_service", "").strip().lower() != "yes":
            continue

        country_code = row.get("iso_country", "").strip().upper()
        country = countries.get(country_code, country_code)
        city = row.get("municipality", "").strip() or row.get("name", "").strip()
        name = row.get("name", "").strip() or city
        region_code = row.get("iso_region", "").rsplit("-", 1)[-1].strip()
        region = region_code if country_code == "US" and region_code else country

        record = [code, city, region, name, country]
        previous = records.get(code)
        if previous is None or (previous[1] == previous[3] and city != name):
            records[code] = record

    airports = sorted(records.values(), key=lambda item: (item[0], item[1]))
    if not airports:
        raise SystemExit("No scheduled-service IATA airports were found; leaving the existing file unchanged.")
    if "PUJ" not in records:
        raise SystemExit("PUJ was not present in the source data; leaving the existing file unchanged.")

    payload = {
        "source": "OurAirports",
        "sourceUrl": AIRPORTS_URL,
        "updatedOn": datetime.now(timezone.utc).date().isoformat(),
        "selection": "Active airports with scheduled service and a three-letter IATA code",
        "airportCount": len(airports),
        "airports": airports,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {len(airports):,} airports to {OUT.relative_to(ROOT)}; verified PUJ.")


if __name__ == "__main__":
    main()

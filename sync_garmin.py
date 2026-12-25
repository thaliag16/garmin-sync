"""Sync Garmin Connect data into Supabase.

Usage:
  python3 sync_garmin.py            # sync the last 7 days
  python3 sync_garmin.py --days 30  # backfill the last 30 days

First run: needs GARMIN_EMAIL and GARMIN_PASSWORD in .env (asks for an MFA
code if your account uses one). Tokens are then saved in ~/.garminconnect and
later runs don't need the password.
"""

import argparse
import datetime as dt
import os
import sys
import time

from dotenv import load_dotenv
from garminconnect import Garmin
from supabase import create_client

HERE = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(HERE, ".env"))

TOKENSTORE = os.path.expanduser("~/.garminconnect")
TOKEN_FILE = os.path.join(TOKENSTORE, "garmin_tokens.json")


def log(msg: str) -> None:
    print(f"[{dt.datetime.now():%Y-%m-%d %H:%M:%S}] {msg}", flush=True)


def login() -> Garmin:
    """Resume from saved tokens; fall back to email/password (+ MFA prompt)."""
    if os.path.exists(TOKEN_FILE):
        try:
            g = Garmin()
            g.login(TOKENSTORE)
            return g
        except Exception as e:  # tokens expired or rejected
            log(f"Saved tokens didn't work ({e}); trying email/password.")

    email = os.getenv("GARMIN_EMAIL")
    password = os.getenv("GARMIN_PASSWORD")
    if not email or not password:
        sys.exit(
            "No valid saved Garmin tokens. Put GARMIN_EMAIL and GARMIN_PASSWORD "
            "in .env and run this script once by hand."
        )
    g = Garmin(email, password, prompt_mfa=lambda: input("Garmin MFA code: "))
    g.login(TOKENSTORE)  # also saves tokens to TOKENSTORE
    log(f"Logged in; tokens saved to {TOKENSTORE}. You can remove GARMIN_PASSWORD from .env now.")
    return g


def safe(fn, *args):
    """Call a Garmin endpoint; return {} instead of crashing on one bad day."""
    try:
        return fn(*args) or {}
    except Exception as e:
        log(f"  {fn.__name__}{args} failed: {e}")
        return {}


def sync(days: int) -> None:
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SECRET_KEY")
    if not url or not key:
        sys.exit("Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env")
    sb = create_client(url, key)
    g = login()

    today = dt.date.today()
    devices = safe(g.get_devices) or []
    hrv_capable = any(dv.get("hrvStatusCapable") for dv in devices) if devices else True
    if not hrv_capable:
        log("No HRV Status-capable watch found; skipping HRV.")

    # Daily summaries + sleep
    rows = []
    for i in range(days):
        d = (today - dt.timedelta(days=i)).isoformat()
        stats = safe(g.get_stats, d)
        sleep = safe(g.get_sleep_data, d)
        sleep_dto = sleep.get("dailySleepDTO") or {}
        # HRV needs a watch with HRV Status (most Forerunner 255+/Fenix 7+/Venu 2+);
        # on other watches it stays empty.
        hrv = safe(g.get_hrv_data, d) if hrv_capable else {}
        hrv_sum = hrv.get("hrvSummary") or {}
        rows.append({
            "day": d,
            "steps": stats.get("totalSteps"),
            "resting_hr": stats.get("restingHeartRate"),
            "sleep_seconds": sleep_dto.get("sleepTimeSeconds"),
            "body_battery_max": stats.get("bodyBatteryHighestValue"),
            "stress_avg": stats.get("averageStressLevel"),
            "hrv_avg": hrv_sum.get("lastNightAvg"),
            "hrv_status": hrv_sum.get("status"),
            "respiration_avg": sleep_dto.get("averageRespirationValue"),
            "raw": {"stats": stats, "sleep": sleep, "hrv": hrv_sum},
            "synced_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        })
        time.sleep(0.5)  # be gentle with Garmin's servers
    sb.table("garmin_daily").upsert(rows).execute()
    log(f"Upserted {len(rows)} daily rows.")

    # Activities
    start = (today - dt.timedelta(days=days)).isoformat()
    activities = safe(g.get_activities_by_date, start, today.isoformat()) or []
    acts = []
    for a in activities:
        acts.append({
            "activity_id": a["activityId"],
            "start_time": (a["startTimeGMT"] + "Z") if a.get("startTimeGMT") else None,
            "type": (a.get("activityType") or {}).get("typeKey"),
            "name": a.get("activityName"),
            "distance_m": a.get("distance"),
            "duration_s": a.get("duration"),
            "avg_hr": int(a["averageHR"]) if a.get("averageHR") is not None else None,
            "calories": a.get("calories"),
            "raw": a,
            "synced_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        })
    if acts:
        sb.table("garmin_activities").upsert(acts).execute()
    log(f"Upserted {len(acts)} activities.")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--days", type=int, default=7)
    sync(p.parse_args().days)

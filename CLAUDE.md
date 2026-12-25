# Garmin → Claude: guide for Claude

This repo syncs a person's Garmin data into their own Supabase project. You can then build them a dashboard artifact and a daily visual morning briefing from it. The README holds the human version of these steps.

## When the user says "set me up" (or similar)

Walk them through these steps in order. Check what's already done before each step, and skip it if so.

1. **Prerequisites.**
   - Python 3.12+: check `python3.12 --version`, otherwise offer `brew install python@3.12`.
   - Create the virtualenv: `python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt`.
   - Check that the Supabase connector is available to you. If it isn't, ask them to enable it in the Claude app.
2. **Supabase project.**
   - Ask which project to use. List them with the connector and confirm the one they choose.
   - Apply `supabase/schema.sql` with `apply_migration`. It's `create table if not exists`, so re-running is safe.
3. **Secrets.**
   - Copy `.env.example` to `.env` and open it for them with `open -e .env`.
   - They paste in the Supabase URL and **secret** key (Project Settings → API keys), plus their Garmin email and password.
   - Never ask them to paste keys or passwords into chat, and never print `.env`.
4. **First sync.** They must run `.venv/bin/python sync_garmin.py --days 30` themselves, in their own terminal, because Garmin may prompt for an MFA code. When it succeeds, remind them to delete `GARMIN_PASSWORD` from `.env`.
5. **Config.**
   - Copy `config.example.json` to `config.json` and fill it in with them.
   - The project ref comes from step 2.
   - Ask for their time zone, goal VO2 max, heart rate zones and plan start date. The start date must be a Monday.
   - Default the zones from their max HR if they don't know them.
   - Offer to write a training plan into `plan/plan.json` from their recent data, or keep the example plan.
6. **Daily sync.** Run `scripts/install_schedule.sh`, then `python3 scripts/render.py`.
7. **Dashboard artifact.**
   - Create an artifact from the **Data** type. Write the documents in `build/dashboard/` to its db: `meta.json` → `dash/meta`, `ds_<name>.json` → `datasets/<name>`, `index.json` → `files/index.html`.
   - Upload `build/plan.json` as an asset and add a `datasets/plan` document. It needs `"fixed": true` and `"source": {"kind": "file", "url": <asset url>, "name": "plan.json", "format": "json"}`, with the title "Plan targets".
   - Run the Data type's check, then put the artifact URL in `config.json` as `dashboard_url` and re-run `render.py`.
8. **Morning briefing.**
   - Create a daily scheduled task, about 30 minutes after `sync_time`, whose prompt is the full text of `build/briefing_prompt.md`.
   - Offer to run it once now so they can see it.
   - Tell them it runs only while the Claude desktop app is open and the computer is awake.

## Rules

- **Read-only Garmin data.** Dashboard and briefing queries only read. Never write to or delete from `garmin_daily` or `garmin_activities` yourself; only `sync_garmin.py` writes there.
- **Food logging.** The one table you write to is `food_log`, and only when the user logs, fixes or deletes food. Follow the `log-food` skill in `.claude/skills/log-food/SKILL.md`.
- **Upgrading an older install.** If `food_log` or the `hrv_avg` column is missing, re-apply `supabase/schema.sql`. It's idempotent.
- **Don't edit `build/`.** Edit `templates/`, `sql/`, `plan/` or `config.json` instead, then re-run `scripts/render.py`. Templates use `{{PLACEHOLDER}}` values that `render.py` fills, and it fails if one is left over.
- **Website.** `web/public/index.html` and `web/public/settings.js` are generated: edit the files in `templates/` (shared with the Claude artifact: `layout.html` arranges the dashboards, `dashboard.html` holds shared cards, `analytics.js` draws the rest), `web/settings.json` or `plan/plan.json`, then run `python3 scripts/build_web.py`. Never put real Garmin data or keys in `web/`; keys go only in Vercel environment variables, which the user enters themselves.
- **Garmin login.** Garmin's login changes occasionally. If login breaks, upgrade `garminconnect` first (`.venv/bin/pip install -U garminconnect`).
- **Health guidance.** This is training guidance, not medical advice. If resting HR stays 10+ bpm above baseline for days, suggest seeing a doctor.

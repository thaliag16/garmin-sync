# Garmin → Claude

Sync your Garmin data into your own Supabase database every morning, then let Claude read it. You get:

- **A daily sync:** steps, resting heart rate, sleep stages, body battery, stress, overnight HRV and breathing rate, and every workout with time in each heart rate zone.
- **A food log:** tell Claude what you ate in plain words. It tags each entry and later shows which foods go with worse sleep or recovery the next morning.
- **A live dashboard:** a Claude artifact covering VO2 max against your goal, recovery, zone balance and progress against a training plan.
- **A visual morning briefing:** a Claude scheduled task that charts the last two weeks, decides whether today is Go, Easy or Rest, and tells you the session to do.

**[See the live demo](https://garmin-dashboard-beige-delta.vercel.app)** (made-up sample data).

Your data stays in your own Supabase project. Nothing is shared with anyone else.

> **Fastest setup:** clone this repo, open the folder in Claude Code (desktop app or CLI) and say **"set me up"**. Claude follows [CLAUDE.md](CLAUDE.md) and walks you through each step. The manual steps are below.

## What you need

- A Mac (the daily sync uses launchd; on Linux or Windows, schedule `sync_garmin.py` with cron or Task Scheduler instead)
- A Garmin Connect account and a watch that records heart rate
- A free [Supabase](https://supabase.com) project
- The Claude desktop app with the **Supabase connector** enabled, for the dashboard and the briefing
- Python 3.12 or newer (`brew install python@3.12`)

## Setup

**1. Create the tables.** In the Supabase SQL editor, run [`supabase/schema.sql`](supabase/schema.sql). It's safe to re-run, and it also upgrades older installs.

**2. Install and configure.**

```bash
python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env
cp config.example.json config.json
```

- **`.env`:** your Supabase URL and **secret** key (Project Settings → API keys), plus your Garmin email and password for the first login only. It is git-ignored; never commit it.
- **`config.json`:**
  - `supabase_project_id`: the ref in your Supabase URL.
  - `timezone`: an IANA name such as `Europe/London`.
  - `plan_start`: a **Monday**.
  - `vo2_goal`
  - `hr_zones`: your heart rate zones.
  - `interval_pace` (optional): per mile, such as `7:15–7:40/mile`.
  - `dashboard_url`: fill this in after step 5.

**3. First sync.** Garmin may ask for an MFA code.

```bash
.venv/bin/python sync_garmin.py --days 30
```

Login tokens are saved to `~/.garminconnect`. After this, delete `GARMIN_PASSWORD` from `.env`.

**4. Schedule the daily sync and render your files.**

```bash
scripts/install_schedule.sh
python3 scripts/render.py
```

`render.py` fills the templates with your settings and writes them to `build/`. Re-run it whenever you change `config.json` or the plan.

**5. Dashboard (in Claude).** Ask Claude: *"Create a Data artifact from `build/dashboard/` and upload `build/plan.json` as its plan dataset."* Then put the artifact's URL in `config.json` as `dashboard_url` and run `render.py` again.

**6. Morning briefing (in Claude).** Ask Claude: *"Create a daily scheduled task at 7:30 using `build/briefing_prompt.md` as its prompt."* The briefing runs while the desktop app is open and the Mac is awake.

## Put your dashboard on the web

[`web/`](web) is a standalone version of the dashboard that runs on [Vercel](https://vercel.com), so you can open it outside Claude. It opens on an overview, with a deeper dashboard behind each card: VO2 max, heart rate, training, sleep and recovery.

**With no keys, it shows made-up sample data.** That's what the public demo runs on. It has no connection to anyone's Garmin or database.

**To see your own data, deploy your own copy:**

1. Fork this repo and edit `web/settings.json`: your goal, time zone and plan start (a Monday). Then run `python3 scripts/build_web.py` and push.
2. In Vercel, import your fork and set **Root Directory** to `web`.
3. Add three environment variables, then deploy:

| variable | value |
|---|---|
| `SUPABASE_URL` | your project URL |
| `SUPABASE_SECRET_KEY` | your secret key. Only the server uses it; it's never sent to the browser. |
| `DASHBOARD_PASSWORD` | a password you choose, 16+ characters. Use a long random one. |

Your page then asks for the password before it loads anything. If the password is missing or too short, it shows an error instead of your data.

## Food log

In Claude Code, inside this folder, just say what you ate:

> log: oatmeal and coffee at 8, pasta and 2 glasses of wine at 9:30pm

The repo's `log-food` skill ([.claude/skills/log-food](.claude/skills/log-food/SKILL.md)) does the logging:
- It saves each meal to the `food_log` table, with tags such as `alcohol`, `caffeine`, `high_carb` or `large_meal`.
- It works out `late_meal` (eaten within 3 h of falling asleep) and `late_caffeine` from the times.

**Seeing the patterns:** after 3–4 weeks of logging, ask *"what food affects my recovery?"*. Claude runs [`sql/food_effects.sql`](sql/food_effects.sql), which compares the next morning's resting HR, sleep, deep sleep, body battery, breathing rate and HRV on evenings with each tag against logged evenings without it. It also flags tags that mostly fall on hard training days, because training raises resting HR too.

**In the morning briefing:** last evening's food appears there, and on Sundays the briefing adds the clearest food pattern so far.

**HRV support:** HRV needs a watch with Garmin's HRV Status feature (for example Forerunner 255 or newer, Fenix 7, Venu 2 and later). Other watches skip it, and overnight breathing rate stands in.

## Your training plan

[`plan/plan.json`](plan/plan.json) is an example 12-week block for raising VO2 max: easy volume, one or two hard sessions a week, and a lighter week every fourth week. Edit the weeks to suit you, or ask Claude to write a plan from your data. Each week has these fields:

| field | meaning |
|---|---|
| `mi_target` | running miles for the week |
| `intervals` | Tuesday's interval session |
| `hard_target` | number of hard sessions (15+ min in zones 4–5) |
| `long_run_min_target` | long run length in minutes |
| `easy_pct_target` | share of training time in zones 1–2 |
| `notes` | anything else, such as a threshold session |

## Layout

```
sync_garmin.py            Garmin → Supabase sync
config.example.json       copy to config.json (git-ignored)
plan/plan.json            weekly targets
supabase/schema.sql       tables
sql/                      dashboard and briefing queries (read-only)
templates/                dashboard page, briefing charts, briefing prompt
scripts/render.py         fills templates → build/ (git-ignored)
scripts/build_web.py      builds the website in web/public
web/                      standalone dashboard for Vercel
scripts/install_schedule.sh   daily launchd job
```

## Good to know

- **Unofficial access:** this uses [python-garminconnect](https://github.com/cyberjunky/python-garminconnect), an unofficial library that logs in as you. Garmin can change its login at any time, which breaks the library until it's updated, and automated access may conflict with Garmin's terms. Use it at your own risk.
- **Keep your Supabase secret key private.** It goes only in `.env`. The tables have row level security on with no policies, so the public key can't read them.
- **Not medical advice:** the briefing gives general training guidance only.

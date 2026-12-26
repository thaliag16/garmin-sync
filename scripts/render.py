"""Fill the templates with your settings.

Reads config.json and your plan file, and writes everything Claude uses into build/:
  build/briefing_data.sql     the morning briefing's data query
  build/briefing.html         the morning briefing's chart template
  build/briefing_prompt.md    the scheduled task's instructions
  build/food_effects.sql      food tags vs next-morning recovery
  build/plan.json             plan weeks with dates (upload to the dashboard)
  build/dashboard/*.json      dashboard documents for a Claude "Data" artifact

Run it again whenever you change config.json or the plan.
"""
import datetime as dt
import json
import pathlib
import re
import sys

from layout import assemble, check_weeks

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"


def fail(msg):
    sys.exit(f"render: {msg}")


def load_config():
    path = ROOT / "config.json"
    if not path.exists():
        fail("config.json not found. Copy config.example.json to config.json and fill it in.")
    cfg = json.loads(path.read_text())
    for key in ("supabase_project_id", "timezone", "plan_start", "vo2_goal"):
        if not cfg.get(key) or str(cfg[key]).startswith("your-"):
            fail(f"set {key} in config.json")
    return cfg


def fill(text, values, name):
    for key, val in values.items():
        text = text.replace("{{" + key + "}}", str(val))
    left = sorted(set(re.findall(r"\{\{[A-Z_]+\}\}", text)))
    if left:
        fail(f"{name} still has {', '.join(left)}")
    return text


def main():
    cfg = load_config()
    plan = json.loads((ROOT / cfg.get("plan_file", "plan/plan.json")).read_text())
    weeks = check_weeks(plan["weeks"])
    start = dt.date.fromisoformat(cfg["plan_start"])
    if start.weekday() != 0:
        fail(f"plan_start {start} is a {start:%A}; it must be a Monday")
    end = start + dt.timedelta(days=7 * len(weeks) - 1)
    zones = cfg.get("hr_zones", {})
    goal = cfg["vo2_goal"]

    def label(d, year=False):
        return f"{d:%A}, {d:%b} {d.day}" + (f", {d.year}" if year else "")

    rows = []
    for i, w in enumerate(weeks):
        ws = start + dt.timedelta(days=7 * i)
        rows.append({"week": i + 1, "start": ws.isoformat(), **w})
    plan_lines = "\n".join(
        f"  - {r['week']} ({ws:%b} {ws.day}): {r['mi_target']} mi, intervals: {r['intervals']}, "
        f"long run {r['long_run_min_target']} min" + (f", {r['notes']}" if r.get("notes") else "")
        for r in rows for ws in [dt.date.fromisoformat(r["start"])])

    url = cfg.get("dashboard_url", "")
    pace = cfg.get("interval_pace", "")
    if "/km" in pace:
        fail("interval_pace in config.json is per km. Give it per mile, for example 7:15–7:40/mile")
    values = {
        "TITLE": cfg.get("title") or f"VO2 max {goal} training dashboard",
        "VO2_GOAL": goal,
        "PROJECT_ID": cfg["supabase_project_id"],
        "TIMEZONE": cfg["timezone"],
        "PLAN_START": start.isoformat(),
        "PLAN_START_LABEL": label(start),
        "PLAN_END_LABEL": f"{end:%b} {end.day}, {end.year}",
        "PLAN_WEEKS": len(weeks),
        "PLAN_LAST_OFFSET": 7 * (len(weeks) - 1),
        "MI_TARGETS": ",".join(str(w["mi_target"]) for w in weeks),
        "HARD_TARGETS": ",".join(str(w["hard_target"]) for w in weeks),
        "PLAN_LINES": plan_lines,
        "HR_EASY": zones.get("easy", "120-140"),
        "HR_THRESHOLD": zones.get("threshold", "160-175"),
        "HR_VO2MAX": zones.get("vo2max", "178+"),
        "INTERVAL_PACE_LINE": f" Interval pace is about {pace}." if pace else "",
        "DASHBOARD_URL": url or "https://claude.ai",
        "DASHBOARD_LINE": f"\nEnd with: Full dashboard: {url}\n" if url else "",
        "SYNC_TIME": cfg.get("sync_time", "07:00"),
        "FOOD_WINDOW_DAYS": int(cfg.get("food_window_days", 90)),
        "BUILD_DIR": str(BUILD),
    }

    (BUILD / "dashboard").mkdir(parents=True, exist_ok=True)
    t = ROOT / "templates"
    (BUILD / "briefing_data.sql").write_text(fill((ROOT / "sql/briefing_data.sql").read_text(), values, "briefing_data.sql"))
    (BUILD / "briefing.html").write_text(fill((t / "briefing.html").read_text(), values, "briefing.html"))
    (BUILD / "briefing_prompt.md").write_text(fill((t / "briefing_prompt.md").read_text(), values, "briefing_prompt.md"))
    (BUILD / "food_effects.sql").write_text(fill((ROOT / "sql/food_effects.sql").read_text(), values, "food_effects.sql"))
    (BUILD / "plan.json").write_text(json.dumps(rows, indent=1) + "\n")

    d = BUILD / "dashboard"
    (d / "meta.json").write_text(json.dumps({"title": values["TITLE"]}))
    meta = json.loads((ROOT / "sql/dashboard_datasets.json").read_text())
    for key, info in meta.items():
        sql = fill((ROOT / f"sql/dashboard_{key}.sql").read_text(), values, f"dashboard_{key}.sql")
        (d / f"ds_{key}.json").write_text(json.dumps({
            "title": info["title"], "description": info["description"], "langs": {"query": "sql"},
            "source": {"kind": "call", "connector": "Supabase", "tool": "execute_sql",
                       "args": {"project_id": cfg["supabase_project_id"], "query": sql}}}))
    style, page, scripts = assemble()
    page = f'{style}<div class="v-site">\n{page.replace(chr(34) + "#/", chr(34) + "#d-")}</div>\n'
    page += scripts + "<script>\n" + (t / "artifact_nav.js").read_text() + "</script>\n"
    page = fill(page.replace("{{TITLE}}", "VO2 max"), values, "dashboard")
    (d / "index.json").write_text(json.dumps({"text": page.replace('href="#d-"', 'href="#d-overview"')}))

    print(f"Rendered into {BUILD}: plan {start} to {end} ({len(weeks)} weeks), goal VO2 max {goal}.")


if __name__ == "__main__":
    main()

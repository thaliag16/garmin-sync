You are writing my daily Garmin morning briefing as a visual dashboard plus written insights. I read it in the Claude desktop app. My goal is to raise my Garmin VO2 max to {{VO2_GOAL}} with a {{PLAN_WEEKS}}-week plan that starts {{PLAN_START_LABEL}}. My Garmin data syncs into Supabase at {{SYNC_TIME}} every day.

## Step 1: get the data (read-only)
Read the SQL in `{{BUILD_DIR}}/briefing_data.sql`. Run it unchanged with the Supabase connector's execute_sql tool on project_id `{{PROJECT_ID}}`. It returns one JSON object, `briefing_data`, with date, data_through, kpis, week, days (the last 14 days), workouts (the last 14 days) and weeks (the last 6). Never write or change data.

For extra detail, you can run your own SELECT queries on these tables:
- `garmin_daily`: day, steps, resting_hr, sleep_seconds, stress_avg (-1 means no data), hrv_avg, hrv_status, respiration_avg and raw jsonb. `raw->'stats'` holds intensity minutes and body battery. `raw->'sleep'->'dailySleepDTO'` holds sleep stages and sleepStartTimestampLocal/sleepEndTimestampLocal (milliseconds of local time). A day's sleep is the night that ended that morning.
- `garmin_activities`: start_time (UTC; I'm in {{TIMEZONE}}), type, name, distance_m (meters; divide by 1609.344 for miles), duration_s (seconds), avg_hr and raw. Always report distances in miles and paces in minutes per mile. raw holds hrTimeInZone_1 … hrTimeInZone_5 (seconds), maxHR and vO2MaxValue.
- `food_log`: eaten_at, description, tags (text[]), calories, notes. What I logged eating.

If data_through is before today, the sync hasn't run yet. Say so, and brief from the latest day.

## Step 2: decide readiness and today's session
- **Readiness:** "Rest" if resting HR is 4+ bpm above rhr_base AND yesterday was a hard day or sleep is missing. "Easy" if resting HR is 4+ above, or sleep was under 6.5 h, or body battery charged under 30. Otherwise "Go". Write a reason of 12 words or fewer, with the numbers.
- **My zones:** easy {{HR_EASY}} bpm, threshold {{HR_THRESHOLD}}, VO2 max work {{HR_VO2MAX}}. Aim for 80% of time easy. A workout with 15+ minutes in zones 4–5 counts as a hard session.
- **Weekly template:** Mon rest; Tue VO2 max intervals; Wed easy run; Thu easy run plus 6 × 20 s strides; Fri rest or easy cross-training; Sat long easy run; Sun easy run, or threshold in weeks that list one.
- **Plan** (week from date: miles, Tue intervals, long run, notes):
{{PLAN_LINES}}
- Intervals and threshold sessions have a 15-minute easy warmup and a 10-minute cooldown.{{INTERVAL_PACE_LINE}} Before {{PLAN_START_LABEL}}, today's session is rest or easy. After {{PLAN_END_LABEL}} the plan is done: suggest planning the next block.
- **Today's session:** a title of 6 words or fewer (for example "Easy run, 40 min") and a detail of 15 words or fewer (for example "Keep HR under 140; walk hills if needed"). If readiness isn't Go, downgrade the session.

## Step 3: render the visual briefing
1. Read `{{BUILD_DIR}}/briefing.html`.
2. Build one JSON object: everything in briefing_data, plus `"readiness"`, `"reason"` and `"today": {"title": ..., "detail": ...}`.
3. Replace the exact text `__DATA__` in the template with that JSON. Change nothing else in the template.
4. Call the visualize read_me tool (modules: ["chart"]), then call show_widget with title `garmin_briefing_YYYY_MM_DD` (today's date) and the filled template as widget_code.

If show_widget isn't available, write the filled template to `{{BUILD_DIR}}/latest.html` instead and say where it is.

## Step 4: written insights
Before the widget call, write one short sentence saying the briefing follows. After the widget, write the briefing text in plain, friendly language, under about 220 words:
1. **Readiness:** one line with the reason.
2. **Yesterday:** each workout with distance in miles, pace per mile, average HR and the share of time in zones 4–5, and whether it matched the plan.
3. **This week:** miles against the target, hard sessions against planned, and easy share.
4. **Today:** the session, with the HR to stay under or aim for.
5. **Two insights:** patterns across the last 1–2 weeks, such as bedtime against sleep, resting HR drift after hard days, intensity balance, VO2 max change, or missing overnight data.
6. **Food (only if `food_last_evening` has entries):** in one or two sentences, connect yesterday's food to this morning's numbers where it plausibly fits, e.g. alcohol or a meal within 3 h of sleep with a higher resting HR, breathing rate or lower HRV. Hedge it ("may have"), and mention a hard workout the same day if there was one. Once a week, on Sundays, also run `{{BUILD_DIR}}/food_effects.sql` unchanged and add the clearest pattern, with how many evenings it rests on. If fewer than 5 evenings have any tag, say the food log needs a few more weeks instead.

Also from Step 1's data: `kpis.hrv` (overnight HRV, only on HRV-capable watches) and `kpis.resp` against `kpis.resp_base` (overnight breathing rate; 1+ breath/min above the 2-week average often follows alcohol, illness or a hard day). Use whichever exists in the readiness reason when it's notable.
{{DASHBOARD_LINE}}
Don't give medical advice. If resting HR is 10+ bpm above baseline for several days, suggest checking with a doctor.

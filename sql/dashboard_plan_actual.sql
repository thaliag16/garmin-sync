with wk as (select generate_series(date '{{PLAN_START}}', date '{{PLAN_START}}' + {{PLAN_LAST_OFFSET}}, interval '7 days')::date as start),
a as (select date_trunc('week', (start_time at time zone '{{TIMEZONE}}')::date)::date wk, type, distance_m, duration_s, avg_hr,
  coalesce((raw->>'hrTimeInZone_1')::numeric,0)+coalesce((raw->>'hrTimeInZone_2')::numeric,0) easy_s,
  coalesce((raw->>'hrTimeInZone_3')::numeric,0) z3_s,
  coalesce((raw->>'hrTimeInZone_4')::numeric,0)+coalesce((raw->>'hrTimeInZone_5')::numeric,0) hard_s
  from garmin_activities where start_time >= timestamp '{{PLAN_START}}' at time zone '{{TIMEZONE}}'),
r as (select wk.start,
  round((coalesce(sum(a.distance_m) filter (where a.type like '%running%'),0)/1609.344)::numeric,1)::float run_mi,
  count(*) filter (where a.type like '%running%')::int runs,
  coalesce(round((max(a.duration_s) filter (where a.type like '%running%')/60.0)::numeric),0)::int longest_run_min,
  count(*) filter (where a.avg_hr > 120 and a.hard_s >= 900)::int hard_sessions,
  round(100*sum(a.easy_s) filter (where a.avg_hr > 120) / nullif(sum(a.easy_s+a.z3_s+a.hard_s) filter (where a.avg_hr > 120),0))::int easy_pct
  from wk left join a on a.wk = wk.start group by wk.start),
h as (select date_trunc('week', day)::date wk, round(avg(resting_hr))::int avg_rhr from garmin_daily where day >= date '{{PLAN_START}}' and resting_hr is not null group by 1)
select to_char(r.start,'YYYY-MM-DD') as start, r.run_mi, r.runs, r.longest_run_min, r.hard_sessions, r.easy_pct, h.avg_rhr
from r left join h on h.wk = r.start order by r.start;
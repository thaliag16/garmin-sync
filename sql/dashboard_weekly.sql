with w as (select date_trunc('week', day)::date wk, sum(coalesce((raw->'stats'->>'moderateIntensityMinutes')::int,0) + 2*coalesce((raw->'stats'->>'vigorousIntensityMinutes')::int,0)) intensity_min
  from garmin_daily where day >= current_date - 84 and steps > 1000 group by 1),
r as (select date_trunc('week', (start_time at time zone '{{TIMEZONE}}')::date)::date wk,
  round((sum(case when type like '%running%' then distance_m else 0 end)/1609.344)::numeric,1)::float run_mi,
  round(sum(coalesce((raw->>'hrTimeInZone_1')::numeric,0)+coalesce((raw->>'hrTimeInZone_2')::numeric,0))/60)::int easy_min,
  round(sum(coalesce((raw->>'hrTimeInZone_3')::numeric,0))/60)::int z3_min,
  round(sum(coalesce((raw->>'hrTimeInZone_4')::numeric,0)+coalesce((raw->>'hrTimeInZone_5')::numeric,0))/60)::int hard_min,
  count(*)::int sessions
  from garmin_activities where start_time >= now() - interval '84 days' and avg_hr > 120 group by 1)
select to_char(w.wk,'YYYY-MM-DD') as week, w.intensity_min::int, coalesce(r.run_mi,0) run_mi, coalesce(r.easy_min,0) easy_min, coalesce(r.z3_min,0) z3_min, coalesce(r.hard_min,0) hard_min, coalesce(r.sessions,0) sessions
from w left join r using (wk) order by w.wk;
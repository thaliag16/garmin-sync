with d as (select * from garmin_daily where steps > 1000 and day >= current_date - 14),
a as (select * from garmin_activities where start_time >= now() - interval '28 days'),
z as (select sum(coalesce((raw->>'hrTimeInZone_1')::numeric,0)+coalesce((raw->>'hrTimeInZone_2')::numeric,0)) easy,
  sum(coalesce((raw->>'hrTimeInZone_3')::numeric,0)) mid,
  sum(coalesce((raw->>'hrTimeInZone_4')::numeric,0)+coalesce((raw->>'hrTimeInZone_5')::numeric,0)) hard
  from a where avg_hr > 120)
select
 (select round(avg(steps))::int from d) avg_steps_14d,
 (select round(avg(sleep_seconds)/3600.0,1)::float from d where sleep_seconds is not null) avg_sleep_h_14d,
 (select count(*)::int from d where sleep_seconds is not null) sleep_nights_14d,
 (select percentile_disc(0.5) within group (order by resting_hr) from d) rhr_baseline,
 (select resting_hr from garmin_daily where resting_hr is not null order by day desc limit 1) rhr_latest,
 (select (raw->>'vO2MaxValue')::float from garmin_activities where raw->>'vO2MaxValue' is not null order by start_time desc limit 1) vo2_latest,
 (select round((sum(distance_m)/1609.344)::numeric,1)::float from a where type like '%running%') run_mi_28d,
 (select count(*)::int from a where type like '%running%') runs_28d,
 round(100*easy/nullif(easy+mid+hard,0))::int easy_pct_28d,
 round(100*hard/nullif(easy+mid+hard,0))::int hard_pct_28d,
 round((easy+mid+hard)/60)::int cardio_min_28d
from z;
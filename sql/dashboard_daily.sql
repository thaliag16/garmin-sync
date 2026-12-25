select to_char(g.day,'YYYY-MM-DD') as date, g.steps, g.resting_hr, nullif(g.stress_avg,-1) stress,
 round(g.sleep_seconds/3600.0,1)::float sleep_h,
 round(((g.raw->'sleep'->'dailySleepDTO'->>'deepSleepSeconds')::numeric)/3600,2)::float deep_h,
 round(((g.raw->'sleep'->'dailySleepDTO'->>'lightSleepSeconds')::numeric)/3600,2)::float light_h,
 round(((g.raw->'sleep'->'dailySleepDTO'->>'remSleepSeconds')::numeric)/3600,2)::float rem_h,
 (g.raw->'stats'->>'bodyBatteryChargedValue')::int bb_charged,
 coalesce((g.raw->'stats'->>'moderateIntensityMinutes')::int,0) + 2*coalesce((g.raw->'stats'->>'vigorousIntensityMinutes')::int,0) intensity_min,
 coalesce((g.raw->'stats'->>'vigorousIntensityMinutes')::int,0) >= 30 hard_day
from garmin_daily g where g.day >= current_date - 60 and g.steps > 1000 order by g.day;
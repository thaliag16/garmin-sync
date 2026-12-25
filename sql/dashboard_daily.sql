select to_char(g.day,'YYYY-MM-DD') as date, g.steps, g.resting_hr, case when g.day < t.today then nullif(g.stress_avg,-1) end stress,
 round(g.sleep_seconds/3600.0,1)::float sleep_h,
 round(((g.raw->'sleep'->'dailySleepDTO'->>'deepSleepSeconds')::numeric)/3600,2)::float deep_h,
 round(((g.raw->'sleep'->'dailySleepDTO'->>'lightSleepSeconds')::numeric)/3600,2)::float light_h,
 round(((g.raw->'sleep'->'dailySleepDTO'->>'remSleepSeconds')::numeric)/3600,2)::float rem_h,
 (g.raw->'stats'->>'bodyBatteryChargedValue')::int bb_charged,
 coalesce((g.raw->'stats'->>'moderateIntensityMinutes')::int,0) + 2*coalesce((g.raw->'stats'->>'vigorousIntensityMinutes')::int,0) intensity_min,
 coalesce((g.raw->'stats'->>'vigorousIntensityMinutes')::int,0) >= 30 hard_day,
 (g.raw->'stats'->>'bodyBatteryHighestValue')::int bb_high, (g.raw->'stats'->>'bodyBatteryLowestValue')::int bb_low,
 (g.raw->'stats'->>'minHeartRate')::int hr_low, (g.raw->'stats'->>'maxHeartRate')::int hr_high,
 round(g.respiration_avg::numeric,1)::float resp, g.hrv_avg hrv,
 round(b.bed,2)::float bed,
 round(b.bed + ((g.raw->'sleep'->'dailySleepDTO'->>'sleepEndTimestampLocal')::numeric - (g.raw->'sleep'->'dailySleepDTO'->>'sleepStartTimestampLocal')::numeric)/3600000,2)::float wake
from garmin_daily g
cross join (select (now() at time zone '{{TIMEZONE}}')::date today) t
-- Hours count on past midnight: 23.5 is 11:30 pm, 25 is 1 am. Garmin's local timestamps read as UTC.
cross join lateral (select case when h < 12 then h + 24 else h end bed from (select ((g.raw->'sleep'->'dailySleepDTO'->>'sleepStartTimestampLocal')::numeric/3600000) % 24 h) x) b
where g.day >= current_date - 60
 -- Today counts as soon as last night's sleep or resting HR is in, before there are many steps.
 and (g.steps > 1000 or (g.day = t.today and (g.sleep_seconds is not null or g.resting_hr is not null)))
order by g.day;
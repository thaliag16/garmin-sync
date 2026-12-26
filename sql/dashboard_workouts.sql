select to_char((start_time at time zone '{{TIMEZONE}}')::date,'YYYY-MM-DD') date, activity_id::text id, type, name,
 round((distance_m/1609.344)::numeric,1)::float mi, round((duration_s/60.0)::numeric)::int minutes,
 case when distance_m > 0 and type like '%running%' then to_char(make_interval(secs => round(duration_s/(distance_m/1609.344))), 'FMMI:SS') end pace_per_mi,
 avg_hr, (raw->>'maxHR')::numeric::int max_hr, (raw->>'vO2MaxValue')::float vo2,
 round(coalesce((raw->>'hrTimeInZone_1')::numeric,0)/60,1)::float z1, round(coalesce((raw->>'hrTimeInZone_2')::numeric,0)/60,1)::float z2,
 round(coalesce((raw->>'hrTimeInZone_3')::numeric,0)/60,1)::float z3, round(coalesce((raw->>'hrTimeInZone_4')::numeric,0)/60,1)::float z4,
 round(coalesce((raw->>'hrTimeInZone_5')::numeric,0)/60,1)::float z5,
 case when type like '%running%' and avg_hr > 0 and duration_s > 0 then round((distance_m/(duration_s/60.0*avg_hr))::numeric,3)::float end m_per_beat
from garmin_activities where start_time >= now() - interval '90 days' order by start_time;
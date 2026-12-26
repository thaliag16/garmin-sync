with p as (select (now() at time zone '{{TIMEZONE}}')::date td, date '{{PLAN_START}}' ps,
  array[{{MI_TARGETS}}] mit, array[{{HARD_TARGETS}}] hdt),
cal as (select gs::date dt from p, generate_series(p.td - 13, p.td, interval '1 day') gs),
dd as (select c.dt, g.steps, g.resting_hr, g.sleep_seconds, g.raw from cal c left join garmin_daily g on g.day = c.dt),
base as (select percentile_disc(0.5) within group (order by g.resting_hr) b from garmin_daily g, p where g.day > p.td - 14 and g.steps > 1000 and g.resting_hr is not null),
lastd as (select g.* from garmin_daily g order by (g.steps > 1000) desc nulls last, g.day desc limit 1),
cur as (select g.* from garmin_daily g, p where g.day = p.td),
yest as (select g.* from garmin_daily g, p where g.day = p.td - 1),
act as (select (a.start_time at time zone '{{TIMEZONE}}')::date dt, a.*,
  coalesce((a.raw->>'hrTimeInZone_1')::numeric,0) z1s, coalesce((a.raw->>'hrTimeInZone_2')::numeric,0) z2s, coalesce((a.raw->>'hrTimeInZone_3')::numeric,0) z3s,
  coalesce((a.raw->>'hrTimeInZone_4')::numeric,0) z4s, coalesce((a.raw->>'hrTimeInZone_5')::numeric,0) z5s
  from garmin_activities a, p where a.start_time >= (p.td - 48)::timestamp at time zone '{{TIMEZONE}}'),
wk as (select p.td, date_trunc('week', p.td)::date ws, case when p.td >= p.ps then (p.td - p.ps)/7 + 1 end n from p),
wsum as (select round((coalesce(sum(distance_m) filter (where type like '%running%'),0)/1609.344)::numeric,1)::float mi_done,
  count(*) filter (where avg_hr > 120 and z4s + z5s >= 900)::int hard_done,
  round(100 * sum(z1s+z2s) filter (where avg_hr > 120) / nullif(sum(z1s+z2s+z3s+z4s+z5s) filter (where avg_hr > 120),0))::int easy_pct
  from act, wk where act.dt >= wk.ws and act.dt <= wk.td),
weeks as (select gs::date ws from wk, generate_series(wk.ws - 35, wk.ws, interval '7 days') gs)
select json_build_object(
 'date', to_char((select td from p),'YYYY-MM-DD'),
 'data_through', to_char((select day from lastd),'YYYY-MM-DD'),
 'kpis', json_build_object(
   'rhr', coalesce((select resting_hr from cur), (select resting_hr from lastd)),
   'rhr_base', (select b from base),
   'sleep_h', round((select sleep_seconds from cur)/3600.0,1),
   'deep_h', round(((select raw->'sleep'->'dailySleepDTO'->>'deepSleepSeconds' from cur)::numeric)/3600,1),
   'bb_charge', (select (raw->'stats'->>'bodyBatteryChargedValue')::int from cur),
   'hrv', (select hrv_avg from cur), 'hrv_status', (select hrv_status from cur),
   'resp', (select respiration_avg from cur),
   'resp_base', (select round(avg(g.respiration_avg)::numeric,1) from garmin_daily g, p where g.day > p.td - 14 and g.day < p.td),
   'steps', (select steps from yest),
   'vo2', (select (raw->>'vO2MaxValue')::float from garmin_activities where raw->>'vO2MaxValue' is not null order by start_time desc limit 1)),
 'food_last_evening', (select json_agg(json_build_object('time', to_char(eaten_at at time zone '{{TIMEZONE}}','HH24:MI'), 'what', description, 'tags', tags) order by eaten_at)
     from food_log, p where (eaten_at at time zone '{{TIMEZONE}}')::date = p.td - 1),
 'week', (select case when wk.n between 1 and {{PLAN_WEEKS}} then json_build_object('n', wk.n, 'mi_target', p.mit[wk.n], 'hard_target', p.hdt[wk.n],
     'mi_done', wsum.mi_done, 'hard_done', wsum.hard_done, 'easy_pct', wsum.easy_pct) end from wk, p, wsum),
 'days', (select json_agg(json_build_object('date', to_char(dt,'YYYY-MM-DD'),
     'steps', case when steps > 1000 then steps end, 'rhr', resting_hr,
     'hard', coalesce((raw->'stats'->>'vigorousIntensityMinutes')::int,0) >= 30,
     'deep', round(((raw->'sleep'->'dailySleepDTO'->>'deepSleepSeconds')::numeric)/3600,2),
     'light', round(((raw->'sleep'->'dailySleepDTO'->>'lightSleepSeconds')::numeric)/3600,2),
     'rem', round(((raw->'sleep'->'dailySleepDTO'->>'remSleepSeconds')::numeric)/3600,2)) order by dt) from dd),
 'workouts', (select coalesce(json_agg(json_build_object(
     'label', to_char(dt,'Mon FMDD') || ' ' || replace(type,'_',' ') || case when distance_m > 0 then ' ' || round((distance_m/1609.344)::numeric,1) || ' mi' else '' end,
     'z1', round(z1s/60,1), 'z2', round(z2s/60,1), 'z3', round(z3s/60,1), 'z4', round(z4s/60,1), 'z5', round(z5s/60,1)) order by start_time),'[]'::json)
     from act, p where act.dt > p.td - 14 and z1s+z2s+z3s+z4s+z5s >= 300),
 'weeks', (select json_agg(json_build_object('label', 'Wk ' || to_char(w.ws,'Mon FMDD'),
     'mi', (select round((coalesce(sum(distance_m),0)/1609.344)::numeric,1) from act where type like '%running%' and date_trunc('week', act.dt)::date = w.ws),
     'target', case when w.ws >= p.ps and (w.ws - p.ps)/7 + 1 <= {{PLAN_WEEKS}} then p.mit[(w.ws - p.ps)/7 + 1] end) order by w.ws) from weeks w, p)
) as briefing_data;

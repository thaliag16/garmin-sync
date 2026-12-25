-- How each food tag relates to the NEXT morning's recovery.
-- An "evening" is a local calendar day with at least one food_log entry; its effects are read from the
-- garmin_daily row of the following day (the night that ended that morning). Days with nothing logged are
-- left out, so unlogged days don't count as "without".
-- Derived tags: late_meal (anything eaten within 3 h of falling asleep, or after 21:00 if no sleep data),
-- late_caffeine (caffeine at or after 14:00). hard_day counts evenings after 30+ vigorous minutes, since
-- hard training also raises next-day resting HR: weigh any tag that overlaps it heavily with care.
with f as (select (eaten_at at time zone '{{TIMEZONE}}') t, tags from food_log
           where eaten_at >= now() - interval '{{FOOD_WINDOW_DAYS}} days'),
ev as (select t::date d, array_agg(distinct tg) filter (where tg is not null) tags, max(t) last_t,
          bool_or('caffeine' = any(tags) and t::time >= '14:00') late_caffeine
       from f left join lateral unnest(f.tags) tg on true group by 1),
n as (select ev.*, cur.raw cur_raw, nx.resting_hr rhr, nx.hrv_avg hrv, nx.respiration_avg resp,
         round(nx.sleep_seconds/3600.0,2) sleep_h,
         round(((nx.raw->'sleep'->'dailySleepDTO'->>'deepSleepSeconds')::numeric)/3600,2) deep_h,
         (nx.raw->'stats'->>'bodyBatteryChargedValue')::int bb_charge,
         to_timestamp(((nx.raw->'sleep'->'dailySleepDTO'->>'sleepStartTimestampLocal')::numeric)/1000) at time zone 'UTC' sleep_start,
         coalesce((cur.raw->'stats'->>'vigorousIntensityMinutes')::int,0) >= 30 hard_day
      from ev left join garmin_daily nx on nx.day = ev.d + 1 left join garmin_daily cur on cur.day = ev.d),
x as (select *, tags
        || case when (sleep_start is not null and last_t >= sleep_start - interval '3 hours')
                  or (sleep_start is null and last_t::time >= '21:00') then array['late_meal'] else '{}' end
        || case when late_caffeine then array['late_caffeine'] else '{}' end
        || case when hard_day then array['hard_day'] else '{}' end all_tags from n),
t as (select distinct unnest(all_tags) tag from x)
select t.tag,
  count(*) filter (where t.tag = any(x.all_tags)) n_with, count(*) filter (where not t.tag = any(x.all_tags)) n_without,
  round(avg(rhr) filter (where t.tag = any(all_tags)),1) rhr_with,      round(avg(rhr) filter (where not t.tag = any(all_tags)),1) rhr_without,
  round(avg(sleep_h) filter (where t.tag = any(all_tags)),2) sleep_h_with, round(avg(sleep_h) filter (where not t.tag = any(all_tags)),2) sleep_h_without,
  round(avg(deep_h) filter (where t.tag = any(all_tags)),2) deep_h_with,   round(avg(deep_h) filter (where not t.tag = any(all_tags)),2) deep_h_without,
  round(avg(bb_charge) filter (where t.tag = any(all_tags)),1) bb_with,    round(avg(bb_charge) filter (where not t.tag = any(all_tags)),1) bb_without,
  round(avg(resp) filter (where t.tag = any(all_tags))::numeric,1) resp_with, round(avg(resp) filter (where not t.tag = any(all_tags))::numeric,1) resp_without,
  round(avg(hrv) filter (where t.tag = any(all_tags)),1) hrv_with,         round(avg(hrv) filter (where not t.tag = any(all_tags)),1) hrv_without,
  count(*) filter (where t.tag = any(all_tags) and hard_day) n_with_also_hard
from t cross join x group by t.tag order by n_with desc, t.tag;

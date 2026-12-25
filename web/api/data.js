// Serves the deployer's own Garmin data, read-only, behind a password.
//
//   No environment variables set -> {mode: "demo"}: the page shows made-up sample data.
//   All three set                -> data only with the right password.
//   Anything in between          -> an error. Real data is never served without a password.
import {createHash, timingSafeEqual} from 'node:crypto';
import {addDays, compute, monday} from '../public/compute.js';
import {SETTINGS} from '../public/settings.js';

const hash = (s) => createHash('sha256').update(s).digest();

async function rows(base, key, path) {
  const headers = {apikey: key};
  if (!key.startsWith('sb_')) headers.Authorization = `Bearer ${key}`; // legacy service_role keys
  const res = await fetch(`${base.replace(/\/+$/, '')}/rest/v1/${path}`, {headers});
  if (!res.ok) throw new Error(`Supabase answered ${res.status}`);
  return res.json();
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const {SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, DASHBOARD_PASSWORD: password} = process.env;
  if (req.method !== 'GET') return res.status(405).json({error: 'Method not allowed'});
  if (!url && !key && !password) return res.status(200).json({mode: 'demo'});
  if (!url || !key || !password || password.length < 16) {
    return res.status(500).json({error: 'Setup is incomplete: set SUPABASE_URL, SUPABASE_SECRET_KEY and a DASHBOARD_PASSWORD of at least 16 characters, then redeploy.'});
  }
  const given = String(req.headers.authorization || '').replace(/^Bearer /, '');
  let ok = false;
  try { ok = timingSafeEqual(hash(decodeURIComponent(given)), hash(password)); } catch { /* malformed header */ }
  if (!ok) return res.status(401).json({error: 'Password needed'});

  try {
    const tz = SETTINGS.timezone;
    const local = (t) => new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(t);
    const today = local(new Date());
    const from = [addDays(monday(today), -77), addDays(today, -90)].sort()[0];
    const dto = 'raw->sleep->dailySleepDTO->>', stats = 'raw->stats->>';
    const [d, a] = await Promise.all([
      rows(url, key, `garmin_daily?select=day,steps,resting_hr,stress_avg,sleep_seconds,deep:${dto}deepSleepSeconds,light:${dto}lightSleepSeconds,rem:${dto}remSleepSeconds,bb_high:${stats}bodyBatteryHighestValue,bb_low:${stats}bodyBatteryLowestValue,hr_low:${stats}minHeartRate,hr_high:${stats}maxHeartRate,resp:respiration_avg,hrv:hrv_avg,bed:${dto}sleepStartTimestampLocal,wake:${dto}sleepEndTimestampLocal,mod:${stats}moderateIntensityMinutes,vig:${stats}vigorousIntensityMinutes&day=gte.${addDays(today, -84)}&order=day`),
      rows(url, key, `garmin_activities?select=activity_id,start_time,type,name,distance_m,duration_s,avg_hr,max_hr:raw->>maxHR,vo2:raw->>vO2MaxValue,z1:raw->>hrTimeInZone_1,z2:raw->>hrTimeInZone_2,z3:raw->>hrTimeInZone_3,z4:raw->>hrTimeInZone_4,z5:raw->>hrTimeInZone_5&start_time=gte.${from}&order=start_time`)
    ]);
    const h = (s, dg) => (s == null ? null : +(s / 3600).toFixed(dg));
    const num = (v) => (v == null ? null : +v);
    // Garmin's local timestamps read as UTC. Hours count on past midnight: 23.5 is 11:30 pm, 25 is 1 am.
    const bed = (r) => { if (r.bed == null) return null; const t = (+r.bed / 36e5) % 24; return t < 12 ? t + 24 : t; };
    const daily = d.map((r) => ({
      date: r.day, steps: r.steps, resting_hr: r.resting_hr, stress: r.stress_avg === -1 ? null : r.stress_avg,
      sleep_h: h(r.sleep_seconds, 1), deep_h: h(r.deep, 2), light_h: h(r.light, 2), rem_h: h(r.rem, 2),
      intensity_min: (+r.mod || 0) + 2 * (+r.vig || 0), hard_day: (+r.vig || 0) >= 30,
      bb_high: num(r.bb_high), bb_low: num(r.bb_low), hr_low: num(r.hr_low), hr_high: num(r.hr_high), resp: num(r.resp), hrv: num(r.hrv),
      bed: bed(r), wake: r.bed == null || r.wake == null ? null : bed(r) + (r.wake - r.bed) / 36e5
    }));
    const min = (s) => (+s || 0) / 60;
    const workouts = a.filter((r) => r.start_time).map((r) => {
      const km = (r.distance_m || 0) / 1000, sec = km > 0 && /running/.test(r.type || '') ? Math.round(r.duration_s / km) : null;
      return {
        date: local(new Date(r.start_time)), id: String(r.activity_id), type: r.type, name: r.name,
        km, minutes: (r.duration_s || 0) / 60,
        pace_per_km: sec == null ? null : `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`,
        avg_hr: r.avg_hr, max_hr: r.max_hr == null ? null : Math.round(+r.max_hr), vo2: r.vo2 == null ? null : +r.vo2,
        z1: min(r.z1), z2: min(r.z2), z3: min(r.z3), z4: min(r.z4), z5: min(r.z5)
      };
    });
    return res.status(200).json({mode: 'live', data: compute({daily, workouts, today, settings: SETTINGS})});
  } catch (e) {
    console.error(e.message);
    return res.status(502).json({error: 'Couldn’t read the data from Supabase. Check the project URL, the key and that the tables exist.'});
  }
}

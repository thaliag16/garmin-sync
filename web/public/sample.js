// Made-up data for the public demo. It is generated here, not taken from anyone's watch.
import {addDays, monday} from './compute.js';

function random(seed) { // mulberry32: same demo for everyone
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function sample(today) {
  const rnd = random(7), between = (a, b) => a + (b - a) * rnd();
  const plan_start = addDays(monday(today), -35), first = addDays(monday(today), -56);
  const daily = [], workouts = [];
  let yesterdayHard = false;
  for (let i = 0; addDays(first, i) <= today; i++) {
    const date = addDays(first, i), dow = i % 7, wk = Math.floor(i / 7), light = wk % 4 === 3 ? 0.75 : 1;
    const kind = {1: 'Intervals', 2: 'Easy run', 3: 'Easy run', 5: 'Long run', 6: 'Easy run'}[dow];
    const isHard = kind === 'Intervals';
    if (kind) {
      const minutes = Math.round((kind === 'Long run' ? 52 + wk * 4 : isHard ? 42 + wk : 30 + wk * 1.5) * light + between(-3, 3));
      const pace = (isHard ? 5.7 : 6.5) - wk * 0.05 + between(-0.1, 0.1);
      const mix = isHard ? [0.12, 0.3, 0.13, 0.27, 0.18] : [0.22, 0.62, 0.13, 0.03, 0];
      const z = mix.map((m) => Math.round(minutes * m * 10) / 10);
      const sec = Math.round(pace * 60);
      workouts.push({
        date, id: 'sample-' + i, type: 'running', name: kind, km: Math.round(minutes / pace * 10) / 10, minutes,
        pace_per_km: `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`,
        avg_hr: Math.round((isHard ? 158 : 136) + between(-4, 4)), max_hr: Math.round((isHard ? 184 : 154) + between(-4, 4)),
        vo2: Math.round(44 + wk * 0.45 + between(-0.3, 0.3)), z1: z[0], z2: z[1], z3: z[2], z4: z[3], z5: z[4]
      });
    }
    const sleep = between(6.6, 8.4) - (yesterdayHard ? 0.3 : 0), deep = sleep * between(0.15, 0.22), rem = sleep * between(0.19, 0.25);
    const r2 = (v) => Math.round(v * 100) / 100;
    daily.push({
      date, steps: Math.round((kind ? 11200 : 7600) + between(-1500, 2200)),
      resting_hr: Math.round(56 - wk * 0.4 + (yesterdayHard ? 3 : 0) + between(-1, 1)), stress: Math.round(between(22, 38)),
      sleep_h: Math.round(sleep * 10) / 10, deep_h: r2(deep), rem_h: r2(rem), light_h: r2(sleep - deep - rem),
      intensity_min: isHard ? 78 : kind ? 38 : 8, hard_day: isHard
    });
    yesterdayHard = isHard;
  }
  return {daily, workouts, plan_start};
}

// Turns normalized daily and workout rows into the datasets the dashboard draws.
// Used by both the sample data (in the browser) and api/data.js (on the server).
// Mirrors sql/dashboard_*.sql.
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const monday = (iso) => addDays(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7));
const sum = (a, f) => a.reduce((t, r) => t + (+f(r) || 0), 0);
const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;
const avg = (a, f) => (a.length ? sum(a, f) / a.length : null);
const isRun = (w) => /running/.test(w.type || '');
const easy = (w) => w.z1 + w.z2, hard = (w) => w.z4 + w.z5, zones = (w) => easy(w) + w.z3 + hard(w);
const pct = (a, b) => (b ? round(100 * a / b) : null);

export function compute({daily, workouts, today, settings}) {
  const worn = daily.filter((r) => r.steps > 1000);
  const d14 = worn.filter((r) => r.date >= addDays(today, -14));
  const slept = d14.filter((r) => r.sleep_h != null);
  const hrs = d14.map((r) => r.resting_hr).filter((v) => v != null).sort((a, b) => a - b);
  const a28 = workouts.filter((w) => w.date > addDays(today, -28));
  const cardio = a28.filter((w) => w.avg_hr > 120);
  const zt = sum(cardio, zones), runs = a28.filter(isRun);
  const summary = [{
    avg_steps_14d: d14.length ? round(avg(d14, (r) => r.steps)) : null,
    avg_sleep_h_14d: slept.length ? round(avg(slept, (r) => r.sleep_h), 1) : null,
    sleep_nights_14d: slept.length,
    rhr_baseline: hrs.length ? hrs[Math.ceil(hrs.length / 2) - 1] : null,
    rhr_latest: daily.filter((r) => r.resting_hr != null).at(-1)?.resting_hr ?? null,
    vo2_latest: workouts.filter((w) => w.vo2 != null).at(-1)?.vo2 ?? null,
    run_mi_28d: round(sum(runs, (w) => w.mi), 1),
    runs_28d: runs.length,
    easy_pct_28d: pct(sum(cardio, easy), zt),
    hard_pct_28d: pct(sum(cardio, hard), zt),
    cardio_min_28d: round(zt)
  }];

  const inWeek = (rows, wk) => rows.filter((r) => monday(r.date) === wk);
  const weekly = [...new Set(worn.map((r) => monday(r.date)))].sort().map((week) => {
    const c = inWeek(workouts, week).filter((w) => w.avg_hr > 120);
    return {
      week, intensity_min: sum(inWeek(worn, week), (r) => r.intensity_min),
      run_mi: round(sum(c.filter(isRun), (w) => w.mi), 1),
      easy_min: round(sum(c, easy)), z3_min: round(sum(c, (w) => w.z3)), hard_min: round(sum(c, hard)), sessions: c.length
    };
  });

  const plan = settings.weeks.map((w, i) => ({week: i + 1, start: addDays(settings.plan_start, 7 * i), ...w}));
  const plan_actual = plan.map(({start}) => {
    const w = inWeek(workouts, start), r = w.filter(isRun), c = w.filter((x) => x.avg_hr > 120);
    return {
      start, run_mi: round(sum(r, (x) => x.mi), 1), runs: r.length,
      longest_run_min: r.length ? round(Math.max(...r.map((x) => x.minutes))) : 0,
      hard_sessions: c.filter((x) => hard(x) >= 15).length,
      easy_pct: pct(sum(c, easy), sum(c, zones))
    };
  });
  // Totals above use full precision; only the per-workout rows are rounded for display.
  const shown = workouts.map((w) => ({...w, m_per_beat: isRun(w) && w.avg_hr && w.minutes ? round(w.mi * 1609.344 / (w.minutes * w.avg_hr), 3) : null, mi: round(w.mi, 1), minutes: round(w.minutes),
    z1: round(w.z1, 1), z2: round(w.z2, 1), z3: round(w.z3, 1), z4: round(w.z4, 1), z5: round(w.z5, 1)}));
  // Keep this morning's sleep and resting HR even before many steps, but not a stress average from a few hours.
  const days = daily.filter((r) => r.steps > 1000 || (r.date === today && (r.sleep_h != null || r.resting_hr != null)))
    .map((r) => (r.date === today ? {...r, stress: null} : r));
  return {summary, daily: days, workouts: shown, weekly, plan, plan_actual};
}

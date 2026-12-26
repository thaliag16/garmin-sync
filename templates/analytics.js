// The overview and the extra charts behind it. Uses the V helpers from the shared dashboard template.
(() => {
  const rows = (id) => { const d = dash.data(id); return d.status === 'ok' ? d.data || [] : []; };
  const nums = (a, k) => a.filter((r) => r[k] != null).map((r) => +r[k]);
  const mean = (a) => (a.length ? d3.mean(a) : null);
  const since = (a, n, skip = 0) => { const t = todayISO(), lo = addDays(t, -n - skip), hi = addDays(t, -skip); return a.filter((r) => r.date > lo && r.date <= hi); };
  const day = (iso) => V.F(V.P(iso));
  const isRun = (w) => /running/.test(w.type || '') && w.mi > 0;
  const isHard = (w) => w.z4 + w.z5 >= 15;
  const r1 = (v) => Math.round(v * 10) / 10;
  const signed = (v, unit = '') => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v) + unit);
  const versus = (v, unit, what) => (v === 0 ? 'Same as ' + what : `${signed(v, unit)} against ${what}`);
  const clock = (h) => { const m = Math.round(h * 60) % 1440, p = Math.floor(m / 60); return `${p % 12 || 12}:${String(m % 60).padStart(2, '0')} ${p < 12 ? 'am' : 'pm'}`; };
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
  const paceSec = (w) => { const p = String(w.pace_per_mi || '').split(':'); return p.length === 2 ? +p[0] * 60 + +p[1] : null; };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const link = (a, view) => { a.href = (window.VIEW_LINK || '#/') + view; a.dataset.go = view; };
  const C = dash.colors, GRAY = 'var(--cds-chart-muted)', PANEL = 'var(--color-panel)';
  const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], wd = (iso) => (V.P(iso).getUTCDay() + 6) % 7;
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.ceil(s.length / 2) - 1] : null; };

  // Least-squares slope per day. Null unless there are enough readings over enough time to mean something.
  function slope(pts) {
    if (pts.length < 6 || pts.at(-1).x - pts[0].x < 21) return null;
    const mx = d3.mean(pts, (p) => p.x), my = d3.mean(pts, (p) => p.y);
    return d3.sum(pts, (p) => (p.x - mx) * (p.y - my)) / d3.sum(pts, (p) => (p.x - mx) ** 2);
  }
  const vo2Points = () => rows('workouts').filter((w) => w.vo2 != null).map((w) => ({x: +V.P(w.date) / 864e5, y: +w.vo2}));
  // Resting HR the morning after a hard day, compared with all other days.
  function afterHard() {
    const d = rows('daily'), by = new Map(d.map((r) => [r.date, r])), a = [], b = [];
    for (const r of d) { if (r.resting_hr == null) continue; const p = by.get(addDays(r.date, -1)); if (p) (p.hard_day ? a : b).push(+r.resting_hr); }
    return a.length >= 3 && b.length >= 3 ? r1(mean(a) - mean(b)) : null;
  }
  function weeks() {
    const w = rows('workouts').filter(isRun);
    return rows('weekly').map(({week}) => { const r = w.filter((x) => x.date >= week && x.date < addDays(week, 7)); return {week, mi: r1(d3.sum(r, (x) => x.mi)), longest: d3.max(r, (x) => x.minutes) || 0, runs: r.length}; });
  }
  // Daniels & Gilbert: the race time whose oxygen cost matches this VO2 max.
  function raceSeconds(vo2, meters) {
    let lo = 5, hi = 600;
    for (let i = 0; i < 60; i++) {
      const t = (lo + hi) / 2, v = meters / t;
      const need = (-4.6 + 0.182258 * v + 0.000104 * v * v) / (0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t));
      if (need > vo2) lo = t; else hi = t;
    }
    return lo * 60;
  }
  window.raceSeconds = raceSeconds;

  // False while this part's own sources are loading or failed; V.status then shows that in place.
  const ready = (box) => V.status(box, box.dataset.source.split(' '));
  const say = (name, source, get) => txt(name, () => (dash.data(source).status === 'ok' ? get() : null));
  function kpis(name, get) {
    dash.draw(name, (box) => ready(box) && box.replaceChildren(...get().map(([label, value, unit, sub, cls]) => {
      const k = el('div', 'v-kpi'), n = el('div', 'v-kn', value == null ? '—' : value);
      if (value != null && unit) n.append((unit === '%' ? '' : ' ') + unit);
      if (cls) n.classList.add(cls);
      k.append(el('div', 'v-kl', label), n, el('div', 'v-ks', sub || ''));
      return k;
    })));
  }
  function chart(name, need, fn) {
    dash.draw(name, (box) => {
      if (!ready(box)) return;
      const data = need();
      if (!data.length) { box.replaceChildren(el('p', 'v-empty', 'No data for this yet.')); return; }
      fn(box, data);
    });
  }
  const hit = (f, x, data, key, tip) => f.svg.append('g').selectAll('rect').data(data).join('rect').attr('x', (r) => x(r[key])).attr('y', f.y0).attr('width', x.bandwidth()).attr('height', f.ih)
    .style('fill', 'transparent').on('mousemove', (ev, r) => V.show(f, ev, tip(r))).on('mouseleave', () => V.hide(f));

  // One line over time on real dates, so gaps in the data look like gaps.
  function line(box, data, o) {
    const f = V.frame(box, 200, o.label, {l: o.l || 34});
    const pts = data.map((r) => ({d: V.P(r.date), v: +r[o.key], r}));
    let [a, b] = d3.extent(pts, (p) => p.d);
    if (b - a < 7 * 864e5) { a = d3.utcDay.offset(a, -3); b = d3.utcDay.offset(b, 3); }
    const x = d3.scaleUtc().domain([a, b]).range([f.x0 + 6, f.x0 + f.iw - 6]);
    const vals = pts.map((p) => p.v).concat(o.ref ? [o.ref[0]] : []), pad = o.pad || 1;
    const y = d3.scaleLinear().domain([d3.min(vals) - pad, d3.max(vals) + pad]).nice().range([f.y1, f.y0]);
    V.yAxis(f, y, o.fmt, 4);
    f.svg.append('g').attr('class', 'v-axis').attr('transform', `translate(0,${f.y1})`)
      .call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(f.iw / 80))).tickSize(0).tickPadding(8).tickFormat(V.F)).call((g) => g.select('.domain').remove());
    f.svg.append('path').datum(pts).attr('d', d3.line().x((p) => x(p.d)).y((p) => y(p.v))).style('fill', 'none').style('stroke', C[0]).style('stroke-width', 2).style('stroke-linejoin', 'round');
    if (pts.length <= 40) f.svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (p) => x(p.d)).attr('cy', (p) => y(p.v)).attr('r', 4).style('fill', C[0]).style('stroke', PANEL).style('stroke-width', 2);
    if (o.ref) V.ref(f, y, o.ref[0], o.ref[1]);
    const cur = f.svg.append('circle').attr('r', 5).style('fill', C[0]).style('stroke', PANEL).style('stroke-width', 2).style('opacity', 0);
    f.svg.append('rect').attr('x', f.x0).attr('y', f.y0).attr('width', f.iw).attr('height', f.ih).style('fill', 'transparent')
      .on('mousemove', (ev) => { const p = d3.least(pts, (q) => Math.abs(x(q.d) - d3.pointer(ev)[0])); cur.attr('cx', x(p.d)).attr('cy', y(p.v)).style('opacity', 1); V.show(f, ev, o.tip(p.r)); })
      .on('mouseleave', () => { cur.style('opacity', 0); V.hide(f); });
  }
  const bars = (box, data, x, key, label, xFmt, tip, more) => V.stacked(box, data, {x, keys: [key], colors: [C[0]], label, xFmt, tip, ...more});
  // Floating bars from low to high, one per day.
  function range(box, data, o) {
    const f = V.frame(box, o.h || 220, o.label, {l: o.l || 34});
    const x = d3.scaleBand().domain(data.map((r) => r.date)).range([f.x0, f.x0 + f.iw]).padding(0.35);
    const y = d3.scaleLinear().domain(o.domain || [d3.min(data, (r) => +r[o.lo]), d3.max(data, (r) => +r[o.hi])]).range(o.flip ? [f.y0, f.y1] : [f.y1, f.y0]);
    if (!o.domain) y.nice();
    V.yAxis(f, y, o.fmt, 5);
    V.xBand(f, x, day);
    const bw = Math.min(14, x.bandwidth()), cx = (r) => x(r.date) + x.bandwidth() / 2;
    f.svg.append('g').selectAll('rect').data(data).join('rect').attr('x', (r) => cx(r) - bw / 2).attr('width', bw).attr('rx', Math.min(4, bw / 2))
      .attr('y', (r) => Math.min(y(r[o.lo]), y(r[o.hi]))).attr('height', (r) => Math.max(2, Math.abs(y(r[o.hi]) - y(r[o.lo])))).style('fill', C[0]).style('opacity', o.dot ? 0.4 : 1);
    if (o.dot) f.svg.append('g').selectAll('circle').data(data.filter((r) => r[o.dot] != null)).join('circle').attr('cx', cx).attr('cy', (r) => y(r[o.dot])).attr('r', 4).style('fill', C[0]).style('stroke', PANEL).style('stroke-width', 2);
    hit(f, x, data, 'date', o.tip);
  }
  const paceStep = (lo, hi) => (hi - lo > 150 ? 60 : hi - lo > 60 ? 30 : 15);
  function dots(box, data, o) {
    const f = V.frame(box, 220, o.label, {l: o.l || 40, b: 42});
    const ext = (k, p) => { const [a, b] = d3.extent(data, (r) => r[k]); return [a - p, b + p]; };
    const x = d3.scaleLinear().domain(ext('x', o.px)).nice().range([f.x0, f.x0 + f.iw]);
    // The y values are paces in seconds, so gridlines sit on whole, half or quarter minutes.
    const [lo, hi] = ext('y', o.py), step = paceStep(lo, hi);
    const y = d3.scaleLinear().domain([Math.floor(lo / step) * step, Math.ceil(hi / step) * step]).range([f.y1, f.y0]);
    f.svg.append('g').attr('class', 'v-axis').attr('transform', `translate(${f.x0},0)`).call(d3.axisLeft(y).tickValues(d3.range(y.domain()[0], y.domain()[1] + 1, step)).tickSize(-f.iw).tickPadding(6).tickFormat(o.yFmt)).call((g) => g.select('.domain').remove());
    f.svg.append('g').attr('class', 'v-axis').attr('transform', `translate(0,${f.y1})`).call(d3.axisBottom(x).ticks(5).tickSize(0).tickPadding(8)).call((g) => g.select('.domain').remove());
    f.svg.append('text').attr('class', 'v-reflabel').attr('x', f.x0 + f.iw).attr('y', f.h - 4).attr('text-anchor', 'end').text(o.xName);
    const g = f.svg.append('g');
    for (const r of data) {
      g.append('circle').attr('cx', x(r.x)).attr('cy', y(r.y)).attr('r', 5).style('fill', r.c).style('stroke', PANEL).style('stroke-width', 2);
      g.append('circle').attr('cx', x(r.x)).attr('cy', y(r.y)).attr('r', 12).style('fill', 'transparent').on('mousemove', (ev) => V.show(f, ev, r.tip)).on('mouseleave', () => V.hide(f));
    }
  }

  // ---- Overview
  const sleep14 = () => { const a = nums(since(rows('daily'), 14), 'sleep_h'); return a.length ? r1(mean(a)) : null; };
  function spark(box, vals) {
    if (vals.length < 2) return;
    const w = Math.max(120, box.clientWidth), h = 44;
    const x = d3.scaleLinear().domain([0, vals.length - 1]).range([4, w - 6]), y = d3.scaleLinear().domain(d3.extent(vals)).range([h - 6, 6]);
    if (d3.min(vals) === d3.max(vals)) y.domain([vals[0] - 1, vals[0] + 1]);
    const s = d3.select(box).append('svg').attr('width', w).attr('height', h).attr('aria-hidden', 'true');
    s.append('path').attr('d', d3.line().x((v, i) => x(i)).y((v) => y(v))(vals)).style('fill', 'none').style('stroke', C[0]).style('stroke-width', 2).style('stroke-linejoin', 'round');
    s.append('circle').attr('cx', x(vals.length - 1)).attr('cy', y(vals.at(-1))).attr('r', 4).style('fill', C[0]);
  }
  dash.draw('cards', (box) => {
    if (!ready(box)) return;
    const s = s0() || {}, g = g0() || {}, d = rows('daily'), wk = weeks(), bat = nums(d, 'bb_high'), str = mean(nums(since(d, 14), 'stress'));
    const cards = [
      ['vo2', 'VO2 max', s.vo2_latest == null ? null : fmtNum(s.vo2_latest, 1), '', g.vo2_gap == null ? 'No reading yet' : g.vo2_gap > 0 ? `${g.vo2_gap} below your goal of ${VO2_GOAL}` : `Goal of ${VO2_GOAL} reached`, vo2Points().map((p) => p.y)],
      ['heart', 'Heart rate', s.rhr_latest, 'bpm resting', g.rhr_change == null ? '' : versus(g.rhr_change, '', 'your 2-week median'), nums(d, 'resting_hr')],
      ['training', 'Training', fmtNum(s.run_mi_28d, 1), 'miles in 28 days', `${s.runs_28d} runs, ${s.easy_pct_28d ?? '—'}% easy`, wk.map((r) => r.mi)],
      ['sleep', 'Sleep', sleep14(), 'h a night', '2-week average', nums(d, 'sleep_h')],
      bat.length ? ['recovery', 'Recovery', bat.at(-1), 'peak Body Battery', str == null ? '' : `Average stress ${Math.round(str)}`, bat]
        : ['recovery', 'Recovery', str == null ? null : Math.round(str), 'average stress', '2-week average', nums(d, 'stress')]
    ];
    const sparks = [];
    box.replaceChildren();
    for (const [view, title, v, unit, sub, vals] of cards) {
      const a = el('a', 'v-tile'); link(a, view);
      const n = el('span', 'v-tile-n', v ?? '—'); if (v != null && unit) n.append(el('small', '', ' ' + unit));
      const sp = el('span', 'v-tile-s');
      a.append(el('span', 'v-tile-t', title), n, el('span', 'v-tile-d', sub), sp, el('span', 'v-tile-go', `Open ${title} →`));
      box.append(a); sparks.push([sp, vals]);
    }
    for (const [sp, vals] of sparks) spark(sp, vals); // after layout, so widths are final
  });

  const note = (ul, items) => ul.replaceChildren(...(items.length ? items : [['', '', 'Not enough data yet. This fills in as you sync.']]).map(([state, label, text, view]) => {
    const li = el('li');
    if (label) li.append(el('span', 'v-tag ' + state, label));
    const t = el('span', '', text + ' ');
    if (view) { const a = el('a', '', 'Look closer'); link(a, view); t.append(a); }
    li.append(t); return li;
  }));
  dash.draw('insights', (ul) => {
    if (!ready(ul)) return;
    const s = s0() || {}, g = g0() || {}, d = rows('daily'), out = [];
    const v = rows('workouts').filter((w) => w.vo2 != null), now = mean(nums(since(v, 28), 'vo2')), was = mean(nums(since(v, 28, 28), 'vo2'));
    if (now != null && was != null) { const c = r1(now - was); out.push([c > 0 ? 'good' : c < 0 ? 'warn' : '', c > 0 ? 'Up' : c < 0 ? 'Down' : 'Steady', `VO2 max averaged ${r1(now)} over the last 28 days, against ${r1(was)} in the 28 before.`, 'vo2']); }
    if (s.easy_pct_28d != null) out.push(s.easy_pct_28d >= 70 ? ['good', 'On track', `${s.easy_pct_28d}% of your cardio was easy. The usual target is about ${EASY_TARGET}%.`, 'training'] : ['warn', 'Watch', `Only ${s.easy_pct_28d}% of your cardio was easy. Slowing down on easy days gets you nearer the usual ${EASY_TARGET}%.`, 'training']);
    if (g.rhr_change != null) out.push(g.rhr_change >= RHR_ALERT ? ['warn', 'Watch', `Resting heart rate is ${g.rhr_change} bpm above your 2-week median. An easy or rest day fits.`, 'heart'] : ['good', 'Normal', 'Resting heart rate is in your usual range.', 'heart']);
    const ah = afterHard();
    if (ah != null && ah >= 1) out.push(['', 'Pattern', `Your resting heart rate runs ${ah} bpm higher the day after a hard workout.`, 'heart']);
    const sl = sleep14();
    if (sl != null) { const n = since(d, 14).filter((r) => r.sleep_h != null), sh = n.filter((r) => r.sleep_h < 7).length; out.push([sl >= 7 ? 'good' : 'warn', sl >= 7 ? 'On track' : 'Watch', `You averaged ${sl} h of sleep, with ${sh} of ${n.length} nights under 7 h.`, 'sleep']); }
    note(ul, out);
  });

  // ---- VO2 max
  kpis('kpi_vo2', () => {
    const p = vo2Points(), sl = slope(p), now = p.at(-1)?.y, gap = now == null ? null : VO2_GOAL - now, days = sl > 0 && gap > 0 ? gap / sl : null;
    const hard = rows('weekly').slice(-4), ah = mean(hard.map((r) => +r.hard_min));
    const when = gap != null && gap <= 0 ? 'Reached' : days == null || days > 365 ? null : d3.utcFormat('%b %Y')(new Date(Date.now() + days * 864e5));
    return [
      ['Latest reading', now, '', p.length ? `Best in this period: ${d3.max(p, (q) => q.y)}` : 'Needs an outdoor run with GPS'],
      ['Trend', sl == null ? null : signed(r1(sl * 28)), '', sl == null ? 'Needs 6 readings over 3 weeks' : 'Points per 4 weeks'],
      ['Goal date if the trend held', when, '', when && when !== 'Reached' ? 'Progress usually slows, so expect later' : when ? '' : sl == null ? 'Needs a longer history' : 'Not on the current trend'],
      ['Hard minutes a week', ah == null ? null : Math.round(ah), 'min', 'Zones 4–5, last 4 weeks']
    ];
  });
  dash.draw('races', (tb) => {
    const now = s0()?.vo2_latest, t = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s) % 60).padStart(2, '0')}` : mmss(Math.floor(s)));
    tb.replaceChildren(...[['5K', 5000], ['10K', 10000], ['Half marathon', 21097.5], ['Marathon', 42195]].map(([n, m]) => {
      const a = now == null ? null : raceSeconds(now, m), b = raceSeconds(VO2_GOAL, m), tr = el('tr');
      [n, a == null ? '—' : t(a), t(b), a == null || a <= b ? '—' : t(a - b)].forEach((c, i) => tr.append(el('td', i ? 'v-r' : '', c)));
      return tr;
    }));
  });
  chart('efficiency', () => rows('workouts').filter((w) => isRun(w) && !isHard(w) && w.m_per_beat != null).map((w) => ({...w, ft_per_beat: w.m_per_beat * 3.28084})), (b, d) => line(b, d, {key: 'ft_per_beat', label: 'Feet per heartbeat on easy runs', pad: 0.1, l: 40, fmt: d3.format('.2f'), tip: (r) => [day(r.date), r.name, `${r.ft_per_beat.toFixed(2)} ft per beat`, `${r.pace_per_mi} /mi at ${r.avg_hr} bpm`]}));
  const wkf = (w) => 'Wk ' + day(w);
  chart('hardweeks', () => rows('weekly'), (b, d) => bars(b, d, 'week', 'hard_min', 'Minutes in zones 4 to 5 per week', wkf, (r) => [wkf(r.week), `${r.hard_min} hard min`]));

  // ---- Heart rate
  say('lede_heart', 'daily', () => { const a = nums(rows('daily'), 'resting_hr'); if (a.length < 14) return 'Your resting heart rate, training zones and daily range.'; const c = r1(mean(a.slice(-7)) - mean(a.slice(0, 7))); return `Your resting heart rate averaged ${r1(mean(a.slice(-7)))} bpm over the last 7 readings, ${c === 0 ? 'the same as' : Math.abs(c) + ' bpm ' + (c < 0 ? 'lower' : 'higher') + ' than'} at the start of this period.`; });
  kpis('kpi_heart', () => {
    const s = s0() || {}, g = g0() || {}, w = rows('workouts'), ah = afterHard(), c = since(w, 28).filter((x) => x.avg_hr > 120), top = d3.greatest(w.filter((x) => x.max_hr != null), (x) => x.max_hr);
    const low = d3.least(rows('daily').filter((r) => r.resting_hr != null), (r) => r.resting_hr);
    return [
      ['Resting, latest', s.rhr_latest, 'bpm', g.rhr_change == null ? '' : versus(g.rhr_change, '', '2-week median'), g.rhr_change >= RHR_ALERT ? 'v-warn' : ''],
      ['Lowest resting', low?.resting_hr, 'bpm', low ? day(low.date) : ''],
      ['Day after hard training', ah == null ? null : signed(ah), 'bpm', ah == null ? 'Needs 3 hard days' : 'Resting, against other days'],
      ['Average in cardio', c.length ? Math.round(mean(nums(c, 'avg_hr'))) : null, 'bpm', 'Last 28 days'],
      ['Highest recorded', top?.max_hr, 'bpm', top ? `${top.name}, ${day(top.date)}` : '']
    ];
  });
  chart('zonesplit', () => { const c = since(rows('workouts'), 28).filter((w) => w.avg_hr > 120); return d3.sum(c, (w) => w.z1 + w.z2 + w.z3 + w.z4 + w.z5) ? [1, 2, 3, 4, 5].map((z) => ({z, min: d3.sum(c, (w) => w['z' + z])})) : []; }, (box, d) => {
    const names = ['Warm-up', 'Easy', 'Moderate', 'Hard', 'Maximum'], tot = d3.sum(d, (r) => r.min), f = V.frame(box, 220, 'Minutes in each heart rate zone', {l: 96, r: 96, t: 4, b: 4});
    const y = d3.scaleBand().domain(d.map((r) => r.z)).range([f.y0, f.y1]).padding(0.4), x = d3.scaleLinear().domain([0, d3.max(d, (r) => r.min)]).range([0, f.iw]);
    for (const r of d) {
      const my = y(r.z) + y.bandwidth() / 2 + 4;
      f.svg.append('path').attr('d', V.hbarPath(f.x0, y(r.z), Math.max(2, x(r.min)), y.bandwidth())).style('fill', C[0]).style('opacity', r.z / 5);
      f.svg.append('text').attr('class', 'v-reflabel').attr('x', f.x0 - 8).attr('y', my).attr('text-anchor', 'end').text(`Z${r.z} ${names[r.z - 1]}`);
      f.svg.append('text').attr('class', 'v-reflabel').attr('x', f.x0 + Math.max(2, x(r.min)) + 6).attr('y', my).text(`${Math.round(r.min)} min · ${Math.round(100 * r.min / tot)}%`);
    }
  });
  chart('hrrange', () => since(rows('daily'), 28).filter((r) => r.hr_low != null && r.hr_high != null), (b, d) => range(b, d, {lo: 'hr_low', hi: 'hr_high', dot: 'resting_hr', label: 'Lowest and highest heart rate per day', tip: (r) => [day(r.date), `Highest ${r.hr_high} bpm`, `Resting ${r.resting_hr ?? '—'} bpm`, `Lowest ${r.hr_low} bpm`]}));
  const byDay = (key, min) => { const d = rows('daily').filter((r) => r[key] != null); return d.length < min ? [] : WD.map((name, i) => { const a = nums(d.filter((r) => wd(r.date) === i), key); return {name, v: mean(a), n: a.length}; }); };
  chart('rhrweekday', () => byDay('resting_hr', 14), (box, d) => {
    const all = mean(nums(rows('daily'), 'resting_hr')); d = d.map((r) => ({...r, c: r.v == null ? 0 : r1(r.v - all)}));
    const f = V.frame(box, 200, 'Resting heart rate by weekday against the average', {l: 34}), m = Math.max(1, d3.max(d, (r) => Math.abs(r.c)));
    const x = d3.scaleBand().domain(WD).range([f.x0, f.x0 + f.iw]).padding(0.3), y = d3.scaleLinear().domain([-m, m]).nice().range([f.y1, f.y0]), bw = Math.min(24, x.bandwidth());
    V.yAxis(f, y, (v) => (v > 0 ? '+' + v : v < 0 ? '−' + -v : '0'), 4); V.xBand(f, x, (v) => v);
    f.svg.append('g').selectAll('rect').data(d).join('rect').attr('x', (r) => x(r.name) + (x.bandwidth() - bw) / 2).attr('width', bw).attr('rx', 3).attr('y', (r) => Math.min(y(0), y(r.c))).attr('height', (r) => Math.abs(y(r.c) - y(0))).style('fill', C[0]);
    f.svg.append('line').attr('x1', f.x0).attr('x2', f.x0 + f.iw).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--cds-chart-reference)');
    hit(f, x, d, 'name', (r) => [r.name, r.v == null ? 'No data' : `${r1(r.v)} bpm average`, `${signed(r.c)} bpm`, `${r.n} days`]);
  });
  chart('pacehr', () => { const cut = addDays(todayISO(), -28); return rows('workouts').filter((w) => isRun(w) && w.avg_hr && paceSec(w)).map((w) => ({x: +w.avg_hr, y: paceSec(w), c: w.date > cut ? C[0] : GRAY, tip: [day(w.date), w.name, `${w.pace_per_mi} /mi`, `${w.avg_hr} bpm`]})); },
    (b, d) => dots(b, d, {label: 'Pace against average heart rate for each run', px: 3, py: 8, yFmt: mmss, xName: 'Average heart rate (bpm)'}));

  // ---- Training
  say('lede_training', 'summary', () => { const s = s0(); return s ? `${s.runs_28d} runs and ${fmtNum(s.run_mi_28d, 1)} miles in the last 28 days, with ${s.easy_pct_28d ?? '—'}% of cardio time easy.` : ''; });
  kpis('kpi_training', () => {
    const s = s0() || {}, w = rows('workouts').filter(isRun), last7 = d3.sum(since(w, 7), (x) => x.mi), norm = d3.sum(since(w, 28, 7), (x) => x.mi) / 4, ch = norm ? Math.round(100 * (last7 / norm - 1)) : null, far = d3.greatest(w, (x) => x.mi);
    return [
      ['Last 7 days', r1(last7), 'mi', ch == null ? '' : versus(ch, '%', 'the 4 weeks before')],
      ['Last 28 days', fmtNum(s.run_mi_28d, 1), 'mi', `${s.runs_28d} runs`],
      ['Easy share', s.easy_pct_28d, '%', `Hard: ${s.hard_pct_28d ?? '—'}% · 28 days`],
      ['Longest run', far?.mi, 'mi', far ? `${far.minutes} min, ${day(far.date)}` : ''],
      ['Steps', fmtNum(s.avg_steps_14d), '', 'Daily average, 2 weeks']
    ];
  });
  chart('weekmi', weeks, (b, d) => bars(b, d, 'week', 'mi', 'Running miles per week', wkf, (r) => [wkf(r.week), `${r.mi} mi`, `${r.runs} runs`]));
  chart('longest', weeks, (b, d) => bars(b, d, 'week', 'longest', 'Longest run per week in minutes', wkf, (r) => [wkf(r.week), `Longest run ${r.longest} min`]));
  chart('pace', () => rows('workouts').filter((w) => isRun(w) && paceSec(w)), (box, d) => {
    const f = V.frame(box, 200, 'Pace of each run over time', {l: 40});
    let [a, b] = d3.extent(d, (r) => V.P(r.date)); if (b - a < 7 * 864e5) { a = d3.utcDay.offset(a, -3); b = d3.utcDay.offset(b, 3); }
    const x = d3.scaleUtc().domain([a, b]).range([f.x0 + 6, f.x0 + f.iw - 6]), y = d3.scaleLinear().domain([d3.max(d, paceSec) + 10, d3.min(d, paceSec) - 10]).range([f.y1, f.y0]);
    const [lo, hi] = d3.extent(y.domain()), step = paceStep(lo, hi);
    f.svg.append('g').attr('class', 'v-axis').attr('transform', `translate(${f.x0},0)`).call(d3.axisLeft(y).tickValues(d3.range(Math.ceil(lo / step) * step, hi, step)).tickSize(-f.iw).tickPadding(6).tickFormat(mmss)).call((g) => g.select('.domain').remove());
    f.svg.append('g').attr('class', 'v-axis').attr('transform', `translate(0,${f.y1})`).call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(f.iw / 80))).tickSize(0).tickPadding(8).tickFormat(V.F)).call((g) => g.select('.domain').remove());
    f.svg.append('g').selectAll('circle').data(d).join('circle').attr('cx', (r) => x(V.P(r.date))).attr('cy', (r) => y(paceSec(r))).attr('r', 5).style('fill', (r) => C[isHard(r) ? 1 : 0]).style('stroke', PANEL).style('stroke-width', 2)
      .on('mousemove', (ev, r) => V.show(f, ev, [day(r.date), r.name, `${r.pace_per_mi} /mi`, `${r.mi} mi`])).on('mouseleave', () => V.hide(f));
  });

  // ---- Sleep
  const nights = () => rows('daily').filter((r) => r.sleep_h != null), timed = () => nights().filter((r) => r.bed != null && r.wake != null);
  say('lede_sleep', 'daily', () => { const n = since(nights(), 14); return n.length ? `You slept ${r1(mean(nums(n, 'sleep_h')))} hours a night over the last 2 weeks, from ${n.length} nights with data.` : 'No recent nights with data. Wear the watch overnight to fill this in.'; });
  kpis('kpi_sleep', () => {
    const n = since(nights(), 14), prev = mean(nums(since(nights(), 14, 14), 'sleep_h')), a = mean(nums(n, 'sleep_h')), tot = d3.sum(n, (r) => r.sleep_h), t = since(timed(), 14), bed = nums(t, 'bed');
    const share = (k) => (tot ? Math.round(100 * d3.sum(n, (r) => r[k]) / tot) : null);
    return [
      ['Average night', a == null ? null : r1(a), 'h', a == null || prev == null ? '2 weeks' : versus(r1(a - prev), ' h', 'the 2 weeks before')],
      ['Nights of 7 h or more', n.length ? `${n.filter((r) => r.sleep_h >= 7).length} of ${n.length}` : null, '', '2 weeks'],
      ['Deep sleep', share('deep_h'), '%', 'Share of the night'],
      ['REM sleep', share('rem_h'), '%', 'Share of the night'],
      ['Usual time asleep', bed.length ? clock(median(bed)) : null, '', bed.length > 2 ? `Varies by about ${Math.round(d3.deviation(bed) * 60)} min` : '']
    ];
  });
  chart('sleephours', nights, (b, d) => bars(b, d, 'date', 'sleep_h', 'Hours slept per night', day, (r) => [day(r.date), `${r.sleep_h} h`, r.bed != null ? `${clock(r.bed)} – ${clock(r.wake)}` : ''], {ref: [7, '7 h'], max: Math.max(9, d3.max(d, (r) => r.sleep_h))}));
  chart('schedule', () => timed().slice(-28), (b, d) => range(b, d, {lo: 'bed', hi: 'wake', h: 200, l: 62, flip: true, label: 'Time asleep and time awake per night', fmt: clock, domain: [Math.floor(d3.min(d, (r) => r.bed)), Math.ceil(d3.max(d, (r) => r.wake))], tip: (r) => [day(r.date), `Asleep ${clock(r.bed)}`, `Awake ${clock(r.wake)}`, `${r.sleep_h} h slept`]}));
  chart('sleepweekday', () => byDay('sleep_h', 7), (b, d) => bars(b, d, 'name', 'v', 'Average hours of sleep by weekday', (v) => v, (r) => [r.name, r.v == null ? 'No data' : `${r1(r.v)} h average`, `${r.n} nights`]));
  chart('sleeprhr', () => nights().filter((r) => r.resting_hr != null).map((r) => ({x: +r.sleep_h, y: +r.resting_hr, c: C[0], tip: [day(r.date), `${r.sleep_h} h slept`, `Resting HR ${r.resting_hr} bpm`]})), (b, d) => dots(b, d, {label: 'Hours slept against resting heart rate', px: 0.3, py: 1, l: 34, xName: 'Hours slept'}));

  // ---- Recovery
  dash.draw('signals', (ul) => {
    if (!ready(ul)) return;
    const d = rows('daily'), out = [];
    // [column, name, unit, how far from normal is worth a look, which direction is worse]
    for (const [k, name, unit, tol, worse] of [['resting_hr', 'Resting heart rate', ' bpm', RHR_ALERT, 1], ['sleep_h', 'Sleep', ' h', 1, -1], ['stress', 'Average stress', '', 8, 1], ['bb_high', 'Peak Body Battery', '', 15, -1], ['resp', 'Breathing rate', ' a minute', 2, 1], ['hrv', 'Heart rate variability', ' ms', 10, -1]]) {
      const a = d.filter((r) => r[k] != null), r = a.at(-1); if (!r) continue;
      const base = a.filter((q) => q.date < r.date && q.date >= addDays(r.date, -14)); if (base.length < 4) continue;
      const m = r1(median(nums(base, k))), off = (r[k] - m) * worse >= tol;
      out.push([off ? 'warn' : 'good', off ? 'Watch' : 'Normal', `${name} ${r1(r[k])}${unit} on ${day(r.date)}. Your usual is ${m}${unit}.`]);
    }
    note(ul, out);
  });
  kpis('kpi_recovery', () => {
    const d = rows('daily'), pair = (k, dg = 0) => { const a = mean(nums(since(d, 14), k)), b = mean(nums(since(d, 14, 14), k)), f = (v) => +v.toFixed(dg); return [a == null ? null : f(a), a == null || b == null ? '2-week average' : versus(f(f(a) - f(b)), '', 'the 2 weeks before')]; };
    const [hb, hbs] = pair('bb_high'), [st, sts] = pair('stress'), [re, res] = pair('resp', 1), [hr, hrs] = pair('resting_hr', 1), hard = since(d, 14).filter((r) => r.hard_day).length;
    return [['Peak Body Battery', hb, '', hbs], ['Stress', st, '', sts], ['Resting heart rate', hr, 'bpm', hrs], ['Breathing rate', re, '/min', res], ['Hard days', d.length ? hard : null, '', 'Last 2 weeks']];
  });
  chart('battery', () => since(rows('daily'), 28).filter((r) => r.bb_low != null && r.bb_high != null), (b, d) => range(b, d, {lo: 'bb_low', hi: 'bb_high', domain: [0, 100], label: 'Body Battery range per day', tip: (r) => [day(r.date), `Highest ${r.bb_high}`, `Lowest ${r.bb_low}`]}));
  for (const [name, key, label, unit, pad, dg] of [['stress', 'stress', 'Average stress per day', '', 3, 0], ['resp', 'resp', 'Breaths per minute asleep', ' a minute', 1, 1], ['hrv', 'hrv', 'Overnight heart rate variability', ' ms', 4, 0]])
    chart(name, () => rows('daily').filter((r) => r[key] != null), (b, d) => { const m = +mean(nums(d, key)).toFixed(dg); line(b, d, {key, label, pad, ref: [m, 'Average ' + m], tip: (r) => [day(r.date), r[key] + unit, r.hard_day ? 'Hard workout day' : '']}); });
})();

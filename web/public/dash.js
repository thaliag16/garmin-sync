// A small stand-in for the Claude artifact's `dash` object, so the same page runs on any website.
(() => {
  const data = {}, calcs = {}, draws = [];
  const run = () => { for (const [name, fn] of draws) document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => fn(el)); };
  window.dash = {
    colors: ['var(--c0)', 'var(--c1)', 'var(--c2)'],
    loader() {},
    calc(id, c) { calcs[id] = c; },
    draw(name, fn) { draws.push([name, fn]); },
    data: (id) => data[id] || {status: 'loading'},
    start(sets) {
      for (const [id, rows] of Object.entries(sets)) data[id] = {status: 'ok', data: rows};
      for (const [id, c] of Object.entries(calcs)) data[id] = {status: 'ok', data: c.fn(...c.inputs.map((i) => data[i].data))};
      run();
      let w = innerWidth, t;
      addEventListener('resize', () => { if (innerWidth === w) return; w = innerWidth; clearTimeout(t); t = setTimeout(run, 150); });
    }
  };
})();

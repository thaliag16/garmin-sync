// Switches dashboards inside the Claude artifact. The website does this in web/public/main.js.
window.VIEW_LINK = '#d-';
(() => {
  const views = [...document.querySelectorAll('[data-view]')];
  function open(name, moved) {
    const view = views.find((v) => v.dataset.view === name) || views[0];
    if (!view) return;
    for (const v of views) v.hidden = v !== view;
    for (const a of document.querySelectorAll('.v-nav a')) { if (a.dataset.go === view.dataset.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    if (!moved) return;
    dash.setLink(view.id);
    for (const h of [...view.querySelectorAll('h1')].slice(0, 1)) { h.tabIndex = -1; h.focus({preventScroll: true}); }
    for (const n of document.querySelectorAll('.v-nav')) n.scrollIntoView({block: 'start'});
  }
  for (const site of document.querySelectorAll('.v-site')) site.addEventListener('click', (e) => {
    const a = e.target.closest('[data-go]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    open(a.dataset.go, true);
  });
  const at = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  const start = at && at.closest('[data-view]');
  open(start ? start.dataset.view : '');
  // A PDF shows every dashboard, one after another.
  let was = null;
  addEventListener('beforeprint', () => { was = was || views.map((v) => v.hidden); for (const v of views) v.hidden = false; });
  addEventListener('afterprint', () => { if (was) views.forEach((v, i) => { v.hidden = was[i]; }); was = null; });
})();

import {compute} from './compute.js';
import {sample} from './sample.js';
import {SETTINGS} from './settings.js';

const $ = (id) => document.getElementById(id);
const site = $('site'), views = [...document.querySelectorAll('[data-view]')];

// #/heart opens the heart rate dashboard; anything unknown opens the overview.
function route(moved) {
  const want = location.hash.replace(/^#\/?/, ''), view = views.find((v) => v.dataset.view === want) || views[0];
  for (const v of views) v.hidden = v !== view;
  for (const a of document.querySelectorAll('.v-nav a')) a.toggleAttribute('aria-current', a.getAttribute('href') === '#/' + view.dataset.view);
  for (const a of document.querySelectorAll('.v-nav a[aria-current]')) a.setAttribute('aria-current', 'page');
  const h = view.querySelector('h1');
  document.title = `${view.dataset.view ? h.textContent : 'Overview'} · Garmin dashboard`;
  dash.redraw();
  if (moved === true) { scrollTo(0, 0); h.tabIndex = -1; h.focus({preventScroll: true}); }
}

function show(data, planStart) {
  $('gate').hidden = true;
  site.hidden = false;
  const d = new Date(planStart + 'T00:00:00Z');
  for (const el of document.querySelectorAll('.plan-start')) el.textContent = d.toLocaleDateString('en-US', {weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC'});
  dash.start(data);
  route();
  addEventListener('hashchange', () => route(true));
}

function demo() {
  const n = new Date(), today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  const s = sample(today);
  $('demo').hidden = false;
  show(compute({...s, today, settings: {...SETTINGS, plan_start: s.plan_start}}), s.plan_start);
}

function message(text, askPassword) {
  site.hidden = true;
  $('gate').hidden = false;
  $('gate-msg').textContent = text;
  $('gate-form').hidden = !askPassword;
  if (askPassword) $('pw').focus();
}

async function load(password) {
  let res, body;
  try {
    res = await fetch('/api/data', {headers: password ? {Authorization: 'Bearer ' + encodeURIComponent(password)} : {}, cache: 'no-store'});
    body = await res.json();
  } catch { return message('The dashboard couldn’t reach its server. Reload to try again.', false); }
  if (body.mode === 'demo') return demo();
  if (body.mode === 'live') return show(body.data, SETTINGS.plan_start);
  if (res.status === 401) return message(password ? 'That password didn’t match. Try again.' : 'This dashboard is private. Enter its password.', true);
  message(body.error || 'Something went wrong. Reload to try again.', false);
}

$('gate-form').addEventListener('submit', (e) => { e.preventDefault(); load($('pw').value); });
load();

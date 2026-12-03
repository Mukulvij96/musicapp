// The "Runs" tab: Strava totals, a 12-week distance chart and an activity table.
import * as strava from './strava.js?v=10';

const RUN_TYPES = new Set(['Run', 'TrailRun', 'VirtualRun']);
const WEEKS = 12;
let ui;
let units = 'metric';
let activities = [];
let filter = 'all';
let oldestEpoch = null;
let moreAvailable = true;

// ---------- formatting ----------
const isRun = (a) => RUN_TYPES.has(a.sport_type || a.type);
const typeLabel = (a) => (a.sport_type || a.type || 'Workout').replace(/([a-z])([A-Z])/g, '$1 $2');
const distUnit = () => (units === 'metric' ? 'km' : 'mi');
const toUnit = (m) => (units === 'metric' ? m / 1000 : m / 1609.344);
const dist = (m, digits = 2) => (m > 0 ? `${toUnit(m).toFixed(digits)} ${distUnit()}` : '—');
const elev = (m) => (m > 0 ? (units === 'metric' ? `${Math.round(m)} m` : `${Math.round(m * 3.28084)} ft`) : '—');
function dur(s) {
  s = Math.round(s || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}
function durWords(s) {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
function paceOrSpeed(a) {
  if (!a.distance || !a.moving_time) return '—';
  if (isRun(a) || /Walk|Hike/.test(a.sport_type || a.type)) {
    const secPer = a.moving_time / toUnit(a.distance);
    return `${dur(secPer)} /${distUnit()}`;
  }
  return `${(toUnit(a.distance) / (a.moving_time / 3600)).toFixed(1)} ${units === 'metric' ? 'km/h' : 'mph'}`;
}
const dateShort = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const weekday = (iso) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short' });

// ---------- entry ----------
export async function renderRuns(view, live, helpers) {
  ui = helpers;
  if (!strava.isConfigured()) return renderSetup(view);
  if (!strava.isConnected()) return renderConnect(view);

  view.innerHTML = `<div class="page">
    <div class="home-head">
      <div class="home-kicker">Powered by Strava</div>
      <h1>Your <em class="accent">runs</em></h1>
    </div>
    <div id="r-totals">${ui.loading()}</div>
    <div id="r-chart"></div>
    <div id="r-table"></div>
  </div>`;

  const me = await strava.sapi('/athlete');
  if (!live()) return;
  units = me.measurement_preference === 'feet' ? 'imperial' : 'metric';
  $('.page h1', view).innerHTML = `${ui.esc(me.firstname || 'Your')}’s <em class="accent">runs</em>`;

  const after = Math.floor(Date.now() / 1000) - WEEKS * 7 * 86400;
  const [stats, recent] = await Promise.all([
    strava.sapi(`/athletes/${me.id}/stats`).catch(() => null),
    loadSince(after),
  ]);
  if (!live()) return;
  activities = recent;
  oldestEpoch = activities.length ? Math.floor(new Date(activities[activities.length - 1].start_date).getTime() / 1000) : after;
  moreAvailable = true;

  $('#r-totals', view).innerHTML = totalsHtml(stats, activities);
  $('#r-chart', view).innerHTML = chartHtml(activities);
  bindChart(view);
  renderTable(view);
}

const $ = (sel, root = document) => root.querySelector(sel);

async function loadSince(after) {
  const all = [];
  for (let page = 1; page <= 4; page++) {
    const batch = await strava.sapi('/athlete/activities', { after, per_page: 100, page });
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all.sort((a, b) => new Date(b.start_date) - new Date(a.start_date));
}

// ---------- totals ----------
function totalsHtml(stats, acts) {
  const block = (label, t, color) =>
    t
      ? `<div class="stat ${color}"><div class="stat-label">${label}</div>
          <div class="stat-value">${toUnit(t.distance).toFixed(t.distance > 100000 ? 0 : 1)} ${distUnit()}</div>
          <div class="stat-sub">${t.count} run${t.count === 1 ? '' : 's'} · ${durWords(t.moving_time)} · ${elev(t.elevation_gain)} up</div></div>`
      : '';
  const runs = acts.filter(isRun);
  const longest = runs.reduce((b, a) => (a.distance > (b?.distance || 0) ? a : b), null);
  const fastest = runs
    .filter((a) => a.distance >= 3000 && a.moving_time)
    .reduce((b, a) => (!b || a.moving_time / a.distance < b.moving_time / b.distance ? a : b), null);
  const hl = [
    longest &&
      `<div class="stat c-paper"><div class="stat-label">Longest run · 12 wks</div><div class="stat-value">${dist(longest.distance, 1)}</div><div class="stat-sub">${ui.esc(longest.name)} · ${dateShort(longest.start_date)}</div></div>`,
    fastest &&
      `<div class="stat c-paper"><div class="stat-label">Best pace · 12 wks</div><div class="stat-value">${paceOrSpeed(fastest)}</div><div class="stat-sub">${dist(fastest.distance, 1)} · ${dateShort(fastest.start_date)} (runs of 3 km+)</div></div>`,
  ]
    .filter(Boolean)
    .join('');
  const totals = stats
    ? block('Last 4 weeks', stats.recent_run_totals, 'hero-stat') +
      block('This year', stats.ytd_run_totals, 'c-mustard') +
      block('All time', stats.all_run_totals, 'c-teal')
    : '';
  if (!totals && !hl) return '<div class="empty">No runs on Strava yet. Your next one will show up here.</div>';
  return `<section class="story runs-story"><div class="story-grid runs-grid">${totals}${hl}</div>
    <p class="story-note">Totals come from Strava. Longest run and best pace are worked out from your last 12 weeks of activities.</p></section>`;
}

// ---------- chart: weekly run distance ----------
function weekStart(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // Monday
  return x;
}

function chartHtml(acts) {
  const thisWeek = weekStart(new Date());
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const start = new Date(thisWeek);
    start.setDate(start.getDate() - (WEEKS - 1 - i) * 7);
    return { start, meters: 0, runs: 0, seconds: 0 };
  });
  for (const a of acts.filter(isRun)) {
    const ws = weekStart(new Date(a.start_date_local || a.start_date)).getTime();
    const w = weeks.find((x) => x.start.getTime() === ws);
    if (w) {
      w.meters += a.distance;
      w.runs += 1;
      w.seconds += a.moving_time;
    }
  }
  const max = Math.max(...weeks.map((w) => w.meters), 1);
  const nice = niceMax(toUnit(max));
  const best = weeks.reduce((b, w) => (w.meters > b.meters ? w : b), weeks[0]);
  const totalWeeks = weeks.filter((w) => w.runs).length;
  const avg = weeks.reduce((s, w) => s + w.meters, 0) / WEEKS;

  const bars = weeks
    .map((w, i) => {
      const h = (toUnit(w.meters) / nice) * 100;
      const label = `Week of ${dateShort(w.start)}: ${w.meters ? dist(w.meters, 1) : 'no runs'}${w.runs ? ` · ${w.runs} run${w.runs > 1 ? 's' : ''} · ${durWords(w.seconds)}` : ''}`;
      const showVal = w === best && w.meters > 0;
      return `<div class="wk${i === WEEKS - 1 ? ' now' : ''}" data-tip="${ui.esc(label)}" tabindex="0" aria-label="${ui.esc(label)}">
        <div class="wk-bar-area">${showVal ? `<span class="wk-val" style="bottom:calc(${h}% + 4px)">${toUnit(w.meters).toFixed(1)}</span>` : ''}
          <div class="wk-bar" style="height:${w.meters ? Math.max(h, 1.5) : 0}%"></div></div>
        <div class="wk-x">${i % 2 === (WEEKS - 1) % 2 ? dateShort(w.start) : ''}</div>
      </div>`;
    })
    .join('');
  const grid = [0.5, 1].map((f) => `<div class="wk-grid" style="bottom:${f * 100}%"><span>${(nice * f).toFixed(0)}</span></div>`).join('');

  return `<section class="section"><div class="section-head"><h2>Weekly running distance <span class="unit">(${distUnit()})</span></h2>
    <span class="see-all">Avg ${toUnit(avg).toFixed(1)} ${distUnit()}/week · ran in ${totalWeeks} of ${WEEKS} weeks</span></div>
    <div class="chart-card"><div class="wk-chart">${grid}${bars}</div><div class="chart-tip" id="chart-tip" hidden></div></div></section>`;
}

function niceMax(v) {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}

function bindChart(view) {
  const card = $('.chart-card', view);
  const tip = $('#chart-tip', view);
  if (!card) return;
  const show = (el) => {
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const x = Math.min(Math.max(r.left + r.width / 2 - c.left, 90), c.width - 90);
    tip.style.left = `${x}px`;
    card.querySelectorAll('.wk.hover').forEach((w) => w.classList.remove('hover'));
    el.classList.add('hover');
  };
  const hide = () => {
    tip.hidden = true;
    card.querySelectorAll('.wk.hover').forEach((w) => w.classList.remove('hover'));
  };
  card.querySelectorAll('.wk').forEach((el) => {
    el.addEventListener('mouseenter', () => show(el));
    el.addEventListener('focus', () => show(el));
    el.addEventListener('click', () => show(el));
  });
  card.addEventListener('mouseleave', hide);
}

// ---------- activity table ----------
function renderTable(view) {
  const box = $('#r-table', view);
  const shown = activities.filter((a) => (filter === 'all' ? true : filter === 'runs' ? isRun(a) : !isRun(a)));
  const chips = [
    ['all', 'All'],
    ['runs', 'Runs'],
    ['other', 'Workouts'],
  ]
    .map(([k, l]) => `<button class="chip${k === filter ? ' active' : ''}" data-filter="${k}">${l}</button>`)
    .join('');
  const rows = shown
    .map(
      (a) => `<tr>
        <td class="c-date"><span class="d1">${dateShort(a.start_date_local || a.start_date)}</span><span class="d2">${weekday(a.start_date_local || a.start_date)}</span></td>
        <td class="c-name"><div class="a-name">${ui.esc(a.name)}</div><div class="a-type"><span class="type-dot ${isRun(a) ? 'run' : ''}"></span>${ui.esc(typeLabel(a))}<span class="m-only"> · ${dateShort(a.start_date_local || a.start_date)} · ${dur(a.moving_time)}</span></div></td>
        <td class="num c-dist">${dist(a.distance)}</td>
        <td class="num hide-m">${dur(a.moving_time)}</td>
        <td class="num c-pace">${paceOrSpeed(a)}</td>
        <td class="num hide-m">${elev(a.total_elevation_gain)}</td>
        <td class="num hide-m">${a.has_heartrate && a.average_heartrate ? `${Math.round(a.average_heartrate)} bpm` : '—'}</td>
        <td class="c-link"><a href="https://www.strava.com/activities/${a.id}" target="_blank" rel="noopener">View on Strava</a></td>
      </tr>`,
    )
    .join('');
  box.innerHTML = `<section class="section"><div class="section-head"><h2>Activities</h2><div class="chips inline">${chips}</div></div>
    ${
      shown.length
        ? `<div class="table-wrap"><table class="runs-table">
        <thead><tr><th>Date</th><th>Activity</th><th class="num">Distance</th><th class="num">Time</th><th class="num">Pace / speed</th><th class="num hide-m">Elevation</th><th class="num hide-m">Avg HR</th><th></th></tr></thead>
        <tbody>${rows}</tbody></table></div>`
        : `<div class="empty">No ${filter === 'runs' ? 'runs' : filter === 'other' ? 'workouts' : 'activities'} in the last ${WEEKS} weeks.</div>`
    }
    <div id="r-more">${moreAvailable ? '<button class="btn ghost load-more">Load older activities</button>' : ''}</div>
    <p class="fineprint">Workouts from your iPhone or Apple Watch appear here once Strava has synced them from Apple Health.</p></section>`;

  box.querySelectorAll('[data-filter]').forEach((b) => {
    b.onclick = () => {
      filter = b.dataset.filter;
      renderTable(view);
    };
  });
  const more = box.querySelector('.load-more');
  if (more) {
    more.onclick = async () => {
      $('#r-more', box).innerHTML = ui.loading();
      try {
        const batch = await strava.sapi('/athlete/activities', { before: oldestEpoch, per_page: 50 });
        activities.push(...batch);
        if (batch.length) oldestEpoch = Math.floor(new Date(batch[batch.length - 1].start_date).getTime() / 1000);
        moreAvailable = batch.length === 50;
        renderTable(view);
      } catch (e) {
        $('#r-more', box).innerHTML = ui.errorBox(e);
      }
    };
  }
}

// ---------- setup & connect ----------
function renderConnect(view) {
  view.innerHTML = `<div class="setup">
    <h1>Bring in your <em class="accent">runs</em>.</h1>
    <p class="muted">Connect Strava to see your running totals, weekly distance and every workout, including the ones your iPhone or Apple Watch records.</p>
    <button class="btn primary wide" id="s-connect">Connect with Strava</button>
    <p class="fineprint">Vibe only asks to read your activities. You can disconnect any time in Settings.</p>
    <button class="btn ghost small" id="s-edit">Change Strava app details</button>
  </div>`;
  $('#s-connect').onclick = () => strava.connect();
  $('#s-edit').onclick = () => renderSetup(view, true);
}

function renderSetup(view, editing = false) {
  const cfg = strava.config();
  const host = location.hostname;
  view.innerHTML = `<div class="setup">
    <h1>Set up <em class="accent">Strava</em></h1>
    <p class="muted">A one-time setup, about ten minutes. Strava needs a secret key to log in, so it goes in a tiny free “login helper” instead of this public website.</p>
    <ol class="steps">
      <li><strong>Create a Strava API app.</strong> Open <a href="https://www.strava.com/settings/api" target="_blank" rel="noopener">strava.com/settings/api</a>.
        Any name works. For <em>Website</em> use this site’s address, and set <strong>Authorization Callback Domain</strong> to:
        <div class="copy-row"><code>${ui.esc(host)}</code></div>
        Keep the page open: you’ll need the <strong>Client ID</strong> and <strong>Client Secret</strong>.</li>
      <li><strong>Create the login helper</strong> on Cloudflare (free). Sign up at <a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noopener">dash.cloudflare.com</a>, then open
        <strong>Workers &amp; Pages → Create → Start with Hello World</strong>, name it <code>vibe-strava</code> and click <strong>Deploy</strong>.</li>
      <li>Click <strong>Edit code</strong>, replace everything with the code in
        <a href="https://github.com/Mukulvij96/musicapp/blob/main/strava-worker/worker.js" target="_blank" rel="noopener">strava-worker/worker.js</a>, and click <strong>Deploy</strong>.</li>
      <li>In the worker’s <strong>Settings → Variables and Secrets</strong>, add:
        <ul class="vars">
          <li><code>STRAVA_CLIENT_ID</code> (Text): your Client ID</li>
          <li><code>STRAVA_CLIENT_SECRET</code> (Secret): your Client Secret</li>
          <li><code>ALLOWED_ORIGINS</code> (Text): <code>${ui.esc(location.origin)}</code></li>
        </ul></li>
      <li>Copy the worker’s address (like <code>https://vibe-strava.yourname.workers.dev</code>) and fill in both boxes below.</li>
    </ol>
    <label class="field"><span>Strava Client ID</span><input id="sv-id" value="${ui.esc(cfg.clientId)}" placeholder="e.g. 123456" inputmode="numeric" autocomplete="off"></label>
    <label class="field"><span>Login helper address</span><input id="sv-url" value="${ui.esc(cfg.helperUrl)}" placeholder="https://vibe-strava.yourname.workers.dev" autocomplete="off" spellcheck="false"></label>
    <button class="btn primary wide" id="sv-save">Save and connect Strava</button>
    ${editing ? '<button class="btn ghost small" id="sv-back" style="margin-top:12px">Back</button>' : ''}
    <p class="fineprint">Tip: on iPhone, open the Strava app → Settings → Applications, Services, and Devices → Health, and allow Strava to read workouts. Your Workout app runs then sync to Strava automatically.</p>
  </div>`;
  $('#sv-save').onclick = async () => {
    const clientId = $('#sv-id').value.trim();
    const helperUrl = $('#sv-url').value.trim().replace(/\/+$/, '');
    if (!/^\d+$/.test(clientId)) return ui.toast('The Strava Client ID is a number, like 123456.');
    if (!/^https:\/\/[^ ]+$/.test(helperUrl)) return ui.toast('The helper address should start with https://');
    strava.saveConfig({ clientId, helperUrl });
    try {
      const r = await fetch(helperUrl);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `The helper answered with an error (${r.status}).`);
    } catch (e) {
      return ui.toast(e.message.startsWith('The helper') || e.message.startsWith('This website') ? e.message : 'Could not reach the helper. Check the address and ALLOWED_ORIGINS.');
    }
    strava.connect();
  };
  const back = $('#sv-back');
  if (back) back.onclick = () => renderConnect(view);
}

// The "Health" tab. Only shown inside the Vibe iPhone app: the native app reads
// Apple Health (HealthKit) and passes the data to this page through a small bridge.
//   page → app:  window.webkit.messageHandlers.vibe.postMessage({ type: 'health:request' | 'health:live' })
//   app → page:  window.vibeHealthReceive({ type: 'snapshot' | 'heartRate' | 'error', ... })

let ui;
let lastHr = null;
let ticker = null;

export const inApp = () => !!window.webkit?.messageHandlers?.vibe;
const post = (msg) => window.webkit.messageHandlers.vibe.postMessage(msg);

const km = (m) => (m > 0 ? `${(m / 1000).toFixed(2)} km` : '—');
function dur(s) {
  s = Math.round(s || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}
const dateShort = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const timeShort = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return dateShort(iso);
}

export function renderHealth(view, live, helpers) {
  ui = helpers;
  if (!inApp()) {
    view.innerHTML = `<div class="page narrow"><h1>Apple <em class="accent">Health</em></h1>
      <p class="empty">Health data is only available inside the Vibe iPhone app.</p></div>`;
    return;
  }
  view.innerHTML = `<div class="page">
    <div class="home-head"><div class="home-kicker">From Apple Health</div><h1>Your <em class="accent">body</em>, today</h1></div>
    <div id="hl-live"></div>
    <div id="hl-today">${ui.loading()}</div>
    <div id="hl-workouts"></div>
  </div>`;

  window.vibeHealthReceive = (msg) => {
    if (!live() || !msg) return;
    if (msg.type === 'error') {
      document.getElementById('hl-today').innerHTML = ui.errorBox(msg.message || 'Apple Health is not available.');
    } else if (msg.type === 'snapshot') {
      renderSnapshot(msg);
      if (msg.latestHeartRate && !lastHr) {
        lastHr = msg.latestHeartRate;
        renderLive();
      }
    } else if (msg.type === 'heartRate') {
      lastHr = msg;
      renderLive();
    }
  };
  post({ type: 'health:request', days: 30 });
  post({ type: 'health:live' });

  clearInterval(ticker);
  ticker = setInterval(() => {
    if (!live()) return clearInterval(ticker);
    renderLive();
  }, 15000);
  renderLive();
}

function renderLive() {
  const box = document.getElementById('hl-live');
  if (!box) return;
  if (!lastHr) {
    box.innerHTML = '';
    return;
  }
  const fresh = Date.now() - new Date(lastHr.date).getTime() < 3 * 60 * 1000;
  box.innerHTML = `<section class="live-card${fresh ? ' fresh' : ''}">
    <div class="live-heart">${fresh ? '<span class="pulse"></span>' : ''}♥</div>
    <div class="live-main">
      <div class="stat-label">${fresh ? 'Heart rate · live' : 'Last heart rate'}</div>
      <div class="live-bpm">${Math.round(lastHr.bpm)} <small>bpm</small></div>
      <div class="stat-sub">${ago(lastHr.date)} · ${ui.esc(lastHr.source || 'Apple Health')}</div>
    </div>
  </section>
  <p class="fineprint">During a workout your Apple Watch sends heart rate to your iPhone every few minutes, so this updates close to live, not second by second.</p>`;
}

function renderSnapshot(d) {
  const t = d.today || {};
  const cards = [
    ['Steps', Math.round(t.steps || 0).toLocaleString(), 'today', 'hero-stat'],
    ['Move', `${Math.round(t.activeEnergy || 0)} kcal`, 'active energy today', 'c-mustard'],
    ['Exercise', `${Math.round(t.exerciseMinutes || 0)} min`, 'today', 'c-teal'],
    ['Walk + run', km(t.distance || 0), 'today', 'c-plum'],
  ];
  document.getElementById('hl-today').innerHTML = `<section class="story">
    <div class="story-grid health-grid">${cards
      .map(([l, v, s, c]) => `<div class="stat ${c}"><div class="stat-label">${l}</div><div class="stat-value">${v}</div><div class="stat-sub">${s}</div></div>`)
      .join('')}</div></section>`;

  const ws = d.workouts || [];
  const rows = ws
    .map(
      (w) => `<tr>
        <td class="c-date"><span class="d1">${dateShort(w.start)}</span><span class="d2">${timeShort(w.start)}</span></td>
        <td class="c-name"><div class="a-name">${ui.esc(w.type)}</div><div class="a-type"><span class="type-dot ${/Run/.test(w.type) ? 'run' : ''}"></span>${ui.esc(w.source || '')}<span class="m-only"> · ${dateShort(w.start)} · ${dur(w.duration)}</span></div></td>
        <td class="num hide-m">${dur(w.duration)}</td>
        <td class="num c-dist">${w.distance ? km(w.distance) : w.energy ? `${Math.round(w.energy)} kcal` : '—'}</td>
        <td class="num hide-m">${w.energy ? `${Math.round(w.energy)} kcal` : '—'}</td>
        <td class="num c-pace">${w.avgHeartRate ? `${Math.round(w.avgHeartRate)} bpm` : '—'}</td>
        <td class="c-link"></td>
      </tr>`,
    )
    .join('');
  document.getElementById('hl-workouts').innerHTML = `<section class="section"><div class="section-head"><h2>Workouts</h2><span class="see-all">Last ${d.days || 30} days</span></div>
    ${
      ws.length
        ? `<div class="table-wrap"><table class="runs-table"><thead><tr><th>Date</th><th>Workout</th><th class="num">Duration</th><th class="num">Distance</th><th class="num">Energy</th><th class="num">Avg HR</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="empty">No workouts found. If you didn’t allow access, open Settings → Health → Data Access &amp; Devices → Vibe and turn everything on.</div>`
    }</section>`;
}

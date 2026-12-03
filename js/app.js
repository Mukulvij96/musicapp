import * as auth from './auth.js?v=10';
import { api, playlistItems, entryTrack } from './api.js?v=10';
import * as player from './player.js?v=10';
import { icons } from './icons.js?v=10';
import * as strava from './strava.js?v=10';
import { renderRuns } from './runs.js?v=10';
import { renderHealth, inApp } from './health.js?v=10';

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const main = $('#main');

// ---------- helpers ----------
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (ms) => {
  const s = Math.floor((ms || 0) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const fmtLong = (ms) => {
  const m = Math.round(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`;
};
const imgUrl = (images, size = 'md') => {
  if (!images?.length) return '';
  if (size === 'sm') return images[images.length - 1].url;
  if (size === 'lg') return images[0].url;
  return images[Math.min(1, images.length - 1)].url;
};
const art = (url, cls = '') =>
  url ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy">` : `<div class="${cls} ph">${icons.music}</div>`;
const artistLinks = (list) => (list || []).map((a) => `<a href="#/artist/${a.id}">${esc(a.name)}</a>`).join(', ');
const loading = () => '<div class="loading"><span></span><span></span><span></span></div>';
const errorBox = (e) =>
  `<div class="error-box"><strong>Something went wrong.</strong><p>${esc(e?.message || e)}</p></div>`;

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
}
const safe = (p) => Promise.resolve(p).catch((e) => toast(e.message));

let me = null;

// ---------- reusable pieces ----------
const trackLists = {};

function trackRow(t, i) {
  const playing = player.state.item?.uri === t.uri ? ' playing' : '';
  return `<div class="track${playing}" data-i="${i}" data-uri="${esc(t.uri)}" role="button" tabindex="0">
    <span class="t-num"><span class="n">${i + 1}</span><span class="p">${icons.play}</span></span>
    ${art(imgUrl(t.album?.images, 'sm'), 't-art')}
    <div class="t-main">
      <div class="t-title">${esc(t.name)}${t.explicit ? '<span class="explicit">E</span>' : ''}</div>
      <div class="t-sub">${artistLinks(t.artists)}</div>
    </div>
    <div class="t-album">${t.album?.id ? `<a href="#/album/${t.album.id}">${esc(t.album.name)}</a>` : ''}</div>
    <div class="t-dur">${fmt(t.duration_ms)}</div>
  </div>`;
}

function tracklist(id, tracks, onPlay, { noAlbum = false, noArt = false } = {}) {
  trackLists[id] = { tracks, onPlay };
  const cls = `tracklist${noAlbum ? ' no-album' : ''}${noArt ? ' no-art' : ''}`;
  return `<div class="${cls}" data-list="${id}">${tracks.map(trackRow).join('')}</div>`;
}

function appendTracks(id, more) {
  const list = trackLists[id];
  const el = document.querySelector(`.tracklist[data-list="${id}"]`);
  if (!list || !el) return;
  const start = list.tracks.length;
  list.tracks.push(...more);
  el.insertAdjacentHTML('beforeend', more.map((t, k) => trackRow(t, start + k)).join(''));
}

function card({ href, image, title, sub, playUri, round = false }) {
  return `<a class="card${round ? ' round' : ''}" href="${href}">
    <div class="card-art">${art(image, 'cover')}
      ${playUri ? `<button class="card-play" data-play="${esc(playUri)}" aria-label="Play ${esc(title)}">${icons.play}</button>` : ''}
    </div>
    <div class="card-title">${esc(title)}</div>
    <div class="card-sub">${sub || ''}</div>
  </a>`;
}

const playlistCard = (p) =>
  card({
    href: `#/playlist/${p.id}`,
    image: imgUrl(p.images),
    title: p.name,
    sub: esc(p.owner?.display_name ? `By ${p.owner.display_name}` : 'Playlist'),
    playUri: p.uri,
  });
const albumCard = (a) =>
  card({
    href: `#/album/${a.id}`,
    image: imgUrl(a.images),
    title: a.name,
    sub: `${esc((a.release_date || '').slice(0, 4))}${a.release_date ? ' · ' : ''}${esc(a.artists?.map((x) => x.name).join(', '))}`,
    playUri: a.uri,
  });
const artistCard = (a) =>
  card({ href: `#/artist/${a.id}`, image: imgUrl(a.images), title: a.name, sub: 'Artist', playUri: a.uri, round: true });

function section(title, body, { href, cls = 'shelf' } = {}) {
  return `<section class="section"><div class="section-head"><h2>${esc(title)}</h2>${
    href ? `<a class="see-all" href="${href}">Show all</a>` : ''
  }</div><div class="${cls}">${body}</div></section>`;
}

function hero({ image, kicker, title, meta, round = false, playUri, playLabel = 'Play' }) {
  return `<header class="hero">
    <div class="hero-sleeve${round ? ' round' : ''}">${art(image, `hero-art${round ? ' round' : ''}`)}</div>
    <div class="hero-text">
      <div class="kicker">${esc(kicker)}</div>
      <h1>${esc(title)}</h1>
      <div class="hero-meta">${meta || ''}</div>
    </div>
  </header>
  ${playUri ? `<div class="action-bar"><button class="big-play" data-play="${esc(playUri)}" aria-label="${esc(playLabel)}">${icons.play}</button></div>` : '<div class="action-bar"></div>'}`;
}

const playUris = (tracks, i) => {
  // Spotify accepts a list of uris; send a window around the clicked one.
  const start = Math.max(0, i - 0);
  const uris = tracks.slice(start, start + 150).map((t) => t.uri);
  return player.play({ uris, offset: { position: i - start } });
};
const playInContext = (contextUri) => (tracks, i) => player.play({ context_uri: contextUri, offset: { uri: tracks[i].uri } });

// ---------- "Your story" ----------
async function storyCard(topTracksP, topArtistsP, recentP) {
  const [tt, ta, rp] = await Promise.all([topTracksP, topArtistsP, recentP].map((p) => p.catch(() => null)));
  const tracks = tt?.items || [];
  const artists = ta?.items || [];
  const plays = rp?.items || [];
  if (!tracks.length && !artists.length && !plays.length) return '';

  const stats = [];
  const topSong = tracks[0];
  if (topSong) {
    stats.push(`<div class="stat c-mustard wide-m"><div class="stat-label">On repeat</div>
      <div class="stat-song" data-play-track="${esc(topSong.uri)}" role="button" tabindex="0" title="Play">
        ${art(imgUrl(topSong.album?.images, 'sm'), '')}
        <div style="min-width:0"><div class="stat-value" style="font-size:20px">${esc(topSong.name)}</div>
        <div class="stat-sub">${esc(topSong.artists?.map((a) => a.name).join(', '))}</div></div>
      </div></div>`);
  }
  const genreCount = {};
  artists.forEach((a, i) => (a.genres || []).forEach((g) => (genreCount[g] = (genreCount[g] || 0) + (artists.length - i))));
  const genres = Object.entries(genreCount).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g);
  if (genres.length) {
    stats.push(`<div class="stat c-teal"><div class="stat-label">Your sound</div>
      <div class="genre-pills">${genres.map((g) => `<span>${esc(g)}</span>`).join('')}</div></div>`);
  }
  const years = tracks.map((t) => parseInt(t.album?.release_date, 10)).filter((y) => y > 1900);
  if (years.length) {
    const decades = {};
    years.forEach((y) => (decades[Math.floor(y / 10) * 10] = (decades[Math.floor(y / 10) * 10] || 0) + 1));
    const [decade, n] = Object.entries(decades).sort((a, b) => b[1] - a[1])[0];
    stats.push(`<div class="stat c-paper"><div class="stat-label">Your era</div>
      <div class="stat-value">The ${String(decade).slice(2)}s</div>
      <div class="stat-sub">${n} of your top ${years.length} songs</div></div>`);
  }
  if (plays.length) {
    const ms = plays.reduce((s, p) => s + (p.track?.duration_ms || 0), 0);
    stats.push(`<div class="stat c-plum"><div class="stat-label">Recent listening</div>
      <div class="stat-value">${fmtLong(ms)}</div>
      <div class="stat-sub">across your last ${plays.length} plays</div></div>`);
  }
  const uniqueArtists = new Set(tracks.flatMap((t) => (t.artists || []).map((a) => a.id))).size;
  if (tracks.length && stats.length < 4) {
    stats.push(`<div class="stat c-paper"><div class="stat-label">Variety</div>
      <div class="stat-value">${uniqueArtists} artists</div>
      <div class="stat-sub">in your top ${tracks.length} songs</div></div>`);
  }

  const topArtist = artists[0];
  const heroStat = topArtist
    ? `<a class="stat hero-stat" href="#/artist/${topArtist.id}">
        <div class="stat-label">Your #1 artist</div>
        ${art(imgUrl(topArtist.images), 'artist-photo')}
        <div><div class="stat-value">${esc(topArtist.name)}</div><div class="stat-sub">Most played in the last 4 weeks</div></div>
      </a>`
    : '';

  return `<section class="story">
    <div class="story-head"><h2>Your story, lately</h2><span class="stamp">Last 4 weeks</span></div>
    <div class="story-grid">${heroStat}${stats.slice(0, 4).join('')}</div>
    <p class="story-note">From your Spotify history. “Recent listening” counts the songs in your recent plays, not every minute you’ve listened.</p>
  </section>`;
}

// ---------- views ----------
async function viewHome(live) {
  const h = new Date().getHours();
  const greet = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const first = me?.display_name ? esc(me.display_name.split(' ')[0]) : '';
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  view.innerHTML = `<div class="page">
    <div class="home-head">
      <div class="home-kicker">${esc(today)}</div>
      <h1 class="greeting">${greet}${first ? `, <em>${first}</em>` : ''}.</h1>
    </div>
    <div id="h-story">${loading()}</div>
    <div id="h-recent"></div><div id="h-top"></div><div id="h-artists"></div><div id="h-playlists"></div>
  </div>`;
  // Fetched once and shared between "Your story" and the sections below.
  const topTracksP = api('/me/top/tracks', { query: { limit: 20, time_range: 'short_term' } });
  const topArtistsP = api('/me/top/artists', { query: { limit: 12, time_range: 'short_term' } });
  const recentP = api('/me/player/recently-played', { query: { limit: 50 } });
  [topTracksP, topArtistsP, recentP].forEach((p) => p.catch(() => {}));

  const fill = async (id, fn) => {
    try {
      const html = await fn();
      if (live()) $(`#${id}`).innerHTML = html;
    } catch (e) {
      if (live()) $(`#${id}`).innerHTML = '';
      console.warn(id, e);
    }
  };

  await Promise.all([
    fill('h-story', () => storyCard(topTracksP, topArtistsP, recentP)),
    fill('h-recent', async () => {
      const r = await recentP;
      const seen = new Set();
      const tracks = (r?.items || []).map((x) => x.track).filter((t) => t && !seen.has(t.id) && seen.add(t.id));
      if (!tracks.length) return '';
      trackLists.recent = { tracks, onPlay: playUris };
      const tiles = tracks
        .slice(0, 8)
        .map(
          (t, i) => `<div class="tile track" data-i="${i}" data-uri="${esc(t.uri)}" role="button" tabindex="0">
            ${art(imgUrl(t.album?.images, 'sm'), 'tile-art')}<div class="tile-text"><div class="tile-title">${esc(t.name)}</div><div class="tile-sub">${esc(t.artists?.map((a) => a.name).join(', '))}</div></div>
          </div>`,
        )
        .join('');
      return section('Recently spun', `<div class="tracklist tiles" data-list="recent">${tiles}</div>`, { cls: '' });
    }),
    fill('h-top', async () => {
      const r = await topTracksP;
      if (!r?.items?.length) return '';
      return section('On repeat', tracklist('top', r.items.slice(0, 10), playUris), { cls: '' });
    }),
    fill('h-artists', async () => {
      const r = await topArtistsP;
      if (!r?.items?.length) return '';
      return section('Your artists', r.items.map(artistCard).join(''));
    }),
    fill('h-playlists', async () => {
      const r = await api('/me/playlists', { query: { limit: 20 } });
      const items = (r?.items || []).filter(Boolean);
      if (!items.length) return '';
      return section('Your crates', items.map(playlistCard).join(''), { href: '#/library' });
    }),
  ]);
  if (live() && !view.querySelector('.section, .story')) {
    $('#h-recent').innerHTML =
      '<div class="empty">Nothing here yet. Play something on Spotify, or use Search to find music.</div>';
  }
}

let searchTimer;
async function viewSearch(live, initial) {
  view.innerHTML = `<div class="page">
    <div class="search-bar">${icons.search}<input id="q" type="search" placeholder="What do you want to listen to?" autocomplete="off" enterkeyhint="search" value="${esc(initial)}"></div>
    <div id="results"></div>
  </div>`;
  const input = $('#q');
  const run = async (q) => {
    const results = $('#results');
    if (!q.trim()) {
      results.innerHTML = '<div class="empty">Search for songs, artists, albums or playlists.</div>';
      return;
    }
    results.innerHTML = loading();
    try {
      const r = await api('/search', { query: { q, type: 'track,artist,album,playlist', limit: 10 } });
      if (!live() || input.value !== q) return;
      const tracks = (r.tracks?.items || []).filter(Boolean);
      const artists = (r.artists?.items || []).filter(Boolean);
      const albums = (r.albums?.items || []).filter(Boolean);
      const playlists = (r.playlists?.items || []).filter(Boolean);
      results.innerHTML =
        (tracks.length ? section('Songs', tracklist('search', tracks, playUris), { cls: '' }) : '') +
        (artists.length ? section('Artists', artists.map(artistCard).join('')) : '') +
        (albums.length ? section('Albums', albums.map(albumCard).join('')) : '') +
        (playlists.length ? section('Playlists', playlists.map(playlistCard).join('')) : '') ||
        `<div class="empty">No results for “${esc(q)}”.</div>`;
    } catch (e) {
      if (live()) results.innerHTML = errorBox(e);
    }
  };
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      history.replaceState(null, '', `#/search/${encodeURIComponent(input.value)}`);
      run(input.value);
    }, 350);
  });
  if (!player.isMobile || !initial) input.focus();
  run(initial);
}

async function viewLibrary(live, tab = 'playlists') {
  const tabs = [
    ['playlists', 'Playlists'],
    ['albums', 'Albums'],
    ['artists', 'Artists'],
  ];
  view.innerHTML = `<div class="page">
    <h1>Your crate</h1>
    <div class="chips">${tabs.map(([k, l]) => `<a class="chip${k === tab ? ' active' : ''}" href="#/library/${k}">${l}</a>`).join('')}</div>
    <div id="lib">${loading()}</div>
  </div>`;
  let html = '';
  if (tab === 'playlists') {
    const r = await api('/me/playlists', { query: { limit: 50 } });
    const liked = `<a class="card liked-card" href="#/liked"><div class="card-art"><div class="cover liked-cover">${icons.heart}</div>
      <button class="card-play" data-play-liked aria-label="Play Liked Songs">${icons.play}</button></div>
      <div class="card-title">Liked Songs</div><div class="card-sub">Your saved tracks</div></a>`;
    html = liked + (r.items || []).filter(Boolean).map(playlistCard).join('');
  } else if (tab === 'albums') {
    const r = await api('/me/albums', { query: { limit: 50 } });
    html = (r.items || []).map((x) => albumCard(x.album)).join('') || '<div class="empty">No saved albums yet.</div>';
  } else {
    const r = await api('/me/following', { query: { type: 'artist', limit: 50 } });
    html = (r.artists?.items || []).map(artistCard).join('') || '<div class="empty">You don’t follow any artists yet.</div>';
  }
  if (live()) $('#lib').innerHTML = `<div class="grid">${html}</div>`;
}

async function loadLikedPage(url) {
  return api(url || '/me/tracks', url ? {} : { query: { limit: 50 } });
}

async function viewLiked(live) {
  const r = await loadLikedPage();
  if (!live()) return;
  const tracks = r.items.map((x) => x.track).filter(Boolean);
  view.innerHTML = `${hero({
    image: '',
    kicker: 'Playlist',
    title: 'Liked Songs',
    meta: `${esc(me?.display_name || '')} · ${r.total} songs`,
  })}
  <div class="page">${tracklist('liked', tracks, playUris)}<div id="more"></div></div>`;
  $('.hero-art').outerHTML = `<div class="hero-art liked-cover">${icons.heart}</div>`;
  $('.action-bar').innerHTML = `<button class="big-play" data-play-liked aria-label="Play Liked Songs">${icons.play}</button>`;
  setupMore(r.next, loadLikedPage, (page) => page.items.map((x) => x.track).filter(Boolean), 'liked', live);
}

function setupMore(nextUrl, loader, extract, listId, live) {
  const box = $('#more');
  if (!box) return;
  if (!nextUrl) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = '<button class="btn ghost load-more">Load more</button>';
  box.querySelector('button').onclick = async () => {
    box.innerHTML = loading();
    try {
      const page = await loader(nextUrl);
      if (!live()) return;
      appendTracks(listId, extract(page));
      setupMore(page.next, loader, extract, listId, live);
    } catch (e) {
      box.innerHTML = errorBox(e);
    }
  };
}

async function viewPlaylist(live, id) {
  const [pl, page] = await Promise.all([
    api(`/playlists/${id}`, { query: { fields: 'id,name,description,images,owner(display_name),uri,followers(total)' } }),
    playlistItems(id),
  ]);
  if (!live()) return;
  const tracks = (page.items || []).map(entryTrack).filter(Boolean);
  const desc = pl.description ? `<div class="hero-desc">${pl.description}</div>` : '';
  view.innerHTML = `${hero({
    image: imgUrl(pl.images, 'lg'),
    kicker: 'Playlist',
    title: pl.name,
    meta: `${desc}${esc(pl.owner?.display_name || '')} · ${page.total ?? tracks.length} songs`,
    playUri: pl.uri,
  })}
  <div class="page">${tracks.length ? tracklist('pl', tracks, playInContext(pl.uri)) : '<div class="empty">This playlist is empty.</div>'}<div id="more"></div></div>`;
  // Descriptions contain Spotify's own HTML links; keep the text only.
  view.querySelectorAll('.hero-desc a').forEach((a) => a.replaceWith(a.textContent));
  setupMore(page.next, (u) => playlistItems(id, u), (p) => (p.items || []).map(entryTrack).filter(Boolean), 'pl', live);
}

async function viewAlbum(live, id) {
  const al = await api(`/albums/${id}`);
  if (!live()) return;
  const tracks = al.tracks.items.map((t) => ({ ...t, album: { id: al.id, name: al.name, images: al.images } }));
  const total = tracks.reduce((s, t) => s + t.duration_ms, 0);
  view.innerHTML = `${hero({
    image: imgUrl(al.images, 'lg'),
    kicker: al.album_type === 'single' ? 'Single' : 'Album',
    title: al.name,
    meta: `${artistLinks(al.artists)} · ${esc((al.release_date || '').slice(0, 4))} · ${al.total_tracks} songs, ${fmtLong(total)}`,
    playUri: al.uri,
  })}
  <div class="page">${tracklist('album', tracks, playInContext(al.uri), { noAlbum: true, noArt: true })}
  ${al.label ? `<p class="fineprint">${esc(al.label)}</p>` : ''}</div>`;
}

async function viewArtist(live, id) {
  const ar = await api(`/artists/${id}`);
  if (!live()) return;
  view.innerHTML = `${hero({
    image: imgUrl(ar.images, 'lg'),
    kicker: 'Artist',
    title: ar.name,
    meta: ar.followers ? `${ar.followers.total.toLocaleString()} followers` : '',
    round: true,
    playUri: ar.uri,
  })}
  <div class="page"><div id="a-top">${loading()}</div><div id="a-albums"></div></div>`;

  const top = api(`/artists/${id}/top-tracks`, { query: { market: me?.country || 'from_token' } })
    .then((r) => {
      if (!live()) return;
      const tracks = (r.tracks || []).slice(0, 10);
      $('#a-top').innerHTML = tracks.length ? section('Popular', tracklist('artist', tracks, playUris), { cls: '' }) : '';
    })
    .catch(() => live() && ($('#a-top').innerHTML = ''));
  const albums = api(`/artists/${id}/albums`, { query: { include_groups: 'album,single', limit: 20 } })
    .then((r) => {
      if (!live()) return;
      const seen = new Set();
      const items = (r.items || []).filter((a) => !seen.has(a.name.toLowerCase()) && seen.add(a.name.toLowerCase()));
      $('#a-albums').innerHTML = items.length ? section('Discography', items.map(albumCard).join('')) : '';
    })
    .catch(() => live() && ($('#a-albums').innerHTML = ''));
  await Promise.all([top, albums]);
}

async function viewSettings() {
  view.innerHTML = `<div class="page narrow">
    <h1>Settings</h1>
    <div class="panel">
      <div class="account">${art(imgUrl(me?.images, 'sm'), 'avatar')}<div><strong>${esc(me?.display_name || 'Spotify user')}</strong>
      <div class="muted">${esc(me?.product === 'premium' ? 'Spotify Premium' : me?.product ? 'Spotify Free' : '')}</div></div></div>
      ${
        me?.product && me.product !== 'premium'
          ? '<p class="note">Playback control needs Spotify Premium. You can still browse your library and search.</p>'
          : ''
      }
    </div>
    <div class="panel">
      <h3>Playback</h3>
      <p class="muted">${
        player.isMobile
          ? 'On a phone, this app works as a remote control for the Spotify app. Open Spotify once, then choose it under Devices.'
          : 'On a laptop, this browser can play music itself. It shows up as “Vibe (this browser)” under Devices.'
      }</p>
      <button class="btn" id="s-devices">${icons.devices} Choose device</button>
    </div>
    <div class="panel">
      <h3>Strava</h3>
      ${
        strava.isConnected()
          ? `<p class="muted">Connected${strava.athlete()?.firstname ? ` as ${esc(strava.athlete().firstname)} ${esc(strava.athlete().lastname || '')}` : ''}.</p>
             <button class="btn ghost" id="s-strava-off">Disconnect Strava</button>`
          : `<p class="muted">Not connected. Open the Runs tab to set it up.</p><a class="btn" href="#/runs">Go to Runs</a>`
      }
    </div>
    <div class="panel">
      <h3>App connection</h3>
      <p class="muted">Client ID: <code>${esc(auth.getClientId())}</code></p>
      <p class="muted">Redirect URI: <code>${esc(auth.redirectUri())}</code></p>
      <button class="btn ghost" id="s-logout">Log out</button>
    </div>
  </div>`;
  $('#s-devices').onclick = () => openDevices(null);
  const off = $('#s-strava-off');
  if (off)
    off.onclick = () => {
      strava.disconnect();
      toast('Strava disconnected');
      viewSettings();
    };
  $('#s-logout').onclick = () => {
    auth.logout();
    location.hash = '';
    location.reload();
  };
}

function viewSetup(error) {
  document.body.classList.remove('authed');
  const uri = auth.redirectUri();
  view.innerHTML = `<div class="setup">
    <div class="setup-logo">${icons.logo}<span>Vibe <em>by Mukul</em></span></div>
    <h1>Drop the needle on your own music.</h1>
    <p class="muted">Vibe plays from your Spotify account. Set it up once, in about two minutes.</p>
    ${error ? `<div class="error-box">${esc(error)}</div>` : ''}
    <ol class="steps">
      <li>Open the <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">Spotify Developer Dashboard</a> and log in.</li>
      <li>Click <strong>Create app</strong>. Any name and description work. Tick <strong>Web API</strong> and <strong>Web Playback SDK</strong>.</li>
      <li>Add this <strong>Redirect URI</strong> exactly:
        <div class="copy-row"><code id="redir">${esc(uri)}</code><button class="btn small" id="copy">Copy</button></div>
      </li>
      <li>Save, then copy the app’s <strong>Client ID</strong> into the box below.</li>
    </ol>
    <label class="field"><span>Client ID</span><input id="cid" value="${esc(auth.getClientId())}" placeholder="e.g. 8f3c1a…" autocomplete="off" spellcheck="false"></label>
    <button class="btn primary wide" id="connect">Connect with Spotify</button>
    <p class="fineprint">Your login stays in this browser. The Client ID isn’t secret, and no password or secret key is stored.</p>
  </div>`;
  $('#copy').onclick = () => navigator.clipboard?.writeText(uri).then(() => toast('Redirect URI copied'));
  $('#connect').onclick = () => {
    const id = $('#cid').value.trim();
    if (!/^[0-9a-f]{32}$/i.test(id)) return toast('That doesn’t look like a Client ID (32 letters and numbers).');
    auth.setClientId(id);
    safe(auth.login());
  };
}

// ---------- router ----------
const routes = [
  [/^#?\/?$/, (live) => viewHome(live)],
  [/^#\/search(?:\/(.*))?$/, (live, m) => viewSearch(live, decodeURIComponent(m[1] || ''))],
  [/^#\/library(?:\/(\w+))?$/, (live, m) => viewLibrary(live, m[1])],
  [/^#\/liked$/, (live) => viewLiked(live)],
  [/^#\/playlist\/(\w+)$/, (live, m) => viewPlaylist(live, m[1])],
  [/^#\/album\/(\w+)$/, (live, m) => viewAlbum(live, m[1])],
  [/^#\/artist\/(\w+)$/, (live, m) => viewArtist(live, m[1])],
  [/^#\/health$/, (live) => renderHealth(view, live, { esc, loading, errorBox, toast })],
  [/^#\/runs$/, (live) => renderRuns(view, live, { esc, loading, errorBox, toast })],
  [/^#\/settings$/, () => viewSettings()],
];

let renderId = 0;
async function route() {
  const id = ++renderId;
  const live = () => id === renderId;
  const hash = location.hash || '#/';
  $('#player').classList.remove('expanded');
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const key = a.dataset.nav;
    const active = key === 'home' ? hash === '#/' || hash === '' : hash.startsWith(`#/${key}`);
    a.classList.toggle('active', active);
  });
  main.scrollTop = 0;
  for (const [re, fn] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    view.innerHTML = loading();
    try {
      await fn(live, m);
    } catch (e) {
      if (live()) view.innerHTML = `<div class="page">${errorBox(e)}</div>`;
    }
    return;
  }
  location.hash = '#/';
}

// ---------- player UI ----------
function renderShell() {
  document.querySelectorAll('[data-icon]').forEach((el) => {
    el.insertAdjacentHTML('afterbegin', icons[el.dataset.icon]);
  });
}

let seeking = false;
let volDragging = false;

function renderPlayer(s) {
  const p = $('#player');
  const t = s.item;
  p.classList.toggle('idle', !t);
  p.classList.toggle('playing', !!s.isPlaying);
  $('#np-title').textContent = t?.name || 'Nothing on the turntable';
  $('#np-artist').innerHTML = t ? artistLinks(t.artists || (t.show ? [{ id: '', name: t.show.name }] : [])) : 'Pick a record to spin';
  const cover = imgUrl(t?.album?.images || t?.images, 'lg');
  const artEl = $('#np-art');
  if (cover) {
    if (artEl.getAttribute('src') !== cover) artEl.src = cover;
    artEl.classList.remove('ph');
  } else {
    artEl.removeAttribute('src');
    artEl.classList.add('ph');
  }
  const icon = s.isPlaying ? icons.pause : icons.play;
  for (const b of [$('#btn-play'), $('#btn-play-mini')]) {
    if (b.dataset.state !== String(s.isPlaying)) {
      b.innerHTML = icon;
      b.dataset.state = String(s.isPlaying);
      b.setAttribute('aria-label', s.isPlaying ? 'Pause' : 'Play');
    }
  }
  $('#btn-shuffle').classList.toggle('on', !!s.shuffle);
  $('#btn-repeat').classList.toggle('on', s.repeat !== 'off');
  $('#btn-repeat').classList.toggle('one', s.repeat === 'track');
  $('#btn-like').classList.toggle('on', !!s.liked);
  $('#btn-like').hidden = !t || t.type !== 'track';
  $('#t-dur').textContent = fmt(s.duration);
  if (!volDragging && s.volume != null) $('#volume').value = s.volume;
  const devName = s.device?.name;
  const local = s.device?.id && s.device.id === player.getLocalDeviceId();
  const label = $('#device-label');
  label.textContent = devName && !local ? `Playing on ${devName}` : '';
  label.hidden = !label.textContent;
  $('#btn-devices').classList.toggle('on', !!devName && !local);

  document.querySelectorAll('.track.playing').forEach((el) => el.classList.remove('playing'));
  if (t?.uri) document.querySelectorAll(`.track[data-uri="${CSS.escape(t.uri)}"]`).forEach((el) => el.classList.add('playing'));
}

function tick() {
  const s = player.state;
  const pos = player.currentProgress();
  if (!seeking) {
    const pct = s.duration ? (pos / s.duration) * 1000 : 0;
    $('#seek').value = pct;
    $('#t-cur').textContent = fmt(pos);
  }
  $('#seek').style.setProperty('--fill', `${$('#seek').value / 10}%`);
  $('#volume').style.setProperty('--fill', `${$('#volume').value}%`);
  $('#mini-bar').style.width = `${s.duration ? (pos / s.duration) * 100 : 0}%`;
  requestAnimationFrame(tick);
}

function bindPlayer() {
  $('#btn-play').onclick = () => safe(player.togglePlay());
  $('#btn-play-mini').onclick = (e) => {
    e.stopPropagation();
    safe(player.togglePlay());
  };
  $('#btn-next').onclick = () => safe(player.next());
  $('#btn-prev').onclick = () => safe(player.previous());
  $('#btn-shuffle').onclick = () => safe(player.toggleShuffle());
  $('#btn-repeat').onclick = () => safe(player.cycleRepeat());
  $('#btn-like').onclick = (e) => {
    e.stopPropagation();
    safe(player.toggleLike().then((liked) => liked !== undefined && toast(liked ? 'Added to Liked Songs' : 'Removed from Liked Songs')));
  };
  $('#btn-devices').onclick = () => openDevices(null);
  $('#device-label').onclick = () => openDevices(null);

  const seek = $('#seek');
  seek.addEventListener('input', () => {
    seeking = true;
    $('#t-cur').textContent = fmt((seek.value / 1000) * player.state.duration);
  });
  seek.addEventListener('change', () => {
    seeking = false;
    safe(player.seek((seek.value / 1000) * player.state.duration));
  });
  const vol = $('#volume');
  vol.addEventListener('input', () => {
    volDragging = true;
    player.setVolume(+vol.value);
  });
  vol.addEventListener('change', () => (volDragging = false));

  // Tap the player pill to open the turntable; close with the arrow or Escape.
  $('#np').addEventListener('click', (e) => {
    if (e.target.closest('a, button')) return;
    $('#player').classList.add('expanded');
  });
  $('#np-close').onclick = () => $('#player').classList.remove('expanded');
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('#player').classList.remove('expanded');
  });
}

// ---------- devices ----------
async function openDevices(pendingBody) {
  const sheet = $('#device-sheet');
  const list = $('#device-list');
  sheet.hidden = false;
  requestAnimationFrame(() => sheet.classList.add('open'));
  list.innerHTML = loading();
  try {
    const { devices = [] } = (await api('/me/player/devices')) || {};
    const localId = player.getLocalDeviceId();
    if (localId && !devices.some((d) => d.id === localId)) {
      devices.unshift({ id: localId, name: 'Vibe (this browser)', type: 'Computer', is_active: false });
    }
    if (!devices.length) {
      list.innerHTML = `<div class="empty small">No devices found.</div>`;
    } else {
      list.innerHTML = devices
        .map(
          (d) => `<button class="device${d.is_active ? ' active' : ''}" data-id="${esc(d.id)}" ${d.is_restricted ? 'disabled' : ''}>
            ${icons.devices}<span><strong>${esc(d.id === localId ? 'This browser' : d.name)}</strong><small>${esc(d.type)}${d.is_active ? ' · playing' : ''}</small></span></button>`,
        )
        .join('');
    }
    list.querySelectorAll('.device').forEach((btn) => {
      btn.onclick = async () => {
        closeDevices();
        try {
          if (pendingBody) await player.playOn(btn.dataset.id, pendingBody);
          else await player.transfer(btn.dataset.id, true);
        } catch (e) {
          toast(e.message);
        }
      };
    });
  } catch (e) {
    list.innerHTML = errorBox(e);
  }
  $('#device-refresh').onclick = () => openDevices(pendingBody);
}

function closeDevices() {
  const sheet = $('#device-sheet');
  sheet.classList.remove('open');
  setTimeout(() => (sheet.hidden = true), 200);
}

// ---------- events ----------
function bindView() {
  view.addEventListener('click', (e) => {
    const single = e.target.closest('[data-play-track]');
    if (single) {
      safe(player.play({ uris: [single.dataset.playTrack] }));
      return;
    }
    const likedBtn = e.target.closest('[data-play-liked]');
    if (likedBtn) {
      e.preventDefault();
      e.stopPropagation();
      safe(
        loadLikedPage().then((r) => {
          const tracks = r.items.map((x) => x.track).filter(Boolean);
          if (tracks.length) return playUris(tracks, 0);
          toast('No liked songs yet.');
        }),
      );
      return;
    }
    const playBtn = e.target.closest('[data-play]');
    if (playBtn) {
      e.preventDefault();
      e.stopPropagation();
      safe(player.play({ context_uri: playBtn.dataset.play }));
      return;
    }
    if (e.target.closest('a')) return;
    const row = e.target.closest('.track');
    if (row) {
      const list = trackLists[row.closest('[data-list]')?.dataset.list];
      if (list) safe(list.onPlay(list.tracks, +row.dataset.i));
    }
  });
  view.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList?.contains('track')) e.target.click();
  });
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.target.closest('input, textarea, button, [role=button]') && document.body.classList.contains('authed')) {
      e.preventDefault();
      safe(player.togglePlay());
    }
  });
  $('#device-close').onclick = closeDevices;
  $('#device-sheet').addEventListener('click', (e) => {
    if (e.target.id === 'device-sheet') closeDevices();
  });
}

// ---------- start ----------
async function init() {
  if (inApp()) document.body.classList.add('in-app');
  renderShell();
  bindView();
  let loginError = '';
  let stravaError = '';
  if (strava.isCallback()) {
    try {
      await strava.handleCallback();
    } catch (e) {
      stravaError = e.message;
    }
  }
  try {
    await auth.handleCallback();
  } catch (e) {
    loginError = e.message;
  }
  if (!auth.isLoggedIn()) return viewSetup(loginError);

  document.body.classList.add('authed');
  try {
    me = await api('/me');
  } catch (e) {
    if (e.status === 403) {
      return viewSetup(
        'Spotify refused access for this account. In your Spotify app’s dashboard, open “User Management” and add your Spotify email address, then connect again.',
      );
    }
  }
  bindPlayer();
  player.setDevicePicker((body) => {
    toast(player.isMobile ? 'Open the Spotify app on this phone, then pick it here.' : 'Choose where to play.');
    openDevices(body);
  });
  player.onChange(renderPlayer);
  player.initSdk(toast);
  player.startPolling();
  renderPlayer(player.state);
  requestAnimationFrame(tick);
  window.addEventListener('hashchange', route);
  route();
  if (stravaError) toast(stravaError);
}

init();

// Strava connection. Strava's login needs a client secret, which can't live in a
// public website, so the token exchange goes through a small helper you deploy
// yourself (see strava-worker/worker.js). Everything else runs in the browser.
import { redirectUri } from './auth.js?v=10';

const AUTH_URL = 'https://www.strava.com/oauth/authorize';
const API = 'https://www.strava.com/api/v3';
const LS = { cfg: 'md.stravaCfg', tokens: 'md.stravaTokens', state: 'md.stravaState' };

const readJson = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k)) || null;
  } catch {
    return null;
  }
};

export function config() {
  const saved = readJson(LS.cfg) || {};
  const file = window.MELODECK_CONFIG?.strava || {};
  return {
    clientId: String(saved.clientId || file.clientId || '').trim(),
    helperUrl: String(saved.helperUrl || file.helperUrl || '').trim().replace(/\/+$/, ''),
  };
}

export function saveConfig({ clientId, helperUrl }) {
  localStorage.setItem(LS.cfg, JSON.stringify({ clientId: clientId.trim(), helperUrl: helperUrl.trim() }));
}

export const isConfigured = () => !!(config().clientId && config().helperUrl);
export const isConnected = () => !!readJson(LS.tokens)?.refresh;
export const athlete = () => readJson(LS.tokens)?.athlete || null;

export function connect() {
  const state = `strava:${crypto.getRandomValues(new Uint32Array(2)).join('')}`;
  localStorage.setItem(LS.state, state);
  const params = new URLSearchParams({
    client_id: config().clientId,
    redirect_uri: redirectUri(),
    response_type: 'code',
    approval_prompt: 'auto',
    scope: 'read,activity:read_all',
    state,
  });
  location.assign(`${AUTH_URL}?${params}`);
}

export function isCallback() {
  return (new URLSearchParams(location.search).get('state') || '').startsWith('strava:');
}

export async function handleCallback() {
  const q = new URLSearchParams(location.search);
  history.replaceState(null, '', `${redirectUri()}#/runs`);
  if (q.get('error')) throw new Error('Strava connection was cancelled.');
  if (q.get('state') !== localStorage.getItem(LS.state)) throw new Error('Strava login check failed. Please try again.');
  localStorage.removeItem(LS.state);
  if (!(q.get('scope') || '').includes('activity:read')) {
    throw new Error('Vibe needs permission to view your activities. Connect again and keep that box ticked.');
  }
  await tokenCall({ grant_type: 'authorization_code', code: q.get('code') });
}

async function tokenCall(body) {
  const { helperUrl } = config();
  let res;
  try {
    res = await fetch(`${helperUrl}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach your Strava login helper. Check its URL and ALLOWED_ORIGINS setting.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const err = new Error(data.message || data.error || `Strava login failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  const prev = readJson(LS.tokens);
  const tokens = {
    access: data.access_token,
    refresh: data.refresh_token || prev?.refresh,
    expires: data.expires_at * 1000 - 60_000,
    athlete: data.athlete || prev?.athlete || null,
  };
  localStorage.setItem(LS.tokens, JSON.stringify(tokens));
  return tokens;
}

let refreshing = null;
async function accessToken(force = false) {
  const t = readJson(LS.tokens);
  if (!t) throw new Error('Strava is not connected.');
  if (!force && Date.now() < t.expires) return t.access;
  refreshing ??= tokenCall({ grant_type: 'refresh_token', refresh_token: t.refresh }).finally(() => {
    refreshing = null;
  });
  try {
    return (await refreshing).access;
  } catch (e) {
    if (e.status === 400 || e.status === 401) disconnect();
    throw e;
  }
}

// GET from the Strava API. Tries Strava directly; if the browser blocks that,
// it goes through the helper's /api route instead.
export async function sapi(path, query = {}, retry = true) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null)).toString();
  const suffix = `${path}${qs ? `?${qs}` : ''}`;
  const headers = { Authorization: `Bearer ${await accessToken()}` };
  let res;
  try {
    res = await fetch(`${API}${suffix}`, { headers });
  } catch {
    res = await fetch(`${config().helperUrl}/api${suffix}`, { headers });
  }
  if (res.status === 401 && retry) {
    await accessToken(true);
    return sapi(path, query, false);
  }
  if (res.status === 429) throw new Error('Strava’s hourly limit was reached. Try again in about 15 minutes.');
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || `Strava returned an error (${res.status})`);
  return data;
}

export function disconnect() {
  localStorage.removeItem(LS.tokens);
}

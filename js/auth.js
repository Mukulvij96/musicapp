// Spotify login using Authorization Code + PKCE.
// No client secret is needed, so the whole app can be a static website.

const AUTH_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

export const SCOPES = [
  'user-read-private',
  'user-read-email',
  'streaming',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'user-read-recently-played',
  'user-top-read',
  'user-library-read',
  'user-library-modify',
  'user-follow-read',
  'playlist-read-private',
  'playlist-read-collaborative',
].join(' ');

const LS = {
  client: 'md.clientId',
  tokens: 'md.tokens',
  verifier: 'md.verifier',
  state: 'md.state',
};

export function getClientId() {
  return localStorage.getItem(LS.client) || window.MELODECK_CONFIG?.clientId || '';
}

export function setClientId(id) {
  localStorage.setItem(LS.client, id.trim());
}

// The exact URL Spotify sends you back to. It must be registered in the Spotify dashboard.
export function redirectUri() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

function randomString(length = 64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

async function codeChallenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function login() {
  const clientId = getClientId();
  if (!clientId) throw new Error('Add your Spotify Client ID first.');
  if (!window.isSecureContext || !crypto.subtle) {
    throw new Error('Login needs HTTPS or http://127.0.0.1. Open the app from one of those addresses.');
  }
  const verifier = randomString(64);
  const state = randomString(16);
  localStorage.setItem(LS.verifier, verifier);
  localStorage.setItem(LS.state, state);
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await codeChallenge(verifier),
    scope: SCOPES,
    state,
  });
  location.assign(`${AUTH_URL}?${params}`);
}

// Called on page load: finishes the login if Spotify just redirected back here.
export async function handleCallback() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return false;
  const clean = () => history.replaceState(null, '', redirectUri() + location.hash);

  if (q.get('error')) {
    clean();
    throw new Error(`Spotify login did not finish: ${q.get('error')}`);
  }
  if (q.get('state') !== localStorage.getItem(LS.state)) {
    clean();
    throw new Error('Login check failed. Please try again.');
  }
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: q.get('code'),
    redirect_uri: redirectUri(),
    client_id: getClientId(),
    code_verifier: localStorage.getItem(LS.verifier) || '',
  });
  clean();
  await tokenRequest(body);
  localStorage.removeItem(LS.verifier);
  localStorage.removeItem(LS.state);
  return true;
}

function readTokens() {
  try {
    return JSON.parse(localStorage.getItem(LS.tokens));
  } catch {
    return null;
  }
}

async function tokenRequest(body) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error_description || data.error || 'Spotify login failed');
    err.code = data.error;
    throw err;
  }
  const previous = readTokens();
  const tokens = {
    access: data.access_token,
    refresh: data.refresh_token || previous?.refresh,
    expires: Date.now() + (data.expires_in - 60) * 1000,
  };
  localStorage.setItem(LS.tokens, JSON.stringify(tokens));
  return tokens;
}

export function isLoggedIn() {
  const t = readTokens();
  return !!(t && (t.refresh || t.access));
}

let refreshing = null;

export async function getToken(force = false) {
  const t = readTokens();
  if (!t) throw new Error('Not logged in');
  if (!force && Date.now() < t.expires) return t.access;
  if (!t.refresh) {
    logout();
    location.reload();
    throw new Error('Session expired');
  }
  refreshing ??= tokenRequest(
    new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: getClientId() }),
  ).finally(() => {
    refreshing = null;
  });
  try {
    return (await refreshing).access;
  } catch (e) {
    if (e.code === 'invalid_grant' || e.code === 'invalid_client') {
      logout();
      location.reload();
    }
    throw e;
  }
}

export function logout() {
  localStorage.removeItem(LS.tokens);
}

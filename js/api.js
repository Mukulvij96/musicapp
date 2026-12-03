import { getToken } from './auth.js?v=10';

const BASE = 'https://api.spotify.com/v1';

// Small wrapper around the Spotify Web API: adds the token, retries once on an
// expired token, waits on rate limits and turns error responses into exceptions.
export async function api(path, opts = {}, attempt = 0) {
  const { method = 'GET', query, body, forceRefresh = false } = opts;
  const url = new URL(path.startsWith('http') ? path : BASE + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    }
  }
  const token = await getToken(forceRefresh);
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && attempt < 1) return api(path, { ...opts, forceRefresh: true }, attempt + 1);
  if (res.status === 429 && attempt < 2) {
    const wait = (Number(res.headers.get('Retry-After')) || 1) * 1000;
    await new Promise((r) => setTimeout(r, Math.min(wait, 10000)));
    return api(path, opts, attempt + 1);
  }

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Spotify returned an error (${res.status})`);
    err.status = res.status;
    err.reason = data?.error?.reason;
    throw err;
  }
  return data;
}

// Playlist entries: newer API versions return `item`, older ones `track`.
export async function playlistItems(id, nextUrl) {
  if (nextUrl) return api(nextUrl);
  try {
    return await api(`/playlists/${id}/tracks`, { query: { limit: 50 } });
  } catch (e) {
    if (e.status === 404 || e.status === 410) return api(`/playlists/${id}/items`, { query: { limit: 50 } });
    throw e;
  }
}

export function entryTrack(entry) {
  const t = entry?.track || entry?.item;
  return t && t.type === 'track' ? t : null;
}

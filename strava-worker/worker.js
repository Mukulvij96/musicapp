// Strava login helper for "Vibe by Mukul" (Cloudflare Worker).
//
// Strava requires a client secret to finish a login, and a secret must never be
// put in a public website. This tiny worker holds the secret and does only two
// things: finish/refresh the Strava login, and (as a fallback) pass read-only
// API requests through. It stores nothing.
//
// Settings → Variables and Secrets in Cloudflare:
//   STRAVA_CLIENT_ID      your Strava app's Client ID           (Text)
//   STRAVA_CLIENT_SECRET  your Strava app's Client Secret       (Secret)
//   ALLOWED_ORIGINS       https://mukulvij96.github.io,http://127.0.0.1:5173   (Text)

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const originOk = allowed.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': originOk ? origin : allowed[0] || '',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    const json = (body, status = 200) =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!originOk) return json({ error: 'This website is not in ALLOWED_ORIGINS.' }, 403);
    if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET) {
      return json({ error: 'Set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET in the worker settings.' }, 500);
    }

    const url = new URL(request.url);

    if (url.pathname === '/token' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const grant = body.grant_type;
      if (grant !== 'authorization_code' && grant !== 'refresh_token') return json({ error: 'Unsupported grant_type' }, 400);
      const form = new URLSearchParams({
        client_id: env.STRAVA_CLIENT_ID,
        client_secret: env.STRAVA_CLIENT_SECRET,
        grant_type: grant,
      });
      if (grant === 'authorization_code') form.set('code', String(body.code || ''));
      else form.set('refresh_token', String(body.refresh_token || ''));
      const res = await fetch('https://www.strava.com/oauth/token', { method: 'POST', body: form });
      return json(await res.text(), res.status);
    }

    if (url.pathname.startsWith('/api/') && request.method === 'GET') {
      const res = await fetch(`https://www.strava.com/api/v3${url.pathname.slice(4)}${url.search}`, {
        headers: { Authorization: request.headers.get('Authorization') || '' },
      });
      return json(await res.text(), res.status);
    }

    return json({ ok: true, hint: 'Vibe Strava helper is running.' }, url.pathname === '/' ? 200 : 404);
  },
};

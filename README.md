# Vibe by Mukul

A personal, retro record-player style music app for your own Spotify account. It works on a laptop and on a phone, and you can add it to your phone's home screen like an app.

- **Home:** “Your story” (your #1 artist, the song on repeat, your sound, your era, recent listening), plus recently spun, top tracks, artists and playlists
- **Search:** songs, artists, albums and playlists
- **Crate (library):** playlists, Liked Songs, saved albums, followed artists
- **Runs (Strava):** running totals (last 4 weeks, this year, all time), a 12-week distance chart, and a table of every run and workout, including ones from the iPhone Workout app once Strava syncs them
- **Player:** a floating pill with a spinning record that opens into a turntable, with play/pause, next/previous, seek, shuffle, repeat, volume, like, and choosing which device plays
- **Laptop:** the browser plays music itself
- **Phone:** works as a remote for the Spotify app (phone browsers can't play Spotify audio directly)

It's plain HTML, CSS and JavaScript with no build step and no server. You log in to Spotify directly from the browser (Authorization Code with PKCE), so no secret key is stored anywhere.

> Playback needs **Spotify Premium**, because that's a Spotify rule for apps that control playback. On a free account you can still browse and search.

---

## 1. Create your Spotify app (once)

1. Go to <https://developer.spotify.com/dashboard> and log in.
2. Click **Create app**. Any name and description work. Under "Which API/SDKs are you planning to use?", tick **Web API** and **Web Playback SDK**.
3. Under **Redirect URIs**, add both of these (replace the GitHub username if needed):
   - `https://mukulvij96.github.io/musicapp/` (for the hosted site, phone and laptop)
   - `http://127.0.0.1:5173/` (for running it on your laptop)

   Spotify only accepts `https://` addresses or `http://127.0.0.1`. `http://localhost` is **not** accepted.
4. Save, then copy the **Client ID**.
5. Optional but handy: paste the Client ID into [`config.js`](config.js) and push. You then won't have to type it on each device. A Client ID isn't secret.

New Spotify apps start in *development mode*. That's fine for personal use, but if Spotify says your account isn't allowed, open your app in the dashboard, go to **User Management** and add your own Spotify email.

## 2. Use it on your phone and laptop (GitHub Pages)

This repo includes a workflow (`.github/workflows/pages.yml`) that publishes the site on every push to `main`.

1. On GitHub, open the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Push to `main` (or re-run the "Deploy to GitHub Pages" workflow from the **Actions** tab).
3. Open **https://mukulvij96.github.io/musicapp/** on your laptop or phone.

**On your phone:** open the site in Safari (iPhone) or Chrome (Android), then use **Share → Add to Home Screen**. To play music, open the Spotify app once so the phone shows up as a device, then tap a song in Vibe. If it asks where to play, pick your phone.

## Connect Strava (Runs tab)

Strava's login needs a **client secret**, and a secret must never go in a public website. So a tiny free helper on Cloudflare finishes the login (`strava-worker/worker.js`). It stores nothing and only works for your own site.

1. **Create a Strava API app** at <https://www.strava.com/settings/api>. Set **Authorization Callback Domain** to `mukulvij96.github.io` and note the **Client ID** and **Client Secret**.
2. **Create the helper:** in the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Workers & Pages → Create → Start with Hello World**, name it `vibe-strava`, and click **Deploy**. Then click **Edit code**, paste in everything from `strava-worker/worker.js`, and click **Deploy** again.
3. In the worker's **Settings → Variables and Secrets**, add:
   - `STRAVA_CLIENT_ID` (Text): your Client ID
   - `STRAVA_CLIENT_SECRET` (Secret): your Client Secret
   - `ALLOWED_ORIGINS` (Text): `https://mukulvij96.github.io,http://127.0.0.1:5173`
4. Open the **Runs** tab, enter the Client ID and the worker address (`https://vibe-strava.<you>.workers.dev`), and click **Save and connect Strava**.
5. Optional: put both values in `config.js` under `strava`, so every device has them.

**Apple Workout app → Strava:** in the Strava iPhone app, go to **Settings → Applications, Services, and Devices → Health** and allow Strava to read workouts. Runs and workouts you record in the Workout app then show up in Vibe a minute or two after you finish. Live stats during a workout aren't possible: Apple only shares Health data with native iPhone apps, and Strava has no live-activity API.

## iPhone app (optional)

The `ios/` folder holds a small native iPhone app that shows this site full-screen and adds an **Apple Health** tab (workouts, daily activity, near-live heart rate). See [ios/README.md](ios/README.md) for how to build it on a Mac.

## 3. Run it on your laptop only

You need any static file server. With Python, which most laptops already have, run this from the project folder:

```bash
python3 -m http.server 5173 --bind 127.0.0.1
```

Then open **http://127.0.0.1:5173/** (not `localhost`).

## Project layout

```
index.html            page shell (top tabs, floating record player)
config.js             optional Client ID
css/style.css         retro vinyl theme, phone layout at <= 720px
js/auth.js            Spotify login (PKCE) and token refresh
js/api.js             Web API helper
js/player.js          playback: in-browser player + Spotify Connect remote
js/app.js             pages (home, search, library, playlist, album, artist, settings)
js/runs.js            Runs tab: Strava totals, weekly chart, activity table
js/strava.js          Strava login and API helper
strava-worker/        the Cloudflare login helper for Strava
js/icons.js           inline SVG icons
manifest.webmanifest  "Add to Home Screen" support
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `INVALID_CLIENT: Invalid redirect URI` | The address in the browser must match a Redirect URI in your Spotify app exactly, including the trailing `/`. |
| "Playing in the browser needs Spotify Premium" | Browser playback is Premium-only. |
| Nothing plays on the phone | Open the Spotify app, play any song for a second, then tap **Devices → Refresh** in Vibe. |
| Runs tab: “Could not reach your Strava login helper” | Check the worker address, and that `ALLOWED_ORIGINS` includes the exact site address (no trailing slash). |
| Some playlists show an error | Spotify limits what new developer apps can read (for example some Spotify-made playlists). Your own playlists work. |

Vibe is a personal project. It isn't affiliated with Spotify, and music and artwork are provided by the Spotify Web API.

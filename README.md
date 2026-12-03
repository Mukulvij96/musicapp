# Vibe by Mukul

A personal, retro record-player style music app for your own Spotify account. It works on a laptop and on a phone, and you can add it to your phone's home screen like an app.

- **Home:** “Your story” (your #1 artist, the song on repeat, your sound, your era, recent listening), plus recently spun, top tracks, artists and playlists
- **Search:** songs, artists, albums and playlists
- **Crate (library):** playlists, Liked Songs, saved albums, followed artists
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
js/icons.js           inline SVG icons
manifest.webmanifest  "Add to Home Screen" support
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `INVALID_CLIENT: Invalid redirect URI` | The address in the browser must match a Redirect URI in your Spotify app exactly, including the trailing `/`. |
| "Playing in the browser needs Spotify Premium" | Browser playback is Premium-only. |
| Nothing plays on the phone | Open the Spotify app, play any song for a second, then tap **Devices → Refresh** in Vibe. |
| Some playlists show an error | Spotify limits what new developer apps can read (for example some Spotify-made playlists). Your own playlists work. |

Vibe is a personal project. It isn't affiliated with Spotify, and music and artwork are provided by the Spotify Web API.

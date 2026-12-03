# Vibe for iPhone

A small native iPhone app that shows the Vibe website full-screen and adds **Apple Health**:
a **Health** tab with today's steps, energy and exercise, your recent workouts (including ones
from the Workout app and Apple Watch), and heart rate that updates as your watch syncs it.

Everything else (Spotify, Strava Runs, the retro design) is the same website, so updates you
push to GitHub appear in the app automatically. Only changes inside this `ios/` folder need a rebuild.

## What you need

- A Mac with **Xcode** (free in the Mac App Store). Open it once after installing so it can finish setting up.
- **Homebrew** (from <https://brew.sh>), to install XcodeGen, which creates the Xcode project from `project.yml`.
- Your iPhone and a USB cable.
- An Apple ID. A free one works, but see the note on the 7-day limit below.

## Build and install (about 10 minutes the first time)

1. Install XcodeGen:
   ```bash
   brew install xcodegen
   ```
2. Get the code and generate the Xcode project:
   ```bash
   git clone https://github.com/Mukulvij96/musicapp.git
   cd musicapp/ios
   xcodegen
   open Vibe.xcodeproj
   ```
3. In Xcode, click **Vibe** (the blue icon at the top left) → target **Vibe** → **Signing & Capabilities**:
   - **Team:** choose your Apple ID. If it's not listed, choose **Add an Account…** and sign in. Free Apple IDs show as "(Personal Team)".
   - If Xcode says the bundle identifier is unavailable, change `com.mukulvij.vibe` to something unique, such as `com.mukulvij.vibe2`.
   - **HealthKit** should already be listed under capabilities. If not, click **+ Capability** and add **HealthKit**.
4. Connect your iPhone with the cable and unlock it. At the top of Xcode, pick your iPhone as the run destination.
5. Press **▶ Run** (or Cmd + R).
   - The first time, your iPhone may ask you to turn on **Developer Mode**: **Settings → Privacy & Security → Developer Mode**. The phone restarts.
   - If the app won't open with "Untrusted Developer", go to **Settings → General → VPN & Device Management**, tap your Apple ID and choose **Trust**.
6. In the app, log in to Spotify and Strava once (use email and password; "Continue with Google/Apple" may not work inside an app), then open the **Health** tab and allow access.

## Good to know

- **Free Apple ID:** the app stops opening after **7 days**. Plug in your phone and press Run in Xcode again to renew it. A paid Apple Developer account ($99/year) removes this limit and lets you install through TestFlight.
- **Heart rate is "near live":** during a workout your Apple Watch sends heart rate to the iPhone every few minutes, so the Health tab updates in steps rather than every second. Apple doesn't let other apps see the Workout app's live screen.
- **Music** still plays through the Spotify app. Vibe controls it, like on the website.
- If Health shows nothing: **Settings → Health → Data Access & Devices → Vibe** and turn everything on.

## Files

```
project.yml              XcodeGen project (bundle id, HealthKit, iOS 16+)
Vibe/VibeApp.swift       app entry point
Vibe/ContentView.swift   full-screen web view of the Vibe site
Vibe/HealthBridge.swift  reads Apple Health and sends it to the page
Vibe/Assets.xcassets     app icon and launch colour
```

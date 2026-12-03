# Run Atlas

Every place you've run, on one globe. Tap a shoe to fly into a city, then into a run.

**Website:** https://yourpraharsh.github.io/run-atlas/  ·  Demo run with simulated GPS: add `?demo` to the address.
**Android app:** https://github.com/yourpraharsh/run-atlas/releases/latest/download/RunAtlas.apk

- Add runs from screenshots, or record one live with your phone's GPS.
- During a run: big distance, pace now and average, km splits with voice and vibration, auto-pause,
  screen lock, and the track drawn as you go.
- Without accounts, runs are saved on the device. With accounts (below), they're saved to your
  account and shared with friends.

## Install the Android app

Open the **Android app** link above on the phone, download `RunAtlas.apk`, open it and allow
"Install unknown apps" for your browser when asked. Newer builds install over the old one and keep your runs.
On Xiaomi/Redmi/POCO, OnePlus, Oppo, Vivo, Realme and some Samsungs, set
Settings → Apps → Run Atlas → Battery → **Unrestricted** so runs keep recording with the screen off.

## Turn on sign-up, accounts and the database (Supabase, free)

1. Create a project at supabase.com (region **Mumbai**).
2. **SQL Editor → New query:** paste all of `supabase/schema.sql` → **Run**. This creates profiles,
   friends, runs, tags, the daily screenshot-reading limit, the privacy rules and the private
   `screenshots` storage bucket.
3. **Edge Functions → Deploy a new function → Via editor:** name it `api`, paste
   `supabase/functions/api/index.ts`, deploy.
4. **Edge Functions → Secrets:** add `ANTHROPIC_API_KEY` (from console.anthropic.com). This is what
   reads run screenshots. Optional: `AI_DAILY_LIMIT` (default 40 per person per day).
5. **Authentication → Sign In / Providers → Email:** on by default. For testing with friends you can
   turn off **Confirm email**. If you keep it on, set **Authentication → URL Configuration → Site URL**
   to the website address above.
6. **Project Settings → API keys:** copy the **Project URL** and the **publishable (anon) key** into
   `src/config.json` here on GitHub (pencil icon → edit → Commit changes):
   ```json
   { "supabaseUrl": "https://YOURPROJECT.supabase.co", "supabaseAnonKey": "your publishable key" }
   ```
   Never put the secret/service key in this file: everything here is public.

Committing `config.json` rebuilds both the website and the app (about 5 minutes). Both then open
on a sign-in screen, and screenshot reading works for signed-in people.

## How it's built

`.github/workflows/build.yml` runs `scripts/ci_build.sh` on every push: it rebuilds the map data from
public sources at pinned versions, builds the website and publishes it to GitHub Pages, and builds the
Android app (Capacitor 8) and publishes it as a release. The phone features live in `src/native.js`;
the Android project is generated fresh each build from `app/` (settings, icons, permissions).
The app is signed with the repo's own debug key (`app/debug.keystore`), which is fine for sharing
the APK. For the Play Store, build a release bundle signed with a private upload key that is not in this repo.

| Data | Source |
|---|---|
| World countries and coastlines | `world-atlas` 2.0.2 (Natural Earth, public domain) |
| Detailed coastline | the same, simplified with `mapshaper` 0.6.102 |
| City list | `all-the-cities` 3.1.0 (GeoNames, CC BY 4.0) |
| India highways, rivers, lakes | Natural Earth (public domain) |
| Bengaluru streets, parks, lakes, rail | © OpenStreetMap contributors (ODbL), via the MIT-licensed `nehalgajraj/bangaloreTraffic` pipeline |
| Street map tiles in city and run views (outside Bengaluru) | Esri World Dark Gray Canvas: © Esri, HERE, Garmin, © OpenStreetMap contributors |

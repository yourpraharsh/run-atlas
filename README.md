# Run Atlas

Every place you've run, on one globe. Tap a shoe to fly into a city, then into a run.

**Live:** https://yourpraharsh.github.io/run-atlas/  ·  Demo run with simulated GPS: add `?demo` to the address.

- Add runs from screenshots (typed in on this site), or record one live with your phone's GPS.
- During a run: big distance, pace now and average, km splits with voice and vibration, auto-pause,
  screen lock, hold to finish, and the track drawn as you go.
- Runs are saved in your browser on this device.

## How this site is built

`.github/workflows/deploy.yml` builds the page from `src/` on every push and publishes it to GitHub Pages.
The map data is rebuilt from public sources at pinned versions (see `scripts/`):

| Data | Source |
|---|---|
| World countries and coastlines | `world-atlas` 2.0.2 (Natural Earth, public domain) |
| Detailed coastline | the same, simplified with `mapshaper` 0.6.102 |
| City list | `all-the-cities` 3.1.0 (GeoNames, CC BY 4.0) |
| India highways, rivers, lakes | Natural Earth (public domain) |
| Bengaluru streets, parks, lakes, rail | © OpenStreetMap contributors (ODbL), via the MIT-licensed `nehalgajraj/bangaloreTraffic` pipeline |
| Street map tiles in city and run views (outside Bengaluru) | Esri World Dark Gray Canvas: © Esri, HERE, Garmin, © OpenStreetMap contributors |

Accounts, cloud storage and screenshot reading need the Supabase + Netlify setup (not part of this site).
`src/config.json` keeps screenshot reading off here.

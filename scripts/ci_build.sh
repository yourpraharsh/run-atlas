# Builds everything from public sources at pinned versions: the map data, the website (_site/)
# and the Android app (RunAtlas.apk). Run from the repo root; GitHub Actions does this on every push.
set -euo pipefail
ROOT=$PWD
npm i --no-save --no-audit --no-fund world-atlas@2.0.2 all-the-cities@3.1.0 mapshaper@0.6.102 esbuild@0.24.2 d3@7.8.5 topojson@3.0.2 \
  @supabase/supabase-js@2.120.0 @capacitor/core@8.3.7 @capacitor/app@8.1.2 @capacitor/haptics@8.0.2 @capacitor/local-notifications@8.3.1 \
  @capacitor-community/background-geolocation@1.3.2 @capacitor-community/keep-awake@8.0.1 @capacitor-community/text-to-speech@8.0.2
pip install -q shapely==2.1.2 pillow

# Map data
NE=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson
mkdir -p ne data
for f in ne_10m_admin_0_countries_ind ne_10m_lakes ne_10m_rivers_lake_centerlines ne_10m_roads; do curl -fsSL "$NE/$f.geojson" -o "ne/$f.geojson"; done
curl -fsSL https://raw.githubusercontent.com/nehalgajraj/bangaloreTraffic/592ef0dd5c19b0eed9d2d3b0f8e3f5a4021b86de/pipeline/roads.json -o roads.json
cp node_modules/world-atlas/countries-110m.json data/world110.json
cp node_modules/world-atlas/countries-50m.json data/world50.json
npx mapshaper -i node_modules/world-atlas/land-10m.json -simplify 20% -o land10raw.json format=topojson quantization=200000
python3 scripts/land_fix.py land10raw.json data/land10.json
node scripts/cities.js data/cities.json
python3 scripts/india.py ne data/india.json
python3 scripts/blr.py roads.json data/blr.json

# Phone app page (also builds native.bundle.js), then the website with the same accounts bundle
python3 scripts/build_app.py data
python3 scripts/build_pages.py data _site

# Android app
cd app
npm install --no-audit --no-fund
npx cap add android
cp overlay/AndroidManifest.xml android/app/src/main/
cp -r overlay/res/. android/app/src/main/res/
python3 ../scripts/android_res.py
npx cap sync android
N=${GITHUB_RUN_NUMBER:-1}
sed -i "s/versionCode 1$/versionCode $N/; s/versionName \"1.0\"/versionName \"1.0.$N\"/" android/app/build.gradle
mkdir -p ~/.android && cp debug.keystore ~/.android/debug.keystore   # same signature every build, so updates install over the old app
cd android && ./gradlew assembleDebug --no-daemon --console=plain
cp app/build/outputs/apk/debug/app-debug.apk "$ROOT/RunAtlas.apk"
echo "Built RunAtlas.apk (version 1.0.$N)"

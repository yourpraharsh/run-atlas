/* ================= Live tracking ================= */
// Device layer: the Android/iPhone app provides window.RANative (background GPS, voice, vibration, screen-on).
// In a browser the same calls fall back to web APIs.
const DEV = (() => {
  const N = window.RANative;
  let wake = null;
  return {
    native: !!(N && N.isNative),
    watch(onFix, onErr) {
      if (DEMO) return demoGps(onFix);
      if (N && N.isNative) return N.watchLocation(onFix, onErr);
      if (!("geolocation" in navigator)) { onErr({ code: "unsupported" }); return null; }
      const id = navigator.geolocation.watchPosition(p => onFix({
        lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, alt: p.coords.altitude,
        speed: p.coords.speed, t: p.timestamp || Date.now()
      }), e => onErr({ code: e && e.code === 1 ? "denied" : "nofix" }), { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
      return () => navigator.geolocation.clearWatch(id);
    },
    async keepAwake(on) {
      if (N && N.isNative) return N.keepAwake(on);
      try {
        if (on && !wake && "wakeLock" in navigator && document.visibilityState === "visible") { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); }
        if (!on && wake) { await wake.release(); wake = null; }
      } catch {}
    },
    buzz(kind) {
      if (N && N.isNative) return N.haptic(kind);
      try { navigator.vibrate && navigator.vibrate(kind === "split" ? [80, 60, 80] : kind === "long" ? 300 : 40); } catch {}
    },
    say(text) {
      if (N && N.isNative) return N.speak(text);
      try { if ("speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(text); u.lang = "en-IN"; u.rate = 1; speechSynthesis.cancel(); speechSynthesis.speak(u); } } catch {}
    }
  };
})();

function demoGps(onFix) {
  // Walk the Cubbon Park outline at about 5:20 /km (virtual time), with a short stop at 1.3 km to show auto-pause
  let ring = null;
  try {
    const r = parkRoute("Cubbon Park"), kx = KMDEG * Math.cos(r.anchor[0] * Math.PI / 180);
    ring = r.pts.map(([e, n]) => [r.anchor[0] + n / KMDEG, r.anchor[1] + e / kx]);
  } catch {}
  if (!ring || ring.length < 3) ring = [[12.9763, 77.5929], [12.9800, 77.5960], [12.9770, 77.6000], [12.9730, 77.5970]];
  const seg = []; let total = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], d = haversineKm(a[0], a[1], b[0], b[1]); seg.push([a, b, total, d]); total += d; }
  const at = km => { km = ((km % total) + total) % total; const s = seg.find(x => km <= x[2] + x[3]) || seg[seg.length - 1]; const u = s[3] ? (km - s[2]) / s[3] : 0; return [s[0][0] + (s[1][0] - s[0][0]) * u, s[0][1] + (s[1][1] - s[0][1]) * u]; };
  let km = 0, last = clock(), stopUntil = 0, stopped = false;
  const jitter = () => (Math.random() - 0.5) * 0.000015;
  const iv = setInterval(() => {
    const now = clock(), dt = (now - last) / 1000; last = now;
    const moving = T.phase === "running" || T.phase === "auto";
    if (moving && !stopped && km > 1.3) { stopped = true; stopUntil = now + 60000; }
    let speed = 0;
    if (moving && now > stopUntil) { speed = 3.1 + Math.sin(now / 40000) * 0.35; km += speed * dt / 1000; }
    const [lat, lng] = at(km);
    onFix({ lat: lat + jitter(), lng: lng + jitter(), acc: 6 + Math.random() * 3, alt: 905 + Math.sin(km * 3) * 6, speed, t: now });
  }, 250);
  return () => clearInterval(iv);
}

const TRACK_KEY = "runatlas-live-run";
// Demo run: in the claude.ai preview (no location access) or with ?demo in the address, GPS is simulated
// around Cubbon Park at 10x speed so the whole run experience can be seen in a few minutes.
const DEMO = !!window.claude || /[?&]demo\b/.test(location.search);
const DEMO_SPEED = 10;
const clock = (() => { const r0 = Date.now(); return () => DEMO ? r0 + (Date.now() - r0) * DEMO_SPEED : Date.now(); })();
const T = {
  phase: "off",          // off | ready | countdown | running | paused | auto | summary
  view: "map", locked: false, stopWatch: null, fix: null, pts: [], dist: 0, movingMs: 0, resumedAt: 0, startWall: 0,
  splits: [], splitAtMs: 0, splitAtKm: 0, lastPt: null, tick: null, lastPan: 0, recent: [], error: null,
  still: 0, stillSince: 0, opts: { voice: true, autoPause: true }
};
try { Object.assign(T.opts, JSON.parse(localStorage.getItem("runatlas-run-opts") || "{}")); } catch {}
const saveOpts = () => { try { localStorage.setItem("runatlas-run-opts", JSON.stringify(T.opts)); } catch {} };
const isMoving = () => T.phase === "running";
function trackElapsed() { return T.movingMs + (isMoving() ? clock() - T.resumedAt : 0); }
const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.2"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2"/></svg>';
const ICON_LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
const ICON_FLAG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>';

function trackShell() {
  let el = document.getElementById("runScreen");
  if (!el) {
    el = h("section", { id: "runScreen", class: "runscreen view-map", "aria-label": "Run in progress" });
    document.body.append(el);
    const rc = h("button", { class: "tp-recenter", id: "trackRecenter", "aria-label": "Centre the map on me", html: ICON_TRACK });
    rc.addEventListener("click", () => { T.lastPan = 0; if (T.fix) followFix(true); });
    document.body.append(rc);
  }
  return el;
}
function startTracking() {
  closeSheet("#addSheet");
  Object.assign(T, { phase: "ready", view: "map", locked: false, fix: null, pts: [], dist: 0, movingMs: 0, resumedAt: 0, startWall: 0,
    splits: [], splitAtMs: 0, splitAtKm: 0, lastPt: null, lastPan: 0, recent: [], error: null, still: 0, stillSince: 0 });
  stopSpin(); cancelZoom();
  state.mode = "track";
  trackShell(); clearMarkers(); renderTrack(); showChrome(); layout(); draw();
  T.stopWatch = DEV.watch(onFix, onFixError);
  clearInterval(T.tick); T.tick = setInterval(tickTrack, 1000);
}
function onFixError(err) {
  if (err && (err.code === "denied" || err.code === "unsupported")) { T.error = err.code; renderTrack(); }
  else if (!T.fix && T.phase === "ready") { T.error = "nofix"; renderTrack(); }
}
function followFix(force) {
  if (!force && Date.now() - T.lastPan < 8000) return;
  if (T.view !== "map" && !force) return;
  if (!force && anim) return;                       // let a camera flight finish before following again
  const target = Math.max(V.scale, 160 * 6371);
  if (force || V.scale < 50 * 6371) flyTo([-T.fix.lng, -T.fix.lat], target, 900); else { V.rot = [-T.fix.lng, -T.fix.lat, 0]; requestDraw(); }
}
function onFix(f) {
  const first = !T.fix; T.fix = f;
  if (T.error === "nofix") { T.error = null; renderTrack(); }
  if (first) { followFix(true); renderTrack(); }
  const live = T.phase === "running" || T.phase === "auto";
  if (live && f.acc <= 35) {
    if (!T.lastPt) { T.pts.push(f); T.lastPt = f; }
    else {
      const dKm = haversineKm(T.lastPt.lat, T.lastPt.lng, f.lat, f.lng), dt = Math.max(0.5, (f.t - T.lastPt.t) / 1000);
      const speed = f.speed != null && f.speed >= 0 ? f.speed : dKm * 1000 / dt;
      if (T.opts.autoPause) autoPauseCheck(speed, f.t);
      if (T.phase === "running" && dKm * 1000 >= Math.max(3, f.acc * 0.25) && dKm * 1000 / dt < 9) {   // ignore jitter and impossible jumps
        T.dist += dKm; T.pts.push(f); T.lastPt = f;
        T.recent.push([f.t, T.dist]); while (T.recent.length && f.t - T.recent[0][0] > 30000) T.recent.shift();
        const el = trackElapsed();
        while (T.dist - T.splitAtKm >= 1) {
          const sp = { km: T.splits.length + 1, paceSec: Math.round((el - T.splitAtMs) / 1000) };
          T.splits.push(sp); T.splitAtKm += 1; T.splitAtMs = el; announceSplit(sp);
        }
      } else if (T.phase === "auto") T.lastPt = f;
    }
  }
  if (state.mode === "track") { followFix(false); requestDraw(); updateTrackNumbers(); }
}
function autoPauseCheck(speed, t) {
  if (T.phase === "running") {
    if (speed < 0.6) { if (!T.stillSince) T.stillSince = t; if (t - T.stillSince > 7000) setPhase("auto"); }
    else T.stillSince = 0;
  } else if (T.phase === "auto" && speed > 1.3) { T.stillSince = 0; setPhase("running"); }
}
function setPhase(p) {
  const was = T.phase;
  if (was === "running" && p !== "running") T.movingMs += clock() - T.resumedAt;
  if (p === "running" && was !== "running") { T.resumedAt = clock(); T.lastPt = null; T.recent = []; }
  T.phase = p;
  if (p === "auto") { DEV.buzz("tap"); if (T.opts.voice) DEV.say("Auto paused"); }
  if (p === "running" && was === "auto") { DEV.buzz("tap"); if (T.opts.voice) DEV.say("Resumed"); }
  renderTrack(); snapshotTrack();
}
function announceSplit(sp) {
  const prev = T.splits[T.splits.length - 2];
  const diff = prev ? sp.paceSec - prev.paceSec : null;
  DEV.buzz("split");
  if (T.opts.voice) {
    const el = Math.round(trackElapsed() / 1000), mm = Math.floor(el / 60), hh = Math.floor(mm / 60);
    const spk = s => `${Math.floor(s / 60)} minutes ${s % 60} seconds`;
    DEV.say(`${sp.km} kilometre${sp.km > 1 ? "s" : ""}. Time ${hh ? hh + " hours " : ""}${mm % 60} minutes. Last kilometre ${spk(sp.paceSec)}${diff != null && Math.abs(diff) >= 3 ? `, ${Math.abs(diff)} seconds ${diff < 0 ? "faster" : "slower"}` : ""}.`);
  }
  const b = h("div", { class: "splitbanner", role: "status" }, h("b", null, `KM ${sp.km}`),
    h("span", null, `${fmtPace(sp.paceSec)} /km`, diff != null && Math.abs(diff) >= 1 ? ` · ${Math.abs(diff)} s ${diff < 0 ? "faster" : "slower"}` : ""));
  document.body.append(b); setTimeout(() => b.remove(), 5000);
}
function gpsQuality() {
  if (!T.fix) return ["", "Finding GPS…"];
  const a = T.fix.acc;
  return a <= 15 ? ["good", `GPS good · ±${Math.round(a)} m`] : a <= 35 ? ["fair", `GPS fair · ±${Math.round(a)} m`] : ["weak", `Weak GPS · ±${Math.round(a)} m`];
}
function currentPaceSec() {
  if (T.recent.length < 2) return null;
  const [t0, d0] = T.recent[0], [t1, d1] = T.recent[T.recent.length - 1];
  return d1 - d0 > 0.02 ? (t1 - t0) / 1000 / (d1 - d0) : null;
}
function statusChip() {
  if (T.phase === "running") return h("span", { class: "rs-chip rec" }, h("i"), "Recording");
  if (T.phase === "auto") return h("span", { class: "rs-chip paused" }, h("i"), "Auto-paused");
  if (T.phase === "paused") return h("span", { class: "rs-chip paused" }, h("i"), "Paused");
  const [q, txt] = gpsQuality(); return h("span", { class: "rs-chip " + q, id: "rsGps" }, h("i"), txt);
}
function holdButton(cls, label, icon, ms, onDone) {
  const b = h("button", { class: `rs-side hold ${cls}`, style: `--hold:${ms}ms`, "aria-label": label + " (press and hold)" }, icon ? h("span", { html: icon }) : null, h("span", null, label));
  let timer = null;
  const start = e => { e.preventDefault(); b.classList.add("holding"); DEV.buzz("tap"); timer = setTimeout(() => { b.classList.remove("holding"); DEV.buzz("long"); onDone(); }, ms); };
  const stop = () => { b.classList.remove("holding"); clearTimeout(timer); };
  b.addEventListener("pointerdown", start); ["pointerup", "pointerleave", "pointercancel"].forEach(ev => b.addEventListener(ev, stop));
  b.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) start(e); });
  b.addEventListener("keyup", stop);
  return b;
}
function renderTrack() {
  if (state.mode !== "track") return;
  const R = trackShell();
  const running = ["running", "paused", "auto"].includes(T.phase);
  R.className = "runscreen " + (T.view === "stats" && running ? "view-stats" : "view-map");
  const rcb = document.getElementById("trackRecenter"); if (rcb) rcb.style.display = T.view === "stats" && running ? "none" : "";
  R.replaceChildren();
  let scrim = document.getElementById("rsScrim");
  if (T.phase === "ready" && !T.error) { if (!scrim) document.body.append(h("div", { class: "rs-scrim", id: "rsScrim", "aria-hidden": "true", onclick: () => endTracking() })); }
  else if (scrim) scrim.remove();
  if (T.error) {
    const msg = T.error === "denied" ? (window.claude ? "This preview can't use your location. Tracking works in the hosted app and the phone app." : DEV.native ? "Location permission is off. Allow location for Run Atlas in Settings, then try again." : "Location is turned off for this page. Allow location in your browser settings, then try again.")
      : T.error === "unsupported" ? "This browser can't share your location." : "No GPS signal yet. Step outside or near a window.";
    R.append(h("p", { class: "rs-msg" }, msg), h("div", { class: "tp-actions" },
      h("button", { class: "rp-btn", onclick: () => endTracking() }, "Close"),
      T.error !== "unsupported" ? h("button", { class: "rp-btn rp-btn--volt", onclick: () => { endTracking(true); startTracking(); } }, "Try again") : null));
    layout(); draw(); return;
  }
  const top = h("div", { class: "rs-top" }, h("div", { style: "display:flex;gap:6px;align-items:center" }, statusChip(), DEMO ? h("span", { class: "rs-chip", style: "background:#D4F03A;color:#08111E;font-weight:600" }, "DEMO") : null));
  if (running) {
    const seg = h("div", { class: "rs-seg", role: "group", "aria-label": "View" },
      h("button", { "aria-pressed": String(T.view === "stats"), onclick: () => { T.view = "stats"; renderTrack(); } }, "Stats"),
      h("button", { "aria-pressed": String(T.view === "map"), onclick: () => { T.view = "map"; renderTrack(); T.lastPan = 0; if (T.fix) followFix(true); } }, "Map"));
    top.append(seg);
  }
  R.append(top);

  if (T.phase === "ready") {
    R.append(h("div", { class: "rs-compact" },
      h("div", null, h("b", { style: "color:#D4F03A" }, "0.00"), h("span", null, "km")),
      h("div", null, h("b", null, "0:00"), h("span", null, "time")),
      h("div", null, h("b", null, "–"), h("span", null, "pace /km"))));
    const opt = (key, label) => h("button", { class: "rs-opt", "aria-pressed": String(!!T.opts[key]), onclick: () => { T.opts[key] = !T.opts[key]; saveOpts(); renderTrack(); } }, label);
    R.append(h("button", { class: "rs-start", id: "tpStart", disabled: !T.fix || T.fix.acc > 50, onclick: beginCountdown }, !T.fix ? "Waiting for GPS…" : T.fix.acc > 50 ? "GPS too weak" : "Start run"),
      h("button", { class: "rs-cancel", onclick: () => endTracking() }, "Cancel"),
      h("div", { class: "rs-opts" }, opt("voice", "Voice updates"), opt("autoPause", "Auto-pause")));
    R.append(h("p", { class: "rs-note" }, DEMO ? "Demo run: simulated GPS around Cubbon Park at 10× speed, so a km takes about 30 seconds. Tracking with your real location works in the phone app and on the website."
      : DEV.native ? "Tracking keeps going with the screen locked." : "In a browser, keep this screen open while you run."));
  } else if (running && T.view === "stats") {
    const mini = h("button", { class: "rs-mini", "aria-label": "Track covered so far. Opens the map", onclick: () => { T.view = "map"; renderTrack(); T.lastPan = 0; if (T.fix) followFix(true); } },
      h("canvas", { id: "tpMini" }), h("span", { class: "rs-mini__tag" }, "Track"));
    R.append(mini);
    R.append(h("div", { class: "rs-hero" },
      h("span", { class: "rs-label" }, "DISTANCE"),
      h("div", { class: "rs-dist" }, h("span", { id: "tpDist" }, T.dist.toFixed(2)), h("small", null, "KM")),
      h("div", { class: "rs-grid" },
        h("div", null, h("b", { id: "tpTime" }, "0:00"), h("span", null, "time")),
        h("div", null, h("b", { id: "tpPace", style: "color:#6FC3FF" }, "–"), h("span", null, "pace now /km")),
        h("div", null, h("b", { id: "tpAvg", style: "color:#FFD84D" }, "–"), h("span", null, "avg pace /km"))),
      h("div", { class: "rs-km" },
        h("div", { class: "rs-km__row" }, h("span", null, h("b", { id: "tpKmN" }, `KM ${T.splits.length + 1}`)), h("span", { id: "tpKmLeft" }, "")),
        h("div", { class: "rs-km__bar" }, h("i", { id: "tpKmBar", style: "width:0%" })),
        h("div", { class: "rs-last", id: "tpLast" }))));
  } else if (running) {
    R.append(h("div", { class: "rs-compact" },
      h("div", null, h("b", { id: "tpDist", style: "color:#D4F03A" }, T.dist.toFixed(2)), h("span", null, "km")),
      h("div", null, h("b", { id: "tpTime" }, "0:00"), h("span", null, "time")),
      h("div", null, h("b", { id: "tpAvg", style: "color:#FFD84D" }, "–"), h("span", null, "avg /km"))));
  }
  if (running) {
    const c = h("div", { class: "rs-controls" });
    if (T.phase === "paused") {
      c.append(h("button", { class: "rs-side rs-discardbtn", onclick: confirmDiscard }, h("span", { html: ICON_TRASH }), h("span", null, "Discard")),
        h("button", { class: "rs-main", "aria-label": "Resume", html: ICON_PLAY, onclick: () => { DEV.buzz("tap"); setPhase("running"); } }),
        finishButton());
    } else {
      c.append(h("button", { class: "rs-side", "aria-label": "Lock the screen", onclick: lockScreen }, h("span", { html: ICON_LOCK }), h("span", null, "Lock")),
        h("button", { class: "rs-main pause", "aria-label": "Pause", html: ICON_PAUSE, onclick: () => { DEV.buzz("tap"); setPhase("paused"); } }),
        T.phase === "auto" ? finishButton() : h("span"));
    }
    R.append(c);
  }
  updateTrackNumbers(); layout(); draw();
}
function finishButton() {
  return h("button", { class: "rs-side rs-finish", onclick: () => { DEV.buzz("tap"); finishTracking(); } }, h("span", { html: ICON_FLAG }), h("span", null, "Finish"));
}
// Asks first: a bottom sheet on phones, a centred dialog on wider screens (CSS decides). After discarding, Undo brings the run back paused.
function confirmDiscard() {
  DEV.buzz("tap");
  const back = document.activeElement;
  const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey); if (back && back.isConnected) back.focus(); };
  const onKey = e => { if (e.key === "Escape") close(); };
  const keep = h("button", { class: "rp-btn", onclick: close }, "Keep run");
  const wrap = h("div", { class: "rs-confirm", role: "dialog", "aria-modal": "true", "aria-labelledby": "rsConfirmTitle", onclick: e => { if (e.target === wrap) close(); } },
    h("div", { class: "rs-confirm__card" },
      h("h2", { id: "rsConfirmTitle" }, "Discard this run?"),
      h("p", null, `${T.dist.toFixed(2)} km in ${fmtDur(Math.round(trackElapsed() / 1000))} won't be saved.`),
      h("div", { class: "rs-confirm__actions" }, keep,
        h("button", { class: "rp-btn rs-confirm__danger", onclick: () => { close(); discardRun(); } }, "Discard"))));
  document.addEventListener("keydown", onKey);
  document.body.append(wrap); keep.focus();
}
function discardRun() {
  const s = { pts: T.pts.map(p => [p.lat, p.lng, p.t, p.alt]), dist: T.dist, movingMs: trackElapsed(), startWall: T.startWall,
    splits: T.splits.slice(), splitAtMs: T.splitAtMs, splitAtKm: T.splitAtKm };
  endTracking();
  const t = $("#toast");
  t.replaceChildren(h("span", null, "Run discarded"), h("button", { class: "toast__undo", onclick: () => { t.hidden = true; clearTimeout(toastTimer); restoreRun(s); } }, "Undo"));
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
}
function lockScreen() {
  T.locked = true;
  const veil = h("div", { class: "lockveil", id: "lockVeil", role: "dialog", "aria-label": "Screen locked" });
  veil.append(holdButton("hold--unlock", "Hold to unlock", ICON_LOCK, 900, () => { T.locked = false; veil.remove(); }));
  veil.addEventListener("pointerdown", e => { if (e.target === veil) e.preventDefault(); });
  document.body.append(veil);
}
function drawMiniTrack() {
  const cv = document.getElementById("tpMini"); if (!cv) return;
  const box = cv.parentElement.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(1, Math.round(box.width)), H = Math.max(1, Math.round(box.height));
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px"; }
  const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const pts = T.pts.slice(); if (T.fix) pts.push(T.fix);
  if (!pts.length) return;
  // Flat projection around the route, fitted into the box with padding; at least ~300 m across so a short start isn't a blob
  const lat0 = pts[0].lat, kx = KMDEG * Math.cos(lat0 * Math.PI / 180);
  const xy = pts.map(p => [(p.lng - pts[0].lng) * kx, -(p.lat - lat0) * KMDEG]);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of xy) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const span = Math.max(0.3, x1 - x0, (y1 - y0) * W / H), pad = 18;
  const k = Math.min((W - pad * 2) / span, (H - pad * 2) / Math.max(0.3 * H / W, y1 - y0, span * H / W));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, P = ([x, y]) => [W / 2 + (x - cx) * k, H / 2 + (y - cy) * k];
  const sp = xy.map(P);
  // faint grid for a sense of scale: one line per 100 m
  c.strokeStyle = "rgba(242,246,250,.05)"; c.lineWidth = 1;
  const step = 0.1 * k;
  if (step > 8) { for (let x = (W / 2 - cx * k) % step; x < W; x += step) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
                  for (let y = (H / 2 - cy * k) % step; y < H; y += step) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); } }
  c.lineCap = "round"; c.lineJoin = "round";
  if (sp.length > 1) {
    c.strokeStyle = "rgba(212,240,58,.22)"; c.lineWidth = 10; c.beginPath(); sp.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.stroke();
    c.strokeStyle = "#D4F03A"; c.lineWidth = 4; c.stroke();
  }
  const s0 = sp[0]; c.beginPath(); c.arc(s0[0], s0[1], 5.5, 0, 7); c.fillStyle = "#30D158"; c.fill(); c.lineWidth = 2; c.strokeStyle = "#fff"; c.stroke();
  const e = sp[sp.length - 1]; c.beginPath(); c.arc(e[0], e[1], 7, 0, 7); c.fillStyle = T.phase === "running" ? "#3BA6FF" : "#FFD84D"; c.fill(); c.lineWidth = 2.5; c.strokeStyle = "#fff"; c.stroke();
}
function updateTrackNumbers() {
  drawMiniTrack();
  if (state.mode !== "track" || T.error) return;
  const el = trackElapsed(), set = (id, v) => { const n = document.getElementById(id); if (n && n.textContent !== v) n.textContent = v; };
  set("tpTime", fmtDur(Math.round(el / 1000)) || "0:00");
  set("tpDist", T.dist.toFixed(2));
  const cp = T.phase === "running" ? currentPaceSec() : null; set("tpPace", cp && cp < 1800 ? fmtPace(cp) : "–");
  set("tpAvg", T.dist > 0.05 ? fmtPace(el / 1000 / T.dist) : "–");
  const intoKm = T.dist - T.splitAtKm;
  set("tpKmN", `KM ${T.splits.length + 1}`); set("tpKmLeft", `${Math.max(0, 1 - intoKm).toFixed(2)} km to go`);
  const bar = document.getElementById("tpKmBar"); if (bar) bar.style.width = Math.min(100, intoKm * 100).toFixed(1) + "%";
  const last = document.getElementById("tpLast");
  if (last && T.splits.length) {
    const s = T.splits[T.splits.length - 1], p = T.splits[T.splits.length - 2], d = p ? s.paceSec - p.paceSec : null;
    const txt = `Last km ${fmtPace(s.paceSec)}` + (d != null && d ? ` (${Math.abs(d)} s ${d < 0 ? "faster" : "slower"})` : "");
    if (last.dataset.t !== txt) { last.dataset.t = txt; last.replaceChildren("Last km ", h("b", null, fmtPace(s.paceSec)), d ? h("span", { class: d < 0 ? "faster" : "slower" }, ` ${d < 0 ? "▲" : "▼"} ${Math.abs(d)} s`) : ""); }
  }
  if (T.phase === "ready") {
    const [q, txt] = gpsQuality(), g = document.getElementById("rsGps"); if (g) { g.className = "rs-chip " + q; g.lastChild.textContent = txt; }
    const b = document.getElementById("tpStart");
    if (b) { b.disabled = !T.fix || T.fix.acc > 50; b.textContent = !T.fix ? "Waiting for GPS…" : T.fix.acc > 50 ? "GPS too weak" : "Start run"; }
  }
}
function tickTrack() {
  updateTrackNumbers();
  if (["running", "paused", "auto"].includes(T.phase) && Date.now() - (T.savedAt || 0) > 5000) snapshotTrack();
}
function beginCountdown() {
  T.phase = "countdown"; DEV.keepAwake(true);
  const ov = h("div", { class: "countdown", role: "status", "aria-live": "assertive" }, h("b", null, "3"), h("p", null, "Tap to start now"));
  document.body.append(ov);
  let n = 3; DEV.buzz("tap"); if (T.opts.voice) DEV.say("3");
  const go = () => {
    clearInterval(iv); ov.remove();
    T.startWall = clock(); T.view = "stats"; T.phase = "ready"; setPhase("running");
    DEV.buzz("long"); if (T.opts.voice) DEV.say("Run started");
  };
  const iv = setInterval(() => {
    n--; if (n <= 0) return go();
    ov.firstChild.replaceWith(h("b", null, String(n))); DEV.buzz("tap"); if (T.opts.voice) DEV.say(String(n));
  }, 1000);
  ov.addEventListener("click", go);
}
// Keep a copy while running so an app crash or a closed tab doesn't lose the run
function snapshotTrack() {
  T.savedAt = Date.now();
  if (DEMO) return;                                   // demo runs are never kept for crash recovery
  try {
    if (!["running", "paused", "auto"].includes(T.phase)) { localStorage.removeItem(TRACK_KEY); return; }
    if (T.dist < 0.05 && trackElapsed() < 60e3) return;   // nothing worth recovering yet
    localStorage.setItem(TRACK_KEY, JSON.stringify({ v: 1, savedAt: T.savedAt, pts: T.pts.map(p => [p.lat, p.lng, p.t, p.alt]), dist: T.dist,
      movingMs: trackElapsed(), startWall: T.startWall, splits: T.splits, splitAtMs: T.splitAtMs, splitAtKm: T.splitAtKm }));
  } catch {}
}
function checkUnfinishedRun() {
  // Demo mode never offers recovery. In the claude.ai preview every run is a demo, so clear anything left from older versions.
  if (DEMO) { if (window.claude) try { localStorage.removeItem(TRACK_KEY); } catch {} return; }
  let s = null; try { s = JSON.parse(localStorage.getItem(TRACK_KEY) || "null"); } catch {}
  if (!s || !s.pts || Date.now() - s.savedAt > 12 * 3600e3 || (s.dist < 0.05 && s.movingMs < 60e3)) { try { localStorage.removeItem(TRACK_KEY); } catch {} return; }
  // On the website, a snapshot written seconds ago means another tab or window is still recording it
  if (!(window.RANative && window.RANative.isNative) && Date.now() - s.savedAt < 15e3) return;
  const card = $("#addCard"); card.replaceChildren(
    h("div", { class: "sheet__head" }, h("div", null, h("h2", null, "Unfinished run"), h("p", null, `${s.dist.toFixed(2)} km, ${fmtDur(Math.round(s.movingMs / 1000))}, started ${new Date(s.startWall).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`))),
    h("div", { class: "choice" },
      h("button", { class: "choice__btn choice__btn--go", onclick: () => { restoreRun(s); closeSheet("#addSheet"); } }, h("span", { class: "choice__ic", html: ICON_PLAY }), h("div", null, h("b", null, "Keep running"), h("span", null, "Carry on recording from where it stopped."))),
      h("button", { class: "choice__btn", onclick: () => { restoreRun(s, true); } }, h("span", { class: "choice__ic", html: ICON_FLAG }), h("div", null, h("b", null, "Save it"), h("span", null, "Finish it now and save what was recorded.")))),
    h("button", { class: "btn sum-discard", onclick: () => { try { localStorage.removeItem(TRACK_KEY); } catch {} closeSheet("#addSheet"); } }, h("span", { class: "btn__ic", html: ICON_TRASH }), "Discard it"));
  openSheet("#addSheet");
}
function restoreRun(s, finishNow) {
  startTracking();
  Object.assign(T, { pts: s.pts.map(([lat, lng, t, alt]) => ({ lat, lng, t, alt, acc: 10 })), dist: s.dist, movingMs: s.movingMs, startWall: s.startWall,
    splits: s.splits || [], splitAtMs: s.splitAtMs || 0, splitAtKm: s.splitAtKm || 0, phase: "paused", view: "stats" });
  if (finishNow) { finishTracking(); return; }
  DEV.keepAwake(true); renderTrack();
}
function drawLiveTrack() {
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (T.pts.length > 1) {
    const sp = T.pts.map(p => proj([p.lng, p.lat])).filter(Boolean);
    ctx.strokeStyle = "rgba(8,17,30,.85)"; ctx.lineWidth = 9; strokePts(sp);
    ctx.strokeStyle = "#D4F03A"; ctx.lineWidth = 5; strokePts(sp);
    const s0 = sp[0]; ctx.beginPath(); ctx.arc(s0[0], s0[1], 7, 0, 7); ctx.fillStyle = "#30D158"; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = "#fff"; ctx.stroke();
  }
  if (T.fix) {
    const q = proj([T.fix.lng, T.fix.lat]); if (!q) return;
    const r = Math.max(9, T.fix.acc / 1000 * V.scale / 6371);
    ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.fillStyle = "rgba(111,195,255,.16)"; ctx.fill();
    ctx.beginPath(); ctx.arc(q[0], q[1], 8, 0, 7); ctx.fillStyle = T.phase === "running" || T.phase === "ready" ? "#3BA6FF" : "#FFD84D"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.stroke();
  }
}
function stopSensors() {
  if (T.stopWatch) { try { T.stopWatch(); } catch {} } T.stopWatch = null;
  clearInterval(T.tick); T.tick = null; DEV.keepAwake(false);
  const v = document.getElementById("lockVeil"); if (v) v.remove();
}
function endTracking(silent) {
  stopSensors(); T.phase = "off"; snapshotTrack();
  const R = document.getElementById("runScreen"); if (R) R.remove();
  document.getElementById("rsScrim")?.remove();
  const rc = document.getElementById("trackRecenter"); if (rc) rc.remove();
  if (silent) return;
  state.mode = "globe"; state.placeId = null;
  showChrome(); layout(); renderWorld(); flyTo(V.rot, V.base * (V.zoom || 1), 900).then(scheduleSpin);
}
function finishTracking() {
  if (T.phase === "running") T.movingMs += clock() - T.resumedAt;
  if (T.dist < 0.1 || T.pts.length < 2) {
    T.phase = "paused"; toast("That's under 100 m, too short to save. Keep going or discard it."); renderTrack(); return;
  }
  if (T.opts.voice) DEV.say(`Run finished. ${T.dist.toFixed(2)} kilometres.`);
  stopSensors(); T.phase = "summary"; try { localStorage.removeItem(TRACK_KEY); } catch {}
  document.getElementById("rsScrim")?.remove();
  const R = document.getElementById("runScreen"); if (R) R.remove();
  const rc = document.getElementById("trackRecenter"); if (rc) rc.remove();
  // GPS points to a stored route (km east/north of the start), simplified to about 3 m
  const p0 = T.pts[0], kx = KMDEG * Math.cos(p0.lat * Math.PI / 180);
  let pts = T.pts.map(p => [(p.lng - p0.lng) * kx, (p.lat - p0.lat) * KMDEG]);
  const simp = (P, tol) => {
    const keepI = new Uint8Array(P.length); keepI[0] = keepI[P.length - 1] = 1; const st = [[0, P.length - 1]];
    while (st.length) {
      const [a, z] = st.pop(); let im = -1, dm = tol;
      const [x1, y1] = P[a], [x2, y2] = P[z], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-9;
      for (let i = a + 1; i < z; i++) { const d = Math.abs(dy * (P[i][0] - x1) - dx * (P[i][1] - y1)) / L; if (d > dm) { dm = d; im = i; } }
      if (im > 0) { keepI[im] = 1; st.push([a, im], [im, z]); }
    }
    return P.filter((_, i) => keepI[i]);
  };
  pts = simp(pts, 0.003).slice(0, 1500).map(([e, n]) => [+e.toFixed(4), +n.toFixed(4)]);
  const lats = T.pts.map(p => p.lat), lngs = T.pts.map(p => p.lng);
  const center = [(Math.max(...lats) + Math.min(...lats)) / 2, (Math.max(...lngs) + Math.min(...lngs)) / 2];
  let elevGain = 0; for (let i = 1; i < T.pts.length; i++) { const a = T.pts[i - 1].alt, b = T.pts[i].alt; if (a != null && b != null && b - a > 0.5) elevGain += b - a; }
  let place = null;
  if (STREETS && haversineKm(center[0], center[1], STREETS.lat0, STREETS.lng0) < STREETS.R) {
    let bd = 0.4; for (const pl of STREETS.places) { const d = haversineKm(center[0], center[1], pl.lat, pl.lng); if (d < bd && pl.kind !== "road") { bd = d; place = pl.name; } }
  }
  let city = null, country = null, cd = 60;
  for (const c of CITIES) { const d = haversineKm(center[0], center[1], c[2], c[3]); if (d < cd) { cd = d; city = c[0]; country = countryName(c[1]); } }
  const durationSec = Math.round(T.movingMs / 1000), st = new Date(T.startWall || T.pts[0].t);
  add.files = []; add.editing = null; add.notice = null;
  add.tracked = { route: { anchor: [p0.lat, p0.lng], pts, source: "gps" }, center, elevGain: elevGain ? Math.round(elevGain) : null };
  add.ai = { title: (st.getHours() < 12 ? "Morning" : st.getHours() < 17 ? "Afternoon" : "Evening") + " run",
    date: `${st.getFullYear()}-${String(st.getMonth() + 1).padStart(2, "0")}-${String(st.getDate()).padStart(2, "0")}`,
    startTime: `${String(st.getHours()).padStart(2, "0")}:${String(st.getMinutes()).padStart(2, "0")}`,
    distanceKm: +T.dist.toFixed(2), durationSec, paceSec: durationSec / T.dist, splits: T.splits.slice(), app: "Run Atlas",
    hrSeries: [], hrZones: [], loc: null, hint: "" };
  add.loc = { place, city, country, lat: center[0], lng: center[1], source: "gps", kind: "gps" };
  state.mode = "globe"; showChrome(); layout(); renderWorld();
  // Summary first, then the save form
  T.sum = { durationSec, where: [place, city].filter(Boolean).join(", ") };
  add.crew = []; add.visibility = "public";
  renderSummary();
  openSheet("#addSheet");
}
function renderSummary() {
  const { durationSec, where } = T.sum, card = $("#addCard");
  const sp = T.splits, fastest = sp.length ? Math.min(...sp.map(s => s.paceSec)) : 0, slowest = sp.length ? Math.max(...sp.map(s => s.paceSec)) : 0;
  const bars = h("div", { class: "sumsplits", "aria-label": "Pace for each kilometre" });
  for (const s of sp) bars.append(h("i", { class: s.paceSec === fastest ? "best" : "", title: `KM ${s.km}: ${fmtPace(s.paceSec)}`, style: `height:${slowest === fastest ? 100 : 30 + 70 * (slowest - s.paceSec) / (slowest - fastest)}%` }));
  const social = FR.mode() !== "off";
  const crew = add.crew || [], pub = add.visibility !== "private";
  const friendsBox = social ? h("div", { class: "sumfriends" },
    h("p", { class: "sum-h" }, "Ran with friends?"),
    crew.length ? h("div", { class: "fr-quick" }, ...crew.map(p => h("span", { class: "fr-pill is-on" }, avatar(p, 26), "@" + p.handle,
      h("button", { class: "fr-pill__x", "aria-label": `Remove @${p.handle}`, html: ICON_X, onclick: () => { add.crew = crew.filter(x => x !== p); renderSummary(); } })))) : null,
    h("button", { class: "btn btn--quiet", style: "max-width:none", onclick: () => openFriendPicker({ pending: true }) },
      h("span", { class: "btn__ic", html: ICON_PEOPLE }), crew.length ? "Add another friend" : "Add a friend to compare stats")) : null;
  const visBox = social ? h("div", { class: "sumvis" },
    h("p", { class: "sum-h" }, "Who can see this run?"),
    h("div", { class: "vischoice", role: "radiogroup", "aria-label": "Who can see this run" },
      h("button", { role: "radio", "aria-checked": String(pub), class: pub ? "is-on" : "", onclick: () => { add.visibility = "public"; renderSummary(); } },
        h("span", { html: ICON_GLOBE }), h("b", null, "Public"), h("small", null, "Friends see it on their map")),
      h("button", { role: "radio", "aria-checked": String(!pub), class: !pub ? "is-on" : "", onclick: () => { add.visibility = "private"; renderSummary(); } },
        h("span", { html: ICON_PRIVATE }), h("b", null, "Private"), h("small", null, "Only you")))) : null;
  card.replaceChildren(
    h("div", { class: "sheet__head" }, h("div", null, h("h2", null, "Run finished"), h("p", null, where || "Nice work."))),
    h("div", { class: "sumcard" },
      h("div", { class: "sumgrid" },
        h("div", null, h("b", { style: "color:#D4F03A" }, T.dist.toFixed(2)), h("span", null, "km")),
        h("div", null, h("b", null, fmtDur(durationSec)), h("span", null, "time")),
        h("div", null, h("b", { style: "color:#FFD84D" }, fmtPace(durationSec / T.dist)), h("span", null, "avg /km"))),
      sp.length ? bars : null,
      sp.length ? h("p", { class: "locmsg", style: "margin-top:8px" }, `Fastest km: ${fmtPace(fastest)} (KM ${sp.find(s => s.paceSec === fastest).km})`) : null),
    visBox, friendsBox,
    h("button", { class: "btn btn--primary", style: "max-width:none", onclick: () => renderReview() }, "Save run"),
    h("button", { class: "btn sum-discard", onclick: () => { closeSheet("#addSheet"); T.phase = "off"; add.crew = []; toast("Run discarded."); } }, h("span", { class: "btn__ic", html: ICON_TRASH }), "Discard run"));
}
window.__trackFix = onFix;      // used by automated tests
document.addEventListener("visibilitychange", () => { if (state.mode === "track" && ["running", "paused", "auto"].includes(T.phase) && document.visibilityState === "visible") DEV.keepAwake(true); });

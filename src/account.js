/* ================= Accounts (Supabase) ================= */
// Turned on when config.json has a Supabase project and the page includes the accounts bundle (website and phone app).
// Without them the app runs on its own, keeping runs on the device.
const ACCOUNT = {
  cfg: { supabaseUrl: "", supabaseAnonKey: "", apiBase: "", ai: null }, sb: null, user: null, profile: null, on: false,
  async loadConfig() {
    if (window.claude) return;                                       // claude.ai preview: no accounts
    try { const r = await fetch("config.json", { cache: "no-store" }); if (r.ok) Object.assign(this.cfg, await r.json()); } catch {}
    // Screenshot reading runs as a Supabase Edge Function ("api") unless config.json names another server
    if (!this.cfg.apiBase && this.cfg.supabaseUrl) this.cfg.apiBase = this.cfg.supabaseUrl.replace(/\/+$/, "") + "/functions/v1";
    this.on = !!(this.cfg.supabaseUrl && this.cfg.supabaseAnonKey && window.RACloud);
  },
  async start() {
    await this.loadConfig();
    if (!this.on) return;
    // Read what an email link brought us before Supabase takes the tokens out of the address
    const hp = new URLSearchParams(location.hash.replace(/^#/, "") || location.search.replace(/^\?/, ""));
    const recovering = hp.get("type") === "recovery";
    const linkErr = hp.get("error_code") || hp.get("error");
    if (linkErr) history.replaceState(null, "", location.pathname);
    this.sb = window.RACloud.createClient(this.cfg.supabaseUrl, this.cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    const { data } = await this.sb.auth.getSession();
    this.user = data.session ? data.session.user : null;
    if (this.user && recovering) await this.newPassword();
    if (!this.user) await this.gate(linkErr ? (/expired|invalid|denied/i.test(linkErr + (hp.get("error_description") || ""))
      ? "That link has expired or was already used. Enter your email and tap Forgot password to get a new one."
      : "That link didn't work. Enter your email and tap Forgot password to get a new one.") : null);
    await this.ensureProfile();
    this.sb.auth.onAuthStateChange((ev, session) => { if (ev === "SIGNED_OUT") location.reload(); if (session) this.user = session.user; });
  },
  // Where links in emails (confirm sign-up, reset password) send people: this page on the web, the website from the phone app
  linkUrl() {
    const web = /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    return web ? location.origin + location.pathname : (this.cfg.siteUrl || "https://yourpraharsh.github.io/run-atlas/");
  },
  // After opening a password reset link: choose a new password, then carry on into the app
  newPassword() {
    return new Promise(resolve => {
      document.getElementById("boot")?.remove();
      const wrap = h("div", { class: "authgate", role: "dialog", "aria-labelledby": "npTitle" });
      const pass = h("input", { type: "password", id: "npPass", autocomplete: "new-password", placeholder: "At least 8 characters", minlength: 8, required: true });
      const again = h("input", { type: "password", id: "npAgain", autocomplete: "new-password", placeholder: "Type it again", minlength: 8, required: true });
      const msg = h("p", { class: "locmsg", role: "status" });
      const btn = h("button", { class: "btn btn--primary", type: "submit", style: "max-width:none" }, "Save new password");
      const form = h("form", { class: "authform", novalidate: true },
        h("div", { class: "field" }, h("label", { for: "npPass" }, "New password"), pass),
        h("div", { class: "field" }, h("label", { for: "npAgain" }, "Confirm new password"), again), msg, btn);
      const say = (t, err) => { msg.className = err ? "err" : "locmsg"; msg.setAttribute("role", err ? "alert" : "status"); msg.textContent = t; };
      form.addEventListener("submit", async e => {
        e.preventDefault();
        if (pass.value.length < 8) return say("Use a password of at least 8 characters.", true);
        if (pass.value !== again.value) return say("The two passwords don't match.", true);
        btn.disabled = true; btn.textContent = "Saving…";
        const { error } = await this.sb.auth.updateUser({ password: pass.value });
        if (error) {
          btn.disabled = false; btn.textContent = "Save new password";
          return say(/same|different/i.test(error.message) ? "Pick a password different from your old one." : /network|fetch/i.test(error.message) ? "Can't reach the server. Check your connection." : "Couldn't save it. Try again.", true);
        }
        wrap.remove(); resolve();
        setTimeout(() => { try { toast("New password saved. You're signed in."); } catch {} }, 600);
      });
      wrap.append(h("div", { class: "authcard" }, h("h1", { class: "brand", id: "npTitle" }, "Set a new password"),
        h("p", { class: "authsub", style: "margin-bottom:20px" }, `For ${this.user.email}. Use it next time you sign in, on the website and in the app.`), form));
      document.body.append(wrap); setTimeout(() => pass.focus(), 50);
    });
  },
  async token() { const { data } = await this.sb.auth.getSession(); return data.session ? data.session.access_token : null; },
  // Full-screen sign-in / sign-up
  gate(firstMsg) {
    return new Promise(resolve => {
      document.getElementById("boot")?.remove();
      let mode = "in"; const vals = { email: "", pass: "" };      // kept across re-renders so nothing typed is lost
      const wrap = h("div", { class: "authgate", id: "authGate", role: "dialog", "aria-labelledby": "authTitle" });
      const render = (msg, isErr) => {
        wrap.replaceChildren();
        const email = h("input", { type: "email", id: "auEmail", autocomplete: "email", placeholder: "you@example.com", required: true, value: vals.email });
        const pass = h("input", { type: "password", id: "auPass", autocomplete: mode === "in" ? "current-password" : "new-password", placeholder: mode === "in" ? "Your password" : "At least 8 characters", required: true, minlength: 8, value: vals.pass });
        email.addEventListener("input", () => { vals.email = email.value; }); pass.addEventListener("input", () => { vals.pass = pass.value; });
        const btn = h("button", { class: "btn btn--primary", type: "submit", style: "max-width:none" }, mode === "in" ? "Sign in" : "Create account");
        const form = h("form", { class: "authform", novalidate: true },
          h("div", { class: "field" }, h("label", { for: "auEmail" }, "Email"), email),
          h("div", { class: "field" }, h("label", { for: "auPass" }, "Password"), pass),
          msg ? h("p", { class: isErr ? "err" : "locmsg", role: isErr ? "alert" : "status" }, msg) : null, btn);
        form.addEventListener("submit", async e => {
          e.preventDefault();
          const em = email.value.trim(), pw = pass.value;
          if (!/^\S+@\S+\.\S+$/.test(em)) return render("Enter a valid email address.", true);
          if (pw.length < 8) return render("Use a password of at least 8 characters.", true);
          btn.disabled = true; btn.textContent = mode === "in" ? "Signing in…" : "Creating account…";
          try {
            if (mode === "in") {
              const { data, error } = await this.sb.auth.signInWithPassword({ email: em, password: pw });
              if (error) throw error;
              this.user = data.user; wrap.remove(); resolve();
            } else {
              const { data, error } = await this.sb.auth.signUp({ email: em, password: pw, options: { emailRedirectTo: this.linkUrl() } });
              if (error) throw error;
              if (data.session) { this.user = data.user; wrap.remove(); resolve(); }
              else { mode = "in"; render(`Check ${em} for a confirmation link, then sign in here.`); }
            }
          } catch (err) {
            const m = String(err && err.message || "");
            render(/invalid login/i.test(m) ? "That email and password don't match." : /registered|exists/i.test(m) ? "That email already has an account. Sign in instead."
              : /network|fetch/i.test(m) ? "Can't reach the server. Check your connection." : m || "Something went wrong. Try again.", true);
          }
        });
        wrap.append(h("div", { class: "authcard" },
          h("h1", { class: "brand", id: "authTitle" }, "Run Atlas"),
          h("p", { class: "authsub" }, "Every place you've run, on one globe."),
          h("div", { class: "rs-seg", role: "group", style: "margin:20px 0 16px" },
            h("button", { type: "button", "aria-pressed": String(mode === "in"), onclick: () => { mode = "in"; render(); } }, "Sign in"),
            h("button", { type: "button", "aria-pressed": String(mode === "up"), onclick: () => { mode = "up"; render(); } }, "Create account")),
          form,
          mode === "in" ? h("button", { class: "btn btn--quiet btn--wide", type: "button", style: "margin-top:12px", onclick: async () => {
            const em = email.value.trim(); if (!/^\S+@\S+\.\S+$/.test(em)) return render("Enter your email first, then tap Forgot password.", true);
            const { error } = await this.sb.auth.resetPasswordForEmail(em, { redirectTo: this.linkUrl() });
            render(error ? "Couldn't send the reset email. Try again." : `A password reset link is on its way to ${em}.`, !!error);
          } }, "Forgot password?") : null));
        setTimeout(() => (msg ? pass : email).focus(), 50);
      };
      render(firstMsg || undefined, !!firstMsg); document.body.append(wrap);
    });
  },
  async ensureProfile() {
    const { data } = await this.sb.from("profiles").select("*").eq("id", this.user.id).maybeSingle();
    if (data) { this.profile = data; return; }
    await new Promise(resolve => {
      const wrap = h("div", { class: "authgate", role: "dialog", "aria-labelledby": "hTitle" });
      const input = h("input", { id: "hInput", autocomplete: "username", autocapitalize: "none", spellcheck: "false", placeholder: "praharsh", maxlength: 20 });
      const name = h("input", { id: "hName", autocomplete: "name", placeholder: "Your name" });
      const msg = h("p", { class: "locmsg", role: "status" }, "3–20 letters, numbers or _. Friends find you by this.");
      const btn = h("button", { class: "btn btn--primary", type: "submit", style: "max-width:none" }, "Continue");
      const form = h("form", { class: "authform" },
        h("div", { class: "field" }, h("label", { for: "hInput" }, "Pick a username"), h("div", { class: "handlebox" }, h("span", null, "@"), input)), msg,
        h("div", { class: "field" }, h("label", { for: "hName" }, "Name (optional)"), name), btn);
      input.addEventListener("input", () => { input.value = input.value.toLowerCase().replace(/[^a-z0-9_]/g, ""); });
      form.addEventListener("submit", async e => {
        e.preventDefault();
        const handle = input.value;
        if (!/^[a-z0-9_]{3,20}$/.test(handle)) { msg.className = "err"; msg.textContent = "Use 3–20 letters, numbers or _."; return; }
        btn.disabled = true; btn.textContent = "Saving…";
        const { data: row, error } = await this.sb.from("profiles").insert({ id: this.user.id, handle, name: name.value.trim() || null }).select().single();
        if (error) {
          btn.disabled = false; btn.textContent = "Continue"; msg.className = "err";
          msg.textContent = /duplicate|unique/i.test(error.message) ? `@${handle} is taken. Try another.` : "Couldn't save. Try again.";
          return;
        }
        this.profile = row; wrap.remove(); resolve();
      });
      wrap.append(h("div", { class: "authcard" }, h("h1", { class: "brand", id: "hTitle" }, "One more step"), h("p", { class: "authsub" }, "Choose the username friends will use to add you."), form));
      document.body.append(wrap); setTimeout(() => input.focus(), 50);
    });
  },
  async signOut() { await this.sb.auth.signOut(); },
  // Runs that were saved on this device before signing in
  async localRuns() {
    try { if (!IDB.db) await IDB.open(); return ((await IDB.req("runs", "readonly", s => s.getAll())) || []).filter(r => !r.sample); } catch { return []; }
  },
  async importLocal() {
    const runs = await this.localRuns(); let n = 0;
    for (const r of runs) {
      const images = {};
      for (const w of SHOT_KEYS) { try { const d = await IDB.req("images", "readonly", s => s.get(r.id + ":" + w)); if (d) images[w] = d; } catch {} }
      try { await Store.save(r, images); n++; } catch {}
    }
    return n;
  }
};
// Cloud storage for Store when signed in
const Cloud = {
  urls: new Map(),
  path(runId, which) { return `${ACCOUNT.user.id}/${runId}/${which}.jpg`; },
  async load() {
    const { data, error } = await ACCOUNT.sb.from("runs").select("id,data").eq("user_id", ACCOUNT.user.id).order("created_at");
    if (error) throw error;
    return (data || []).map(r => ({ ...r.data, id: r.id }));
  },
  async save(run, images) {
    const { error } = await ACCOUNT.sb.from("runs").upsert({ id: run.id, user_id: ACCOUNT.user.id, data: run, run_date: run.date || null, distance_km: run.distanceKm || null,
      visibility: run.visibility === "private" ? "private" : "public" });
    if (error) throw error;
    if (images) for (const [which, d] of Object.entries(images)) {
      if (!d) continue;
      const { error: e2 } = await ACCOUNT.sb.storage.from("screenshots").upload(this.path(run.id, which), dataUrlToBlob(d), { upsert: true, contentType: "image/jpeg" });
      if (e2) throw e2;
      this.urls.delete(run.id + ":" + which);
    }
  },
  async image(runId, which) {
    const k = runId + ":" + which; if (this.urls.has(k)) return this.urls.get(k);
    const { data, error } = await ACCOUNT.sb.storage.from("screenshots").download(this.path(runId, which));
    if (error || !data) return null;
    const u = URL.createObjectURL(data); this.urls.set(k, u); return u;
  },
  async remove(id) {
    await ACCOUNT.sb.storage.from("screenshots").remove(SHOT_KEYS.map(w => this.path(id, w)));
    const { error } = await ACCOUNT.sb.from("runs").delete().eq("id", id).eq("user_id", ACCOUNT.user.id);
    if (error) throw error;
  }
};
// All calls to the screenshot-reading function go through here (adds the sign-in token when there is one)
async function aiFetch(body, signal) {
  const headers = { "content-type": "application/json" };
  if (ACCOUNT.on) { const t = await ACCOUNT.token(); if (t) headers.authorization = "Bearer " + t; headers.apikey = ACCOUNT.cfg.supabaseAnonKey; }
  const r = await fetch((ACCOUNT.cfg.apiBase || "") + "/api/ai", { method: "POST", headers, body: JSON.stringify(body), signal });
  if (r.status === 429) throw { code: "rate_limited" };
  if (r.status === 401) throw { code: "not_granted" };
  if (!r.ok) throw { code: "upstream_error" };
  return r;
}

/* ================= Friends ================= */
// Friends come from accounts (Supabase). In the claude.ai preview and with ?demo, made-up friends show how it works.
const SITE_URL = "https://yourpraharsh.github.io/run-atlas/";
const FRIEND_COLORS = ["#6FC3FF", "#FF9F45", "#C9A7FF", "#FF6B8A", "#7BE495", "#FFD84D"];
const ICON_QR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.3"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.3"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.3"/><path d="M14 14h2.6v2.6H14zM17.9 17.9h2.6v2.6h-2.6zM14 19.6v.9M19.6 14h.9"/></svg>';
const ICON_SCAN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5M4 12h16"/></svg>';
const ICON_PEOPLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17.2" cy="9" r="2.7"/><path d="M16.8 14.5c2.6.2 4.3 1.9 4.9 5"/></svg>';
const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ICON_PRIVATE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';
const ICON_GLOBE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/></svg>';

const FR = {
  friends: null,          // [{id, handle, name, status: "friends", color}]: adding someone makes you both friends straight away
  inbox: [],              // runs friends added me to that I haven't answered
  shown: new Set(),       // friend ids whose runs are on the map
  runsOf: new Map(),      // friend id -> their runs (each marked with .friend)
  crewCache: new Map(),
  mode() {
    if (ACCOUNT.on && ACCOUNT.profile) return "cloud";
    return "demo";                 // until accounts are switched on, everyone sees made-up friends
  },
  myHandle() { return this.mode() === "cloud" ? ACCOUNT.profile.handle : "you"; },
  link(handle) { return SITE_URL + "#friend=" + handle; },
  parseId(text) {
    const s = String(text || "").trim();
    const m = s.match(/[#?&]friend=@?([a-z0-9_]{3,20})\b/i) || s.match(/^@?([a-z0-9_]{3,20})$/i);
    return m ? m[1].toLowerCase() : null;
  },
  color(f) { return f.color || FRIEND_COLORS[0]; },
  initial(p) { return ((p.name || p.handle || "?").trim()[0] || "?").toUpperCase(); },

  /* --- demo friends: made-up people and runs for the preview --- */
  DEMO: [
    { id: "demo-ananya", handle: "ananya", name: "Ananya", status: "friends",
      runs: [["Cubbon Park", "Bengaluru", "India", 12.9763, 77.5929, 6.2, 334, 2], ["Lalbagh", "Bengaluru", "India", 12.9507, 77.5848, 4.1, 351, 6],
             ["Marine Drive", "Mumbai", "India", 18.9432, 72.8235, 8.4, 342, 19], ["Ulsoor Lake", "Bengaluru", "India", 12.9817, 77.6195, 5.0, 329, 27]] },
    { id: "demo-rohit", handle: "rohit_runs", name: "Rohit", status: "friends",
      runs: [["Bellandur", "Bengaluru", "India", 12.9279, 77.6762, 10.2, 318, 1], ["Lodhi Garden", "New Delhi", "India", 28.5931, 77.2197, 7.3, 326, 12],
             ["East Coast Park", "Singapore", "Singapore", 1.3008, 103.9122, 12.0, 309, 40]] }
  ],
  demoRuns(f) {
    const d0 = new Date();
    return (f.runs || []).map(([place, city, country, lat, lng, km, pace, ago], i) => {
      const dt = new Date(d0.getTime() - ago * 864e5), date = dt.toISOString().slice(0, 10);
      let route = null; try { if (typeof parkRoute === "function" && city === "Bengaluru") route = parkRoute(place); } catch {}
      const lat2 = route ? route.anchor[0] : lat, lng2 = route ? route.anchor[1] : lng;
      return { id: `${f.id}-r${i}`, title: i % 2 ? "Evening run" : "Morning run", date, startTime: i % 2 ? "18:20" : "06:10",
        distanceKm: km, durationSec: Math.round(km * pace), paceSec: pace, avgHr: 148 + (i * 7) % 18, maxHr: 172 + (i * 5) % 12,
        elevationM: 20 + i * 9, cadence: 166 + (i * 3) % 10, calories: Math.round(km * 68), place, city, country, lat: lat2, lng: lng2, route,
        splits: Array.from({ length: Math.floor(km) }, (_, k) => ({ km: k + 1, paceSec: Math.round(pace * (1.04 - 0.05 * Math.sin(k + i))) })) };
    });
  },
  synth(r, handle) {      // a made-up run "with" you, for the comparison preview
    let s = 7; for (const ch of handle + r.id) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const f = 0.92 + rnd() * 0.18, dist = +(r.distanceKm * (0.98 + rnd() * 0.04)).toFixed(2);
    const pace = (r.paceSec || (r.durationSec && r.distanceKm ? r.durationSec / r.distanceKm : 360)) * f;
    const splits = (r.splits || []).filter(x => x.paceSec).map(x => ({ km: x.km, paceSec: Math.round(x.paceSec * f * (0.97 + rnd() * 0.06)), hr: x.hr ? Math.round(x.hr * (0.95 + rnd() * 0.1)) : null }));
    const route = r.route && Array.isArray(r.route.anchor) ? { ...JSON.parse(JSON.stringify(r.route)), anchor: [r.route.anchor[0] + 0.00014, r.route.anchor[1] + 0.00012] } : null;
    return { id: "demo-" + handle + "-" + r.id, title: r.title, date: r.date, startTime: r.startTime, distanceKm: dist, durationSec: Math.round(pace * dist), paceSec: pace,
      avgHr: r.avgHr ? Math.round(r.avgHr * (0.94 + rnd() * 0.1)) : 140 + Math.round(rnd() * 25), maxHr: r.maxHr ? Math.round(r.maxHr * (0.95 + rnd() * 0.08)) : null,
      elevationM: r.elevationM != null ? Math.round(r.elevationM * (0.9 + rnd() * 0.2)) : null, cadence: r.cadence ? Math.round(r.cadence * (0.95 + rnd() * 0.1)) : 158 + Math.round(rnd() * 20),
      calories: r.calories ? Math.round(r.calories * (0.85 + rnd() * 0.3)) : null, splits, route, place: r.place, city: r.city, country: r.country, lat: r.lat, lng: r.lng };
  },

  /* --- people --- */
  async loadFriends(force) {
    const m = this.mode();
    if (m === "demo") {
      if (!this.friends) this.friends = this.DEMO.map((f, i) => ({ id: f.id, handle: f.handle, name: f.name, status: "friends", color: FRIEND_COLORS[i % FRIEND_COLORS.length] }));
      return this.friends;
    }
    if (m !== "cloud") return (this.friends = []);
    if (this.friends && !force) return this.friends;
    const me = ACCOUNT.user.id;
    const { data, error } = await ACCOUNT.sb.from("friendships").select("requester,addressee,status,created_at").or(`requester.eq.${me},addressee.eq.${me}`).order("created_at");
    if (error) throw error;
    const profs = await this.profiles((data || []).map(f => f.requester === me ? f.addressee : f.requester));
    this.friends = (data || []).map((f, i) => {
      const other = f.requester === me ? f.addressee : f.requester, p = profs.get(other) || { id: other, handle: "runner" };
      return { ...p, status: "friends", color: FRIEND_COLORS[i % FRIEND_COLORS.length] };
    });
    return this.friends;
  },
  async profiles(ids) {
    const out = new Map(); ids = [...new Set(ids.filter(Boolean))]; if (!ids.length) return out;
    const { data } = await ACCOUNT.sb.from("profiles").select("id,handle,name").in("id", ids);
    for (const p of data || []) out.set(p.id, p);
    return out;
  },
  async findHandle(handle) {
    if (this.mode() === "demo") {
      await this.loadFriends();
      let f = this.friends.find(x => x.handle === handle);
      if (!f) { f = { id: "demo-" + handle, handle, name: null, status: "friends", color: FRIEND_COLORS[this.friends.length % FRIEND_COLORS.length] }; this.friends.push(f); }
      return f;
    }
    const { data } = await ACCOUNT.sb.from("profiles").select("id,handle,name").eq("handle", handle).maybeSingle();
    return data || null;
  },
  async search(prefix) {
    if (this.mode() !== "cloud" || prefix.length < 2) return [];
    const { data } = await ACCOUNT.sb.from("profiles").select("id,handle,name").ilike("handle", prefix.replace(/[\\%_]/g, c => "\\" + c) + "%").neq("id", ACCOUNT.user.id).limit(6);
    return data || [];
  },
  async befriend(p) {     // scanning or typing someone's ID makes you both friends; no requests to accept
    if (this.mode() !== "cloud") return "friends";
    if (p.id === ACCOUNT.user.id) throw { code: "self" };
    const { error } = await ACCOUNT.sb.rpc("befriend", { other: p.id });
    if (error) throw error;
    this.friends = null; return "friends";
  },
  async unfriend(f) {
    this.shown.delete(f.id); this.saveShown(); this.runsOf.delete(f.id);
    if (this.mode() === "demo") { this.friends = (this.friends || []).filter(x => x.id !== f.id); return; }
    const me = ACCOUNT.user.id;
    const { error } = await ACCOUNT.sb.from("friendships").delete().or(`and(requester.eq.${me},addressee.eq.${f.id}),and(requester.eq.${f.id},addressee.eq.${me})`);
    if (error) throw error;
    this.friends = null; await this.loadFriends(true);
  },

  /* --- friends' runs on the map --- */
  saveShown() { try { localStorage.setItem("runatlas-shown-friends", JSON.stringify([...this.shown])); } catch {} },
  async toggle(f) {
    if (this.shown.has(f.id)) { this.shown.delete(f.id); this.saveShown(); return false; }
    this.shown.add(f.id); this.saveShown();
    if (!this.runsOf.has(f.id)) {
      let runs;
      if (this.mode() === "demo") { const d = this.DEMO.find(x => x.id === f.id); runs = d ? this.demoRuns(d) : []; }
      else {
        const { data, error } = await ACCOUNT.sb.from("runs").select("id,data").eq("user_id", f.id).order("created_at");
        if (error) { this.shown.delete(f.id); throw error; }
        runs = (data || []).map(x => ({ ...x.data, id: x.id }));
      }
      this.runsOf.set(f.id, runs.map(r => ({ ...r, friend: { id: f.id, handle: f.handle, name: f.name, color: f.color } })));
    }
    return true;
  },
  shownRuns() { const out = []; for (const id of this.shown) for (const r of this.runsOf.get(id) || []) out.push(r); return out; },
  findRun(id) { for (const runs of this.runsOf.values()) { const r = runs.find(x => x.id === id); if (r) return r; } return null; },

  /* --- friends on a run --- */
  info(r) { return { date: r.date || null, startTime: r.startTime || null, distanceKm: r.distanceKm || null, place: uniqJoin([r.place, r.city]) || null }; },
  bestMatch(run, cands) {     // the friend's run from the same outing: same day, start within 3 h, similar distance
    const t = r => r.date ? Date.parse(r.date + "T" + (r.startTime || "12:00") + ":00") : NaN;
    let best = null, bs = Infinity;
    for (const c of cands) {
      const dt = Math.abs(t(c) - t(run)) / 36e5;
      if (!(dt <= (run.startTime && c.startTime ? 3 : 24))) continue;
      if (run.distanceKm && c.distanceKm && Math.abs(c.distanceKm - run.distanceKm) / run.distanceKm > 0.4) continue;
      const sc = dt + (run.distanceKm && c.distanceKm ? 3 * Math.abs(c.distanceKm - run.distanceKm) / run.distanceKm : 0);
      if (sc < bs) { bs = sc; best = c; }
    }
    return best;
  },
  async matchRun(run, userId) {
    if (!run.date) return null;
    const d = Date.parse(run.date + "T00:00:00Z"), day = n => new Date(d + n * 864e5).toISOString().slice(0, 10);
    const { data } = await ACCOUNT.sb.from("runs").select("id,data").eq("user_id", userId).gte("run_date", day(-1)).lte("run_date", day(1));
    return this.bestMatch(run, (data || []).map(x => ({ ...x.data, id: x.id })));
  },
  async tag(run, p) {         // returns "linked", "waiting_run" or "waiting_accept"
    if (this.mode() === "demo") {
      const cur = Store.runs.find(x => x.id === run.id) || run;
      const crew = (cur.demoCrew || []).filter(c => c.handle !== p.handle);
      crew.push({ handle: p.handle, name: p.name || null, color: p.color || null, run: this.synth(cur, p.handle) });
      await Store.save({ ...cur, demoCrew: crew }, null);
      return "linked";
    }
    const rel = await this.befriend(p);
    const linked = rel === "friends" ? await this.matchRun(run, p.id) : null;
    const { error } = await ACCOUNT.sb.from("run_participants").upsert({ run_id: run.id, user_id: p.id, tagged_by: ACCOUNT.user.id, info: this.info(run),
      linked_run_id: linked ? linked.id : null, status: linked ? "accepted" : "tagged" });
    if (error) throw error;
    this.crewCache.delete(run.id);
    return linked ? "linked" : "waiting_run";
  },
  async untag(run, c) {
    if (this.mode() === "demo") {
      const cur = Store.runs.find(x => x.id === run.id) || run;
      await Store.save({ ...cur, demoCrew: (cur.demoCrew || []).filter(x => x.handle !== c.p.handle) }, null); return;
    }
    const q = c.mine ? ACCOUNT.sb.from("run_participants").delete().eq("run_id", run.id).eq("user_id", c.uid)
                     : ACCOUNT.sb.from("run_participants").update({ linked_run_id: null, status: "declined" }).eq("run_id", c.tagRunId).eq("user_id", ACCOUNT.user.id);
    const { error } = await q; if (error) throw error;
    this.crewCache.delete(run.id);
  },
  async crew(run) {           // [{p, uid, status: "linked" | "waiting" | "declined", run, mine}]
    const m = this.mode();
    if (m === "demo") return (run.demoCrew || []).map(c => ({ p: { handle: c.handle, name: c.name, color: c.color }, status: "linked", run: c.run, mine: true }));
    if (m !== "cloud") return [];
    if (this.crewCache.has(run.id)) return this.crewCache.get(run.id);
    const sb = ACCOUNT.sb, me = ACCOUNT.user.id;
    const [a, b] = await Promise.all([
      sb.from("run_participants").select("user_id,status,linked_run_id").eq("run_id", run.id),
      sb.from("run_participants").select("run_id,status,tagged_by").eq("user_id", me).eq("linked_run_id", run.id)]);
    const ids = [...(a.data || []).map(x => x.linked_run_id), ...(b.data || []).map(x => x.run_id)].filter(Boolean);
    const runs = new Map();
    if (ids.length) { const { data } = await sb.from("runs").select("id,user_id,data").in("id", ids); for (const x of data || []) runs.set(x.id, { ...x.data, id: x.id }); }
    const profs = await this.profiles([...(a.data || []).map(x => x.user_id), ...(b.data || []).map(x => x.tagged_by)]);
    await this.loadFriends().catch(() => {});
    const col = id => ((this.friends || []).find(f => f.id === id) || {}).color;
    const out = [];
    for (const x of a.data || []) {
      const lr = x.linked_run_id && runs.get(x.linked_run_id), p = { ...(profs.get(x.user_id) || { handle: "runner" }), color: col(x.user_id) };
      const fr = (this.friends || []).find(f => f.id === x.user_id);
      out.push({ p, uid: x.user_id, mine: true, run: lr || null,
        status: lr ? "linked" : x.status === "declined" ? "declined" : "waiting" });
    }
    for (const x of b.data || []) {
      const tr = runs.get(x.run_id); if (!tr || out.some(o => o.uid === x.tagged_by)) continue;
      out.push({ p: { ...(profs.get(x.tagged_by) || { handle: "runner" }), color: col(x.tagged_by) }, uid: x.tagged_by, mine: false, tagRunId: x.run_id, run: tr, status: "linked" });
    }
    this.crewCache.set(run.id, out);
    return out;
  },
  async loadInbox() {
    if (this.mode() !== "cloud") { this.inbox = []; return []; }
    const { data } = await ACCOUNT.sb.from("run_participants").select("run_id,info,tagged_by,status").eq("user_id", ACCOUNT.user.id).eq("status", "tagged");
    const profs = await this.profiles((data || []).map(x => x.tagged_by));
    this.inbox = (data || []).map(x => ({ ...x, p: profs.get(x.tagged_by) || { handle: "runner" } }));
    await this.loadFriends(true).catch(() => {});
    return this.inbox;
  },
  pending() { return this.inbox.length; },
  async answer(item, myRunId) {     // myRunId: a run id, null for "accept but no run", undefined to decline
    const me = ACCOUNT.user.id;
    if (myRunId !== undefined && item.p.id) await this.befriend(item.p);
    const upd = myRunId === undefined ? { status: "declined" } : { status: "accepted", linked_run_id: myRunId };
    const { error } = await ACCOUNT.sb.from("run_participants").update(upd).eq("run_id", item.run_id).eq("user_id", me);
    if (error) throw error;
    this.crewCache.clear(); this.inbox = this.inbox.filter(x => x !== item);
  },
  async init() {
    const m = this.mode();
    $("#idBtn").hidden = m === "off";
    if (m === "off") return;
    try { (JSON.parse(localStorage.getItem("runatlas-shown-friends") || "[]") || []).forEach(id => this.shown.add(id)); } catch {}
    try {
      await this.loadFriends();
      const keep = [...this.shown].filter(id => this.friends.some(f => f.id === id && f.status === "friends"));
      this.shown.clear();
      for (const id of keep) { const f = this.friends.find(x => x.id === id); try { await this.toggle(f); } catch {} }
      if (m === "cloud") await this.loadInbox();
    } catch {}
    refreshFriendsUI();
    const n = this.pending();
    if (n) showFriendBanner();
    const hid = this.parseId(location.hash);
    if (hid && hid !== this.myHandle()) { history.replaceState(null, "", location.pathname + location.search); openFriendPicker({ prefill: hid }); }
  }
};

/* --- small helpers --- */
const loadLib = (() => {
  const cache = {};
  return (name, urls) => cache[name] || (cache[name] = (async () => {
    for (const u of urls) {
      if (window[name]) break;
      await new Promise(res => { const s = document.createElement("script"); s.src = u; s.onload = s.onerror = res; document.head.append(s); });
    }
    return window[name] || null;
  })());
})();
async function qrSvg(text) {
  const qrcode = await loadLib("qrcode", ["https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js", "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js"]);
  if (!qrcode) return null;
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(), m = 3; let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + m} ${y + m}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" aria-hidden="true"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#08111E"/></svg>`;
}
function avatar(p, size) {
  return h("span", { class: "fr-av", style: `background:${p.color || FRIEND_COLORS[0]};${size ? `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.5)}px` : ""}` }, FR.initial(p));
}

/* --- QR scanner --- */
async function openScanner(onId) {
  const video = h("video", { playsinline: "", muted: "", autoplay: "" });
  const note = h("p", { role: "status" }, "Point the camera at your friend's Run Atlas QR code.");
  let stream = null, timer = 0, stopped = false;
  const close = () => { stopped = true; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); ov.remove(); };
  const ov = h("div", { class: "scanner", role: "dialog", "aria-modal": "true", "aria-label": "Scan a friend's QR code" },
    video, h("div", { class: "scanner__frame", "aria-hidden": "true" }),
    h("div", { class: "sheet__nav scanner__nav" }, h("span"), h("button", { class: "iconbtn", "aria-label": "Close the scanner", onclick: close, html: ICON_X })),
    h("div", { class: "scanner__bar" }, note));
  document.body.append(ov);
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw 0;
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
  } catch { note.textContent = "The camera isn't available here. Cancel and type their ID instead."; return; }
  if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
  video.srcObject = stream; await video.play().catch(() => {});
  let detect = null;
  if ("BarcodeDetector" in window) {
    try { const bd = new BarcodeDetector({ formats: ["qr_code"] }); detect = async () => { const c = await bd.detect(video); return c[0] && c[0].rawValue; }; } catch {}
  }
  if (!detect) {
    const jsQR = await loadLib("jsQR", ["https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js", "https://unpkg.com/jsqr@1.4.0/dist/jsQR.js"]);
    if (jsQR) {
      const cv = document.createElement("canvas"), cx = cv.getContext("2d", { willReadFrequently: true });
      detect = async () => {
        const w = video.videoWidth, hh = video.videoHeight; if (!w) return null;
        const k = Math.min(1, 720 / Math.max(w, hh)); cv.width = Math.round(w * k); cv.height = Math.round(hh * k);
        cx.drawImage(video, 0, 0, cv.width, cv.height);
        const img = cx.getImageData(0, 0, cv.width, cv.height), res = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        return res && res.data;
      };
    }
  }
  if (!detect) { note.textContent = "Scanning doesn't work in this browser. Cancel and type their ID instead."; return; }
  const tick = async () => {
    if (stopped) return;
    let v = null; try { v = await detect(); } catch {}
    const id = v && FR.parseId(v);
    if (id) { try { DEV.buzz("tap"); } catch {} close(); onId(id); return; }
    if (v) note.textContent = "That QR code isn't a Run Atlas ID.";
    timer = setTimeout(tick, 220);
  };
  tick();
}

/* --- your ID, friends and invites --- */
async function openIdSheet() {            // just your QR code and ID
  const card = $("#addCard"), demo = FR.mode() === "demo", handle = FR.myHandle();
  const qr = h("div", { class: "fr-qr" }, h("span", { class: "spinner" }));
  const share = async () => {
    const link = FR.link(handle);
    try { if (navigator.share) { await navigator.share({ title: "Add me on Run Atlas", text: `Add me on Run Atlas: @${handle}`, url: link }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(link); toast("Link copied."); } catch { toast(`Your ID is @${handle}.`); }
  };
  card.replaceChildren(
    sheetHead("Your Run Atlas ID", demo ? "Preview. With accounts on, this is the ID you picked." : "Friends scan this, or type your ID, to add you."),
    h("div", { class: "fr-idcard" }, qr, h("p", { class: "fr-id" }, "@" + handle),
      h("div", { class: "fr-idbtns" },
        h("button", { class: "btn btn--quiet", onclick: async () => { try { await navigator.clipboard.writeText("@" + handle); toast(`Copied @${handle}.`); } catch { toast(`Your ID is @${handle}.`); } } }, "Copy ID"),
        h("button", { class: "btn btn--quiet", onclick: share }, "Share link"))));
  openSheet("#addSheet");
  qrSvg(FR.link(handle)).then(svg => { qr.innerHTML = svg || '<p class="locmsg" style="padding:24px">The QR code couldn\'t load. Share your ID instead.</p>'; });
}
// Runs friends added you to, and friend requests waiting for you (shown at the top of Add a friend)
async function renderRequests(host, reopen) {
  try { if (FR.mode() === "cloud") await FR.loadInbox(); } catch {}
  for (const item of FR.inbox) {
    const i = item.info || {};
    host.append(h("div", { class: "fr-invite" },
      h("div", { class: "fr-row" }, avatar(item.p), h("div", null, h("b", null, `@${item.p.handle} added you to a run`),
        h("small", null, [fmtDate(i.date), i.distanceKm ? fmtKm(i.distanceKm) + " km" : null, i.place].filter(Boolean).join(", ")))),
      h("div", { class: "fr-invite__btns" },
        h("button", { class: "btn btn--primary", onclick: () => openLinkPicker(item) }, "Pick my run"),
        h("button", { class: "btn btn--quiet", onclick: async () => { try { await FR.answer(item); toast("Removed."); } catch { toast("Couldn't update. Try again."); } refreshFriendsUI(); reopen(); } }, "Not me"))));
  }
}
function showFriendBanner() {
  document.getElementById("frBanner")?.remove();
  const item = FR.inbox[0];
  if (!item) return;
  const b = h("button", { class: "fr-banner", id: "frBanner", onclick: () => { b.remove(); openFriendPicker({}); } }, avatar(item.p), h("span", null, `@${item.p.handle} added you to a run`), h("b", null, "Review"));
  document.body.append(b); setTimeout(() => b.remove(), 9000);
}
function refreshFriendsUI() {
  const btn = $("#idBtn"); if (!btn) return;
  const n = FR.mode() === "cloud" ? FR.pending() : 0, badge = btn.querySelector(".badge");
  if (badge) { badge.hidden = !n; badge.textContent = n; }
  if (state.mode === "globe" || state.mode === "city") { state.places = buildPlaces(allRuns()); renderWorld(); if (state.mode === "city") renderCity(); draw(); }
}
async function openLinkPicker(item) {
  const card = $("#addCard"), i = item.info || {};
  const mine = Store.runs.filter(r => !r.sample);
  const target = { date: i.date, startTime: i.startTime, distanceKm: i.distanceKm };
  const best = FR.bestMatch(target, mine);
  const t0 = i.date ? Date.parse(i.date) : Date.now();
  const ranked = mine.slice().sort((a, b) => (a === best ? -1 : b === best ? 1 : Math.abs(Date.parse(a.date || 0) - t0) - Math.abs(Date.parse(b.date || 0) - t0))).slice(0, 6);
  const pick = async runId => {
    try { await FR.answer(item, runId); toast(runId ? `Linked with @${item.p.handle}. Open the run to compare.` : `You and @${item.p.handle} are friends.`); }
    catch { toast("Couldn't link. Try again."); return; }
    closeSheet("#addSheet"); refreshFriendsUI();
    if (runId && Store.runs.some(r => r.id === runId)) openRun(runId);
  };
  card.replaceChildren(sheetHead("Which run is yours?", `@${item.p.handle}'s run${i.date ? " on " + fmtDate(i.date) : ""}${i.distanceKm ? ", " + fmtKm(i.distanceKm) + " km" : ""}${i.place ? ", " + i.place : ""}`, () => openFriendPicker({})));
  const list = h("div", { class: "choice" });
  for (const r of ranked) list.append(h("button", { class: "choice__btn fr-runpick", onclick: () => pick(r.id) },
    h("span", { class: "choice__ic", html: SHOE }),
    h("div", null, h("b", null, `${fmtKm(r.distanceKm)} km${r === best ? " · best match" : ""}`), h("span", null, [fmtDate(r.date), uniqJoin([r.place, r.city])].filter(Boolean).join(", ")))));
  if (!ranked.length) list.append(h("p", { class: "locmsg" }, "You haven't added any runs yet."));
  card.append(list,
    h("button", { class: "btn btn--quiet", style: "max-width:none;margin-top:12px", onclick: () => { closeSheet("#addSheet"); startAdd(); } }, "Add my run first"),
    h("button", { class: "btn btn--quiet btn--wide", style: "margin-top:10px", onclick: () => pick(null) }, "I didn't record it, just add them as a friend"));
}

/* --- add a friend (to a run, to the finish screen, or just as a friend) --- */
async function openFriendPicker(ctx = {}) {
  const card = $("#addCard"), demo = FR.mode() === "demo";
  const toRun = !!(ctx.run || ctx.pending);
  const input = h("input", { id: "frInput", autocomplete: "off", autocapitalize: "none", spellcheck: "false", placeholder: demo ? "e.g. ananya" : "their_id", maxlength: 80, enterkeyhint: "go", value: ctx.prefill || "" });
  const results = h("ul", { class: "locresults", id: "frResults" });
  const msg = h("p", { class: "locmsg", role: "status" }, demo ? "Preview: type any ID. Their run is made up to show the comparison." : "Ask them for their ID, or scan the QR code on their Run Atlas ID screen.");
  const goBack = () => ctx.pending ? renderSummary() : ctx.back ? ctx.back() : closeSheet("#addSheet");
  let busy = false;
  const pick = async p => {
    if (busy) return; busy = true;
    try {
      if (FR.mode() === "cloud" && p.id === ACCOUNT.user.id) { msg.className = "err"; msg.textContent = "That's your own ID."; return; }
      if (ctx.pending) { add.crew = (add.crew || []).filter(x => x.handle !== p.handle).concat([p]); renderSummary(); return; }
      if (ctx.run) {
        msg.className = "locmsg"; msg.textContent = `Adding @${p.handle}…`;
        const res = await FR.tag(ctx.run, p);
        toast(res === "linked" ? `Added @${p.handle}. Compare below.` : `Added @${p.handle}. Their stats show once they pick their run.`);
        closeSheet("#addSheet"); FR.crewCache.delete(ctx.run.id);
        const cur = findRun(ctx.run.id); if (cur && state.runId === cur.id) renderRunPanel(cur);
        return;
      }
      await FR.befriend(p); await FR.loadFriends(true).catch(() => {});
      toast(`You and @${p.handle} are now friends.`);
      refreshFriendsUI(); goBack();
    } catch (e) { msg.className = "err"; msg.textContent = e && e.code === "self" ? "That's your own ID." : "Couldn't add them. Check your connection and try again."; }
    finally { busy = false; }
  };
  const submit = async () => {
    const id = FR.parseId(input.value);
    if (!id) { msg.className = "err"; msg.textContent = "IDs are 3–20 letters, numbers or _."; return; }
    if (id === FR.myHandle() && FR.mode() === "cloud") { msg.className = "err"; msg.textContent = "That's your own ID."; return; }
    msg.className = "locmsg"; msg.textContent = `Looking up @${id}…`;
    let p = null; try { p = await FR.findHandle(id); } catch {}
    if (!p) { msg.className = "err"; msg.textContent = `No runner with the ID @${id}. Check the spelling.`; return; }
    const known = (FR.friends || []).find(f => f.id === p.id);
    pick({ ...p, color: known ? known.color : p.color });
  };
  let tmr = 0;
  input.addEventListener("input", () => {
    input.value = input.value.replace(/^@/, "");
    clearTimeout(tmr); const q = input.value.trim().toLowerCase();
    tmr = setTimeout(async () => {
      const rs = await FR.search(q).catch(() => []);
      if (input.value.trim().toLowerCase() !== q) return;
      results.replaceChildren(...rs.map(p => h("li", null, h("button", { type: "button", onclick: () => pick(p) },
        h("span", { class: "lr-main" }, h("b", null, "@" + p.handle), p.name ? h("small", null, p.name) : null), h("span", null, toRun ? "Add" : "Add friend")))));
    }, 220);
  });
  const form = h("form", { class: "fr-form", novalidate: true },
    h("div", { class: "field" }, h("label", { for: "frInput" }, "Their Run Atlas ID"), h("div", { class: "handlebox" }, h("span", null, "@"), input)),
    h("div", { class: "fr-formbtns" },
      h("button", { class: "btn btn--primary", type: "submit" }, "Add"),
      h("button", { class: "btn btn--quiet", type: "button", onclick: () => openScanner(id => { input.value = id; submit(); }) }, h("span", { class: "btn__ic", html: ICON_SCAN }), "Scan QR")));
  form.addEventListener("submit", e => { e.preventDefault(); submit(); });
  const requests = h("div", { class: "fr-requests" });
  card.replaceChildren(sheetHead(toRun ? "Add a friend to this run" : "Add a friend", toRun ? "You'll see their stats next to yours." : null, ctx.pending || ctx.back ? goBack : null), requests, form, results, msg);
  try {
    await FR.loadFriends();
    if (!toRun) await renderRequests(requests, () => openFriendPicker(ctx));
    const fl = (FR.friends || []).filter(f => !(add.crew || []).some(c => c.handle === f.handle && ctx.pending));
    if (fl.length) card.append(h("h3", { class: "fr-h" }, "Your friends"),
      h("div", { class: "fr-quick" }, ...fl.map(f => h("button", { class: "fr-pill", type: "button", onclick: toRun ? () => pick(f) : () => openFriendSheet(f, () => openFriendPicker(ctx)) }, avatar(f, 26), "@" + f.handle))));
  } catch {}
  openSheet("#addSheet");
  if (ctx.prefill) submit(); else setTimeout(() => input.focus(), 60);
}
async function tagMany(run, people) {
  const done = [];
  for (const p of people) { try { await FR.tag(run, p); done.push("@" + p.handle); } catch {} }
  if (done.length) toast(`Added ${done.join(", ")} to this run.`);
  const cur = findRun(run.id); if (cur && state.runId === cur.id) renderRunPanel(cur);
}

/* --- friends on a run: comparison --- */
function compareCard(me, c) {
  const f = c.run, p = c.p, col = p.color || FRIEND_COLORS[0];
  const pace = r => r.paceSec || (r.durationSec && r.distanceKm ? r.durationSec / r.distanceKm : null);
  const rows = [
    ["Distance", me.distanceKm, f.distanceKm, v => fmtKm(v) + " km", "high"],
    ["Time", me.durationSec, f.durationSec, v => fmtDur(v)],
    ["Avg pace", pace(me), pace(f), v => fmtPace(v) + " /km", "low"],
    ["Avg heart rate", me.avgHr, f.avgHr, v => Math.round(v) + " bpm"],
    ["Max heart rate", me.maxHr, f.maxHr, v => Math.round(v) + " bpm"],
    ["Elevation gain", me.elevationM, f.elevationM, v => Math.round(v) + " m"],
    ["Cadence", me.cadence, f.cadence, v => Math.round(v) + " spm"],
    ["Calories", me.calories, f.calories, v => Math.round(v) + " kcal"]].filter(r => r[1] != null || r[2] != null);
  const grid = h("div", { class: "fr-cmp" },
    h("span"), h("span", { class: "fr-cmp__who" }, h("i", { style: "background:var(--volt)" }), "You"), h("span", { class: "fr-cmp__who" }, h("i", { style: `background:${col}` }), "@" + p.handle));
  for (const [label, a, b, fmt, better] of rows) {
    const win = better && a != null && b != null && Math.abs(a - b) > 1e-9 ? ((better === "low" ? a < b : a > b) ? "a" : "b") : null;
    grid.append(h("span", { class: "fr-cmp__l" }, label),
      h("b", { class: win === "a" ? "is-win" : "" }, a != null ? fmt(a) : "–"),
      h("b", { class: win === "b" ? "is-win" : "", style: win === "b" ? `color:${col}` : "" }, b != null ? fmt(b) : "–"));
  }
  const pa = pace(me), pb = pace(f);
  let line = null;
  if (pa && pb) { const d = Math.round(pb - pa); line = Math.abs(d) < 2 ? `Same pace as @${p.handle}.` : d > 0 ? `You were ${fmtPace(d)} /km faster than @${p.handle}.` : `@${p.handle} was ${fmtPace(-d)} /km faster than you.`; }
  const card = h("div", { class: "rp-card fr-card" },
    h("div", { class: "fr-row" }, avatar(p), h("div", null, h("b", null, "@" + p.handle), h("small", null, [fmtDate(f.date), uniqJoin([f.place, f.city])].filter(Boolean).join(", ") || "Their run")),
      c.noRemove ? null : h("button", { class: "fr-x", "aria-label": `Remove @${p.handle} from this run`, html: ICON_X, onclick: async () => { try { await FR.untag(me, c); renderRunPanel(findRun(me.id) || me); } catch { toast("Couldn't remove. Try again."); } } })),
    line ? h("p", { class: "fr-line" }, line) : null, grid);
  const sa = (me.splits || []).filter(x => x.paceSec), sb = (f.splits || []).filter(x => x.paceSec), n = Math.min(sa.length, sb.length);
  if (n) {
    const all = [...sa.slice(0, n), ...sb.slice(0, n)].map(x => x.paceSec), lo = Math.min(...all), hi = Math.max(...all);
    const w = v => (hi === lo ? 100 : 45 + 55 * (hi - v) / (hi - lo)).toFixed(1) + "%";
    const sp = h("div", { class: "fr-splits", "aria-label": "Pace for each kilometre, you and your friend" });
    for (let k = 0; k < n; k++) sp.append(h("span", { class: "n" }, sa[k].km),
      h("span", { class: "bars" }, h("i", { style: `width:${w(sa[k].paceSec)};background:var(--volt)` }), h("i", { style: `width:${w(sb[k].paceSec)};background:${col}` })),
      h("span", { class: "v" }, fmtPace(sa[k].paceSec), h("br"), h("em", { style: `color:${col}` }, fmtPace(sb[k].paceSec))));
    card.append(h("p", { class: "fr-sub" }, "Splits"), sp);
  }
  if (f.route) card.append(h("p", { class: "fr-sub", style: "margin-top:10px" }, h("i", { class: "fr-dash", style: `border-color:${col}` }), ` @${p.handle}'s route is the dotted line on the map.`));
  return card;
}
function friendsSection(r) {
  const host = h("div", { class: "fr-section" });
  const addBtn = h("button", { class: "rp-btn rp-btn--volt fr-addrun", onclick: () => openFriendPicker({ run: r }) }, h("span", { class: "btn__ic", html: ICON_PEOPLE }), "Add a friend");
  if (FR.mode() === "off") { host.append(h("p", { class: "rp-note", style: "margin-top:0" }, "Ran with someone? Once accounts are on, add them here and compare your stats.")); return host; }
  host.append(h("p", { class: "rp-note", style: "margin-top:0" }, "Loading…"));
  FR.crew(r).then(list => {
    if (state.runId !== r.id) return;
    host.replaceChildren();
    state.friendRoutes = { runId: r.id, items: list.filter(c => c.run && c.run.route).map(c => ({ route: c.run.route, color: c.p.color || FRIEND_COLORS[0] })) };
    draw();
    if (!list.length) host.append(h("p", { class: "rp-note", style: "margin-top:0" }, "Ran with someone? Add them to see their stats next to yours."));
    for (const c of list) {
      if (c.run) { host.append(compareCard(r, c)); continue; }
      host.append(h("div", { class: "rp-card fr-card" }, h("div", { class: "fr-row" }, avatar(c.p),
        h("div", null, h("b", null, "@" + c.p.handle), h("small", null, c.status === "declined" ? "Said they weren't on this run." : "Waiting for them to pick their run.")),
        h("button", { class: "fr-x", "aria-label": `Remove @${c.p.handle} from this run`, html: ICON_X, onclick: async () => { try { await FR.untag(r, c); renderRunPanel(findRun(r.id) || r); } catch { toast("Couldn't remove. Try again."); } } }))));
    }
    host.append(addBtn);
  }).catch(() => { host.replaceChildren(h("p", { class: "rp-note", style: "margin-top:0" }, "Friends couldn't be loaded."), addBtn); });
  return host;
}
function visibilityRow(r) {
  const pub = (r.visibility || "public") === "public";
  const set = async v => { if ((r.visibility || "public") === v) return; try { await Store.save({ ...r, visibility: v }, null); toast(v === "public" ? "Friends can see this run." : "Only you can see this run."); } catch { toast("Couldn't change it. Try again."); } };
  return h("div", { class: "fr-vis" },
    h("span", { class: "fr-vis__ic", html: pub ? ICON_GLOBE : ICON_PRIVATE }),
    h("div", null, h("b", null, pub ? "Public" : "Private"), h("small", null, pub ? "Your friends can see this run on their map." : "Only you. Friends you add to it can still compare.")),
    h("div", { class: "rs-seg fr-seg", role: "group", "aria-label": "Who can see this run" },
      h("button", { "aria-pressed": String(pub), onclick: () => set("public") }, "Public"),
      h("button", { "aria-pressed": String(!pub), onclick: () => set("private") }, "Private")));
}
// A friend's sheet: who they are, and removing them
function openFriendSheet(f, back) {
  const card = $("#addCard");
  const remove = h("button", { class: "btn btn--danger btn--wide fr-remove", type: "button" }, "Remove friend");
  const note = h("p", { class: "locmsg", role: "status" }, `You won't see each other's runs any more. You can add @${f.handle} again any time.`);
  remove.addEventListener("click", async () => {
    remove.disabled = true;
    try { await FR.unfriend(f); toast(`Removed @${f.handle}.`); closeSheet("#addSheet"); refreshFriendsUI(); }
    catch { remove.disabled = false; note.className = "err"; note.textContent = "Couldn't remove them. Check your connection and try again."; }
  });
  card.replaceChildren(sheetHead("@" + f.handle, f.name || null, back || null), remove, note);
  openSheet("#addSheet");
}
function friendChips(host) {
  const fl = (FR.friends || []).filter(f => f.status === "friends");
  for (const f of fl) {
    const on = FR.shown.has(f.id), n = on ? (FR.runsOf.get(f.id) || []).length : null;
    const b = h("button", { class: "chip fr-chip" + (on ? " is-on" : ""), "aria-pressed": String(on), style: on ? `border-color:${f.color}` : "",
      "aria-label": `${on ? "Hide" : "Show"} @${f.handle}'s runs on the map` },
      h("span", { class: "dot fr-dot", style: `background:${f.color}` }, on ? h("span", { html: ICON_CHECK }) : FR.initial(f)), "@" + f.handle, n != null ? h("i", null, n) : null);
    let held = false, timer = 0;          // press and hold (or right-click) a friend to manage them
    const cancel = () => clearTimeout(timer);
    b.addEventListener("pointerdown", () => { held = false; cancel(); timer = setTimeout(() => { held = true; if (navigator.vibrate) navigator.vibrate(15); openFriendSheet(f); }, 500); });
    for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, cancel);
    b.addEventListener("contextmenu", e => { e.preventDefault(); cancel(); held = true; openFriendSheet(f); });
    b.addEventListener("click", async () => {
      if (held) { held = false; return; }
      b.disabled = true;
      let nowOn = false;
      try { nowOn = await FR.toggle(f); } catch { toast(`Couldn't load @${f.handle}'s runs. Try again.`); }
      b.disabled = false;
      state.places = buildPlaces(allRuns());
      if (state.mode === "city" && !curPlace()) { goWorld(); return; }
      renderWorld(); if (state.mode === "city") renderCity(); draw();
      if (nowOn) {
        const theirs = state.places.filter(p => p.runs.some(r => r.friend && r.friend.id === f.id));
        if (!theirs.length) toast(`@${f.handle} has no public runs yet.`);
        else if (state.mode === "globe") fitPlaces(theirs.concat(state.places.filter(p => p.runs.some(r => !r.friend))));
      }
    });
    host.append(b);
  }
  host.append(h("button", { class: "chip fr-chip fr-chip--add", onclick: () => openFriendPicker({}), "aria-label": fl.length ? "Add friends" : "Add friends to see their runs here" },
    h("span", { class: "dot fr-dot fr-dot--add", html: ICON_PEOPLE }), fl.length ? "Add" : "Add friends to see their runs"));
}

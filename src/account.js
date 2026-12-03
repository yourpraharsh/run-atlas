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
    this.sb = window.RACloud.createClient(this.cfg.supabaseUrl, this.cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    const { data } = await this.sb.auth.getSession();
    this.user = data.session ? data.session.user : null;
    if (!this.user) await this.gate();
    await this.ensureProfile();
    this.sb.auth.onAuthStateChange((ev, session) => { if (ev === "SIGNED_OUT") location.reload(); if (session) this.user = session.user; });
  },
  async token() { const { data } = await this.sb.auth.getSession(); return data.session ? data.session.access_token : null; },
  // Full-screen sign-in / sign-up
  gate() {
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
              const { data, error } = await this.sb.auth.signUp({ email: em, password: pw });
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
          mode === "in" ? h("button", { class: "linkbtn", type: "button", style: "margin-top:14px", onclick: async () => {
            const em = email.value.trim(); if (!/^\S+@\S+\.\S+$/.test(em)) return render("Enter your email first, then tap Forgot password.", true);
            const { error } = await this.sb.auth.resetPasswordForEmail(em);
            render(error ? "Couldn't send the reset email. Try again." : `A password reset link is on its way to ${em}.`, !!error);
          } }, "Forgot password?") : null));
        setTimeout(() => (msg ? pass : email).focus(), 50);
      };
      render(); document.body.append(wrap);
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
    const { error } = await ACCOUNT.sb.from("runs").upsert({ id: run.id, user_id: ACCOUNT.user.id, data: run, run_date: run.date || null, distance_km: run.distanceKm || null });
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

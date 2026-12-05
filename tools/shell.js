/* Trainings-Tracker: Anmeldung (E-Mail + Passwort, Selbstregistrierung) und Datenzugriff über Supabase.
   Stellt der App dieselbe Schnittstelle bereit wie vorher im Claude-Artifact (window.claude.use("db" | "user")). */
(() => {
  "use strict";
  const cfg = window.APP_CONFIG || {};
  const box = document.getElementById("authbox"), appEl = document.getElementById("app");
  const h = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); } for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c)); return e; };

  if (!cfg.supabaseUrl || /DEIN|XXXX/.test(cfg.supabaseUrl) || !window.supabase) {
    appEl.hidden = true;
    box.replaceChildren(h("div", { class: "authcard" }, h("h1", { text: "JV Coaching" }), h("p", { class: "muted", text: "Die App ist noch nicht mit der Datenbank verbunden. Trag in config.js die Supabase-URL und den anon key ein (siehe README)." })));
    return;
  }
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

  /* ---------- Datenzugriff mit der Schnittstelle der App ---------- */
  function makeDb() {
    const listeners = new Set();
    const refreshAll = () => listeners.forEach(f => f());
    const snapDoc = (path, row) => ({ id: path.split("/").pop(), exists: !!row, data: () => (row ? row.data : undefined), metadata: { fromCache: false, hasPendingWrites: false } });
    const fail = e => { const err = { code: e && (e.code === "42501" || e.code === "22023" || e.code === "PGRST301") ? "invalid_argument" : "unavailable", message: (e && e.message) || "Fehler" }; return err; };
    const isObj = v => v && typeof v === "object" && !Array.isArray(v);
    const merge = (a, b) => { const o = { ...(a || {}) }; for (const [k, v] of Object.entries(b || {})) o[k] = isObj(v) && isObj(o[k]) ? merge(o[k], v) : v; return o; };
    async function getDoc(path) { const { data, error } = await sb.from("docs").select("path,data").eq("path", path).maybeSingle(); if (error) throw fail(error); return snapDoc(path, data); }
    async function query(path, ord, lim) {
      const { data, error } = await sb.from("docs").select("path,data").eq("parent", path);
      if (error) throw fail(error);
      let rows = data || [];
      if (ord) rows.sort((a, b) => { const x = a.data[ord.f], y = b.data[ord.f]; const c = x == null ? 1 : y == null ? -1 : x < y ? -1 : x > y ? 1 : 0; return ord.dir === "desc" ? -c : c; });
      if (lim) rows = rows.slice(0, lim);
      const docs = rows.map(r => snapDoc(r.path, r));
      return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] };
    }
    function watch(run, next, error) {
      let alive = true;
      const tick = () => run().then(v => { if (alive) next(v); }, e => { if (alive && error) error(e); });
      listeners.add(tick); tick();
      return () => { alive = false; listeners.delete(tick); };
    }
    setInterval(() => { if (!document.hidden) refreshAll(); }, 20000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshAll(); });
    const docRef = path => ({
      id: path.split("/").pop(), path,
      get: () => getDoc(path),
      set: async d => { const { error } = await sb.from("docs").upsert({ path, data: d }); if (error) throw fail(error); refreshAll(); },
      update: async d => { const cur = await getDoc(path); if (!cur.exists) throw { code: "invalid_argument", message: "Dokument fehlt" }; const { error } = await sb.from("docs").update({ data: merge(cur.data(), d) }).eq("path", path); if (error) throw fail(error); refreshAll(); },
      delete: async () => { const { error } = await sb.from("docs").delete().eq("path", path); if (error) throw fail(error); refreshAll(); },
      onSnapshot: (next, error) => watch(() => getDoc(path), next, error),
      collection: c => colRef(path + "/" + c)
    });
    const colRef = (path, ord, lim) => ({
      path,
      orderBy: (f, dir) => colRef(path, { f, dir: dir || "asc" }, lim),
      limit: n => colRef(path, ord, n),
      get: () => query(path, ord, lim),
      onSnapshot: (next, error) => watch(() => query(path, ord, lim), next, error),
      doc: id => docRef(path + "/" + (id || crypto.randomUUID())),
      add: async d => { const r = docRef(path + "/" + crypto.randomUUID()); await r.set(d); return r; }
    });
    return { doc: docRef, collection: p => colRef(p) };
  }

  /* ---------- Anmeldung ---------- */
  let started = false;
  async function start(session) {
    if (started) return; started = true;
    const user = session.user;
    const { data: co } = await sb.from("coaches").select("user_id").eq("user_id", user.id).maybeSingle();
    const coach = !!co, db = makeDb();
    const userApi = { id: async () => user.id, isOwner: async () => coach, canEdit: async () => coach, can: async () => null, me: async () => ({ id: user.id, name: "", email: user.email, isOwner: coach, canEdit: coach, avatarUrl: "", color: "" }) };
    const fnApi = { invoke: async (name, body) => { const { data, error } = await sb.functions.invoke(name, { body }); if (error) throw error; return data; } };
    /* Videos (öffentlicher Bucket "videos", hochladen nur Trainer) */
    const storageApi = {
      upload: async (path, file) => { const { error } = await sb.storage.from("videos").upload(path, file, { contentType: file.type || "video/mp4", upsert: true, cacheControl: "31536000" }); if (error) throw error; return sb.storage.from("videos").getPublicUrl(path).data.publicUrl; },
      remove: async path => { await sb.storage.from("videos").remove([path]); } };
    window.claude = { use: async n => n === "db" ? db : n === "user" ? userApi : n === "fn" ? fnApi : n === "storage" ? storageApi : null };
    box.replaceChildren(h("div", { class: "userbar" }, h("span", { text: user.email + (coach ? " · Trainer" : "") }), h("button", { class: "small ghost", onclick: async () => { await sb.auth.signOut(); location.reload(); } }, "Abmelden")));
    appEl.hidden = false;
    window.startApp();
  }

  function authForm(mode, msg) {
    appEl.hidden = true;
    const st = { email: "", pw: "", pw2: "" };
    const err = h("p", { class: "err", role: "alert" }), info = h("p", { class: "ok", role: "status" }, msg || "");
    const field = (id, label, type, key, ac) => h("label", { for: id }, label, h("input", { id, type, autocomplete: ac, required: true, oninput: e => st[key] = e.target.value }));
    const busy = (btn, on) => { btn.disabled = on; };
    const tabs = h("div", { class: "seg wide2", role: "tablist" },
      h("button", { class: "toggle", "aria-pressed": String(mode === "login"), onclick: () => authForm("login") }, "Anmelden"),
      h("button", { class: "toggle", "aria-pressed": String(mode === "register"), onclick: () => authForm("register") }, "Registrieren"));
    let form;
    if (mode === "reset-new") {
      const btn = h("button", { class: "primary", type: "submit" }, "Passwort speichern");
      form = h("form", { class: "stack", onsubmit: async e => { e.preventDefault(); err.textContent = ""; if (st.pw.length < 8) { err.textContent = "Mindestens 8 Zeichen."; return; } if (st.pw !== st.pw2) { err.textContent = "Die Passwörter stimmen nicht überein."; return; } busy(btn, true); const { error } = await sb.auth.updateUser({ password: st.pw }); busy(btn, false); if (error) { err.textContent = "Speichern fehlgeschlagen: " + error.message; return; } const { data } = await sb.auth.getSession(); if (data.session) start(data.session); } },
        h("h2", { text: "Neues Passwort festlegen" }), field("au-pw", "Neues Passwort (mind. 8 Zeichen)", "password", "pw", "new-password"), field("au-pw2", "Passwort wiederholen", "password", "pw2", "new-password"), btn, err);
    } else if (mode === "forgot") {
      const btn = h("button", { class: "primary", type: "submit" }, "Link zum Zurücksetzen senden");
      form = h("form", { class: "stack", onsubmit: async e => { e.preventDefault(); err.textContent = ""; busy(btn, true); const { error } = await sb.auth.resetPasswordForEmail(st.email.trim(), { redirectTo: location.origin + location.pathname }); busy(btn, false); if (error) { err.textContent = "Das hat nicht geklappt: " + error.message; return; } info.textContent = "Wenn ein Konto mit dieser E-Mail existiert, ist ein Link unterwegs. Öffne ihn auf diesem Gerät."; } },
        h("h2", { text: "Passwort vergessen" }), field("au-email", "E-Mail", "email", "email", "email"), btn, h("button", { class: "small ghost", type: "button", onclick: () => authForm("login") }, "Zurück zur Anmeldung"), err, info);
    } else {
      const reg = mode === "register";
      const btn = h("button", { class: "primary", type: "submit" }, reg ? "Konto erstellen" : "Anmelden");
      form = h("form", { class: "stack", onsubmit: async e => {
        e.preventDefault(); err.textContent = ""; info.textContent = "";
        const email = st.email.trim();
        if (reg) {
          if (st.pw.length < 8) { err.textContent = "Das Passwort braucht mindestens 8 Zeichen."; return; }
          if (st.pw !== st.pw2) { err.textContent = "Die Passwörter stimmen nicht überein."; return; }
          busy(btn, true);
          const { data, error } = await sb.auth.signUp({ email, password: st.pw, options: { emailRedirectTo: location.origin + location.pathname } });
          busy(btn, false);
          if (error) { err.textContent = /registered|exists/i.test(error.message) ? "Mit dieser E-Mail gibt es schon ein Konto. Melde dich an." : "Registrierung fehlgeschlagen: " + error.message; return; }
          if (data.session) start(data.session); else authForm("login", "Fast geschafft: Wir haben dir eine E-Mail geschickt. Bestätige deine Adresse über den Link und melde dich dann an.");
        } else {
          busy(btn, true);
          const { data, error } = await sb.auth.signInWithPassword({ email, password: st.pw });
          busy(btn, false);
          if (error) { err.textContent = /confirm/i.test(error.message) ? "Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Mail." : "E-Mail oder Passwort stimmt nicht."; return; }
          start(data.session);
        }
      } },
        field("au-email", "E-Mail", "email", "email", "email"),
        field("au-pw", reg ? "Passwort (mind. 8 Zeichen)" : "Passwort", "password", "pw", reg ? "new-password" : "current-password"),
        reg ? field("au-pw2", "Passwort wiederholen", "password", "pw2", "new-password") : null,
        btn, err, info,
        reg ? h("p", { class: "small-t muted", text: "Mit der Registrierung werden deine Trainingsdaten gespeichert und sind für deinen Trainer sichtbar." }) : h("button", { class: "small ghost", type: "button", onclick: () => authForm("forgot") }, "Passwort vergessen?"));
    }
    box.replaceChildren(h("div", { class: "authcard" }, h("h1", { text: "JV Coaching" }), mode === "login" || mode === "register" ? tabs : null, form));
    const first = box.querySelector("input"); if (first) first.focus();
  }

  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === "PASSWORD_RECOVERY") { started = false; authForm("reset-new"); return; }
    if (ev === "SIGNED_IN" && session && !started && !/type=recovery/.test(location.hash)) start(session);
  });
  sb.auth.getSession().then(({ data }) => { if (data.session && !/type=recovery/.test(location.hash)) start(data.session); else if (!started && !/type=recovery/.test(location.hash)) authForm("login"); });
})();

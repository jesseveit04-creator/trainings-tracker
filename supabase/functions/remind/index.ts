// Trainings-Erinnerungen per Web-Push.
// Wird alle 5 Minuten per pg_cron aufgerufen (Header x-cron-secret) und schickt fällige Erinnerungen.
// Die App legt pro Nutzer an:
//   clients/<uid>/push/sub-<id>   { sub: PushSubscription-JSON }
//   clients/<uid>/push/schedule   { list: [{ at, title, body }] }  (berechnet in der App)
// Der Server merkt sich in clients/<uid>/push/state { lastSent }, was schon verschickt wurde.
// Mit dem Login-Token eines Nutzers und { test: true } wird sofort eine Test-Nachricht an ihn geschickt.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
webpush.setVapidDetails("https://jesseveit04-creator.github.io/trainings-tracker/", Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);
const CRON = Deno.env.get("CRON_SECRET") || "";
const MAX_LATE = 3 * 3600e3; // ältere, verpasste Erinnerungen nicht mehr schicken
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const body = await req.json().catch(() => ({}));
  let only: string | null = null;
  if (!CRON || req.headers.get("x-cron-secret") !== CRON) {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data } = await sb.auth.getUser(token);
    if (!data?.user || !body?.test) return json({ error: "unauthorized" }, 401);
    only = data.user.id;
  }
  let q = sb.from("docs").select("path,data");
  q = only ? q.eq("parent", "clients/" + only + "/push") : q.like("parent", "clients/%/push");
  const { data: rows, error } = await q;
  if (error) return json({ error: error.message }, 500);

  const users: Record<string, { subs: { path: string; sub: unknown }[]; list: { at: number; title: string; body: string }[]; last: number }> = {};
  for (const r of rows || []) {
    const [, uid, , name] = r.path.split("/");
    const u = (users[uid] ||= { subs: [], list: [], last: 0 });
    if (name.startsWith("sub-") && r.data?.sub) u.subs.push({ path: r.path, sub: r.data.sub });
    else if (name === "schedule") u.list = Array.isArray(r.data?.list) ? r.data.list : [];
    else if (name === "state") u.last = +r.data?.lastSent || 0;
  }

  const now = Date.now(), out: Record<string, number> = {};
  for (const [uid, u] of Object.entries(users)) {
    if (!u.subs.length) continue;
    let msg: { title: string; body: string } | null = null, newest = 0;
    if (only) msg = { title: "JV Coaching", body: "Test: Erinnerungen sind aktiv. So erinnert dich die App an deine Trainingstage." };
    else {
      const due = u.list.filter(x => x && x.at <= now && x.at > Math.max(u.last, now - MAX_LATE)).sort((a, b) => b.at - a.at);
      if (!due.length) continue;
      msg = { title: due[0].title, body: due[0].body }; newest = due[0].at;
    }
    let sent = 0;
    for (const s of u.subs) {
      try { await webpush.sendNotification(s.sub as webpush.PushSubscription, JSON.stringify({ ...msg, url: "./" }), { TTL: 6 * 3600 }); sent++; }
      catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) await sb.from("docs").delete().eq("path", s.path); }
    }
    if (newest) await sb.from("docs").upsert({ path: "clients/" + uid + "/push/state", data: { lastSent: newest } });
    out[uid.slice(0, 4)] = sent;
  }
  return json({ ok: true, sent: out });
});

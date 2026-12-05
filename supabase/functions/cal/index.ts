// Kalender-Abo (iCalendar/ICS) für iPhone- und Google-Kalender.
// Aufruf: GET /functions/v1/cal?t=<geheimer Token>. Die App legt die Termine in
// clients/<uid>/push/calendar { token, events: [{ date: "YYYY-MM-DD", start?: ms, title, desc }] } ab.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const DURATION_MIN = 75;
const esc = (s: string) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const enc = new TextEncoder();
function fold(line: string): string { // max. 75 Bytes pro Zeile (RFC 5545)
  const out: string[] = []; let cur = "", len = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (len + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; len = 0; } cur += ch; len += b; }
  out.push(cur); return out.join("\r\n ");
}
const hash = (x: string) => { let h = 5381; for (let k = 0; k < x.length; k++) h = ((h << 5) + h + x.charCodeAt(k)) >>> 0; return h.toString(36); };
const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const dateOnly = (iso: string) => iso.replace(/-/g, "");
const nextDay = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1, d + 1)); return t.toISOString().slice(0, 10).replace(/-/g, ""); };

Deno.serve(async req => {
  const t = new URL(req.url).searchParams.get("t") || "";
  if (!/^[A-Za-z0-9_-]{20,}$/.test(t)) return new Response("not found", { status: 404 });
  const { data, error } = await sb.from("docs").select("path,data").like("path", "clients/%/push/calendar").eq("data->>token", t).limit(1);
  if (error) return new Response("error", { status: 500 });
  if (!data || !data.length) return new Response("not found", { status: 404 });
  // Abruf protokollieren (hilft bei der Fehlersuche: hat der Kalender den Link je abgerufen?)
  const statPath = data[0].path.replace(/calendar$/, "calstat");
  const { data: st } = await sb.from("docs").select("data").eq("path", statPath).maybeSingle();
  const prev = (st && st.data) || {};
  await sb.from("docs").upsert({ path: statPath, data: { last: Date.now(), ua: (req.headers.get("user-agent") || "").slice(0, 160), n: (+prev.n || 0) + 1, first: prev.first || Date.now() } });
  const doc = data[0].data || {}, events = Array.isArray(doc.events) ? doc.events : [], now = utc(Date.now());
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//JV Coaching//Training//DE", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:JV Coaching Training", "X-WR-TIMEZONE:" + (doc.tz || "Europe/Berlin"), "REFRESH-INTERVAL;VALUE=DURATION:PT3H", "X-PUBLISHED-TTL:PT3H"];
  events.forEach((e: { date: string; start?: number; title: string; desc?: string }) => {
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return;
    L.push("BEGIN:VEVENT", "UID:" + e.date + "-" + hash(String(e.title).replace(/^✓ /, "")) + "-" + t.slice(0, 8) + "@jv-coaching", "DTSTAMP:" + now);
    if (e.start) L.push("DTSTART:" + utc(e.start), "DTEND:" + utc(e.start + DURATION_MIN * 60e3));
    else L.push("DTSTART;VALUE=DATE:" + dateOnly(e.date), "DTEND;VALUE=DATE:" + nextDay(e.date));
    L.push("SUMMARY:" + esc(e.title), "DESCRIPTION:" + esc(e.desc || ""), "URL:https://jesseveit04-creator.github.io/trainings-tracker/", "TRANSP:" + (e.start ? "OPAQUE" : "TRANSPARENT"), "END:VEVENT");
  });
  L.push("END:VCALENDAR");
  return new Response(L.map(fold).join("\r\n") + "\r\n", { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": "inline; filename=jv-coaching.ics", "Cache-Control": "no-cache" } });
});

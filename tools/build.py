"""Baut public/index.html aus src/app.html (der App aus dem Artifact) und tools/shell.js (Login + Datenbank).
Aufruf:  python3 tools/build.py
"""
import pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
src = (root / "src" / "app.html").read_text(encoding="utf-8")
shell = (root / "tools" / "shell.js").read_text(encoding="utf-8")

style = src[src.index("<style>") + 7: src.index("</style>")]
body = src[src.index("</style>") + 8: src.index("<script>")]
script = src[src.index("<script>") + 8: src.rindex("</script>")]

# App erst nach der Anmeldung starten
head = '(() => {\n"use strict";'
assert script.lstrip().startswith(head), "App-Skript hat unerwarteten Anfang"
script = script.replace(head, 'window.startApp = () => {\n"use strict";', 1)
tail = "render();\ninit();\n})();"
assert script.rstrip().endswith(tail), "App-Skript hat unerwartetes Ende"
script = script.rstrip()[: -len(tail)] + "render();\ninit();\n};\n"

# Texte, die sich auf claude.ai bezogen
repl = {
    "Speichern abgelehnt: Du hast nur Lesezugriff. Bitte deinen Trainer, dich mit Bearbeiten-Zugriff einzuladen.": "Speichern abgelehnt: keine Berechtigung für diesen Bereich.",
    "Teile diese App über das Teilen-Menü mit deinen Kunden. Sobald sich jemand anmeldet und ein Profil anlegt,": "Schick deinen Kunden den Link zur App. Sobald sich jemand registriert und ein Profil anlegt,",
    "Melde dich bei claude.ai an und öffne den Link, den dir dein Trainer geschickt hat.": "Melde dich an.",
}
for a, b in repl.items():
    script = script.replace(a, b)

extra_css = """
:root { padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; }
img { max-width: 100%; }
[hidden] { display: none !important; }
.authcard { max-width: 420px; margin: 8vh auto 0; padding: 24px max(16px, env(safe-area-inset-right, 0px)) 24px max(16px, env(safe-area-inset-left, 0px)); display: flex; flex-direction: column; gap: 16px; }
.authcard form { display: flex; flex-direction: column; gap: 12px; }
.authcard .ok { color: var(--ok); font-weight: 500; margin: 0; }
.authcard .err:empty, .authcard .ok:empty { display: none; }
.userbar { max-width: 760px; margin: 0 auto; display: flex; justify-content: flex-end; align-items: center; gap: 8px; font-size: .8rem; color: var(--muted);
  padding: 6px max(16px, env(safe-area-inset-right, 0px)) 0 max(16px, env(safe-area-inset-left, 0px)); }
"""

page = f"""<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>JV Coaching</title>
<meta name="theme-color" content="#1f5a43">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="JV Coaching">
<style>{style}{extra_css}</style>
</head>
<body>
<div id="authbox"></div>
{body.replace('<div id="app">', '<div id="app" hidden>')}
<script src="vendor/supabase.js"></script>
<script src="config.js"></script>
<script>
{script}
</script>
<script>
{shell}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {{}});
</script>
</body>
</html>
"""
page = re.sub(r'<link rel="preconnect"[^>]*>\s*', "", page)
page = re.sub(r'<link rel="stylesheet" href="https://fonts.googleapis.com[^>]*>\s*', "", page)
(root / "public" / "index.html").write_text(page, encoding="utf-8")
print("public/index.html gebaut:", len(page), "Zeichen")

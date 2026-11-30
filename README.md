# Trainings-Tracker – eigene Web-App mit Kunden-Login

Kunden registrieren sich selbst mit E-Mail und Passwort. Jeder Kunde sieht nur seine eigenen Daten,
du als Trainer siehst alle Kunden und legst die Split-Regeln fest.
Die App läuft im Browser und lässt sich auf dem Handy über „Zum Home-Bildschirm“ wie eine App installieren.

```
public/            ← diese Dateien kommen ins Internet (Hosting)
  index.html       App + Login
  config.js        ← hier trägst du deine Supabase-Daten ein
  vendor/          Supabase-Bibliothek (lokal, kein externes CDN)
  manifest.webmanifest, sw.js, icon*.png, icon.svg   App-Installation
supabase/schema.sql  ← Datenbank einrichten (einmalig)
src/app.html         App-Quelle (aus dem Claude-Artifact)
tools/               build.py baut public/index.html neu, shell.js = Login + Datenzugriff
```

## Einrichtung (ca. 20 Minuten)

### 1. Supabase-Projekt anlegen
1. Auf **supabase.com** kostenlos registrieren und **New project** anlegen.
2. **Region: Central EU (Frankfurt)** wählen (Daten bleiben in der EU).
3. Ein sicheres Datenbank-Passwort vergeben und notieren.

### 2. Datenbank einrichten
1. Im Projekt links **SQL Editor** öffnen.
2. Den kompletten Inhalt von `supabase/schema.sql` einfügen und **Run** klicken.

### 3. Login einstellen
Unter **Authentication**:
1. **Sign In / Providers → Email** muss aktiv sein. „Confirm email“ eingeschaltet lassen (Kunden bestätigen ihre Adresse per Link).
2. **URL Configuration → Site URL**: die Adresse deiner App eintragen (nach Schritt 5, z. B. `https://dein-name.netlify.app`).
   Dieselbe Adresse zusätzlich unter **Redirect URLs** eintragen.
3. **Wichtig für den Echtbetrieb:** Supabase verschickt ohne eigenes E-Mail-Konto nur sehr wenige Mails pro Stunde.
   Unter **Authentication → Emails → SMTP Settings** einen Mail-Anbieter eintragen (z. B. Brevo, Mailjet oder dein Webhosting-Postfach).
   Dort kannst du auch die Texte der Bestätigungs- und Passwort-Mails auf Deutsch anpassen.

### 4. Zugangsdaten eintragen
1. In Supabase **Project Settings → API** (bzw. **API Keys**) öffnen.
2. **Project URL** und den **anon / publishable key** kopieren.
3. In `public/config.js` eintragen:
   ```js
   window.APP_CONFIG = {
     supabaseUrl: "https://abcdefgh.supabase.co",
     supabaseAnonKey: "eyJ..."
   };
   ```
   Den **service_role / secret key** niemals hier eintragen.

### 5. App online stellen
Einfachster Weg ohne Programmierkenntnisse: **Netlify Drop**
1. **app.netlify.com/drop** öffnen (kostenloses Konto).
2. Den Ordner **`public`** in das Feld ziehen. Fertig: du bekommst eine Adresse wie `https://dein-name.netlify.app`.
3. Diese Adresse in Supabase als Site URL eintragen (Schritt 3.2).
4. Optional: eigene Domain (z. B. `app.deinstudio.de`) unter **Domain settings** verbinden.

Bei späteren Änderungen den Ordner einfach erneut auf die Netlify-Seite des Projekts ziehen („Deploys“).

### 6. Dich als Trainer freischalten
1. Die App öffnen und dich selbst **registrieren** (E-Mail bestätigen, anmelden).
2. In Supabase im **SQL Editor** ausführen (deine E-Mail einsetzen):
   ```sql
   select public.make_coach('deine@email.de');
   ```
3. App neu laden: oben steht „· Trainer“, du siehst die Reiter **Kunden** und **Split-Regeln**.

### 7. Kunden einladen
Schick deinen Kunden einfach den Link. Sie registrieren sich selbst, bestätigen die E-Mail,
legen ihr Profil an und erscheinen danach bei dir unter **Kunden**.

## Gut zu wissen
- **Sicherheit:** Wer welche Daten sehen darf, regelt die Datenbank selbst (Row Level Security in `schema.sql`),
  nicht die App. Ein Kunde kann auch mit technischen Tricks keine fremden Daten lesen oder ändern.
- **Kosten:** Supabase und Netlify sind im kostenlosen Tarif nutzbar. Kostenlose Supabase-Projekte werden nach
  1 Woche ohne Nutzung pausiert und lassen sich im Dashboard wieder starten; für den Dauerbetrieb lohnt sich der Pro-Tarif.
- **Schriften:** Die App lädt keine Google Fonts und kein CDN, alles kommt von deinem Hosting (DSGVO-freundlich).
- **Rechtliches:** Für den öffentlichen Betrieb brauchst du Impressum und Datenschutzerklärung
  (Trainingsdaten sind personenbezogen, RIR/Notizen können als Gesundheitsdaten gelten). Bitte rechtlich prüfen lassen.
- **App ändern:** `src/app.html` bearbeiten, dann `python3 tools/build.py` ausführen und `public` neu hochladen.

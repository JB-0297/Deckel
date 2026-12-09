# Der Deckel – Getränke-Tracker

Statische Web-App (kein Build), gehostet über GitHub Pages: https://jb-0297.github.io/Deckel/
Daten in Supabase-Projekt `qlqgiinlacieanfesgdy` („Deckel“, Organisation JB-0297, Free-Plan, Frankfurt).
Sprache in Code, UI und Commits: **Deutsch**. Fast nur auf dem Smartphone benutzt (375–430 px), dazu ein Fernseher.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Aufbau und CSS aller Ansichten: Handy (`#eingabe`), Fernseher (`#tv`, Hash `#tafel`), Admin (`#admin`), Alle Einträge (`#alle`, Hash `#verlauf`), Siegerehrung (`#sieg`, Hash `#siegerehrung`) |
| `app.js` | gesamte Logik: Getränke (`DRINKS`), Ehrengast-Rollen (`ROLLEN`), Offline-Warteschlange (`queue`, `sync`, `laden`), Wertung je Abend (`tagKey`, `auswerten`, `abende`), Rennen (`renderTV`), Siegerehrung (`siegDaten`, `siegBild`), Namensschutz (`nameAntippen`), Admin, eigener QR-Encoder (`QR`), Foto-Zuschnitt (`fotoBild`), Demo-Modus (`DEMO_API`) |
| `config.js` | Supabase-URL und **anon**-Key (öffentlich gedacht). Nie den service_role-Key eintragen |
| `sw.js` | Service Worker: Netz zuerst, sonst Cache. Bei Änderungen an der Dateiliste `CACHE` hochzählen |
| `sql/schema.sql` | Datenbank, idempotent. Änderungen hier **und** per Migration auf Supabase einspielen |

## Datenbank

- Tabellen `eintraege`, `teilnehmer` (angemeldete Namen, optional Selfie als JPEG-Data-URL, 320 × 320), `anlaesse` (titel,
  ehrengast, rolle, tagwechsel, angelegt), `aliase` (umbenannte Namen), `einstellungen` (Hash des Admin-Codes), `admin_fehlversuche`,
  `loeschungen` (wann ein Anlass gelöscht wurde).
- RLS an, keine Policies, keine Rechte für anon: Zugriff nur über RPC-Funktionen (`stand`, `bilder`, `sync`,
  `bild_setzen`, `admin_*`). Die Supabase-Warnungen „SECURITY DEFINER executable by anon“ sind gewollt.
- `sync` nimmt Stapel von `{t:"neu"|"weg"|"name", cid, …}`. `cid` ist eindeutig, Wiederholungen sind harmlos.
  `name` meldet einen Namen an, sobald jemand ihn auf seinem Handy wählt (`ueber: true` übernimmt ihn von einem anderen Handy).
  `name_pruefen` sagt dem Handy vorher, ob der Name schon woanders läuft (ohne Geräte-Kennungen zu verraten).
- Anlass = Kennung in `?e=…` (Standard `jga`). Neue Anlässe legt der Admin über `admin_anlass_anlegen` an.
- Löschen: `admin_anlass_loeschen` entfernt alles und trägt die Zeit in `loeschungen` ein. `stand` liefert sie als `g`.
  Handys schicken ihren letzten `g` mit (`p_gen`); ist der Anlass seitdem gelöscht, lehnt `sync` mit -1 ab und das
  Handy vergisst den Anlass (`lokalZuruecksetzen`). So melden alte Handys keine Namen wieder an.

## Testen

Nicht mit Testdaten im echten Anlass `jga` arbeiten. Zum Probieren `?e=test` nutzen und danach im Admin löschen,
oder die Seite ohne `config.js`-Werte (Demo-Modus) öffnen. In der Claude-Umgebung gibt es dafür lokale Postgres +
Ersatz-Server + Playwright-Skripte (`/home/claude/pruef`, nicht im Repo).

## Regeln

- Mobile zuerst, Tippflächen ≥ 44 px. Werte aus Daten immer escapen (`esc`) oder per `textContent` setzen.
- Keine externen Skripte, Schriften oder Tracker (Datenschutz).
- Commits auf Deutsch, kurz und beschreibend.

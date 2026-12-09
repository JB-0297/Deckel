# Der Deckel

Getränke-Tracker für JGA, Geburtstag und andere Feiern über mehrere Tage. Jeder öffnet den Link (oder scannt den
QR-Code), wählt seinen Namen, macht ein Selfie und tippt danach nur noch an, was er getrunken hat. Auf dem
Fernseher läuft dazu ein Rennen, in dem die Comic-Köpfe aneinander vorbeiziehen.

**Live:** https://jb-0297.github.io/Deckel/ · Fernseher: `…/#tafel` · Admin: `…/#admin`

Installiert wird nichts, es ist eine normale Webseite.

## Ansichten

| Adresse | Für wen | Was |
|---|---|---|
| `/` | alle am Handy | Name wählen, Comic-Foto, Bier/Mische/Shot antippen, Runde schmeißen, eigener Deckel, Tafel mit Reitern je Abend, Abendsieger, letzte 10 Einträge |
| `#verlauf` | alle | alle Einträge, filterbar nach Name und Abend |
| `#tafel` | Fernseher | Rennen mit Zoom auf die Spitze, Überholt-Banner, Runden-Banner, QR-Code zum Mitmachen, Ticker. Wechselt automatisch alle 30 s zwischen „Heute Abend“ und „Wochenende gesamt“ (unten rechts umstellbar), Vollbild, Bildschirm bleibt an |
| `#admin` | Gastgeber | Titel, Ehrengast (Bräutigam oder Geburtstagskind), Tageswechsel; Namen umbenennen/zusammenlegen, Fotos und Einträge löschen, Admin-Code ändern, Anlass komplett löschen |

Mehrere Feiern trennen: `?e=jga-tom` an den Link hängen (auch `?e=jga-tom#tafel`). Ohne Angabe heißt der Anlass `jga`.

## Getränke und Wertung

Gezählt wird in **Bier**: 1 = ein großes Bier (0,5 l, 5 %) = 19,7 g Alkohol. Gramm = ml × Vol.-% × 0,789.

| Kachel | Knopf | Annahme | Bier |
|---|---|---|---|
| Bier | Groß / Klein | 0,5 l / 0,33 l, 5 % | 1,0 / 0,7 |
| Mische | Mische | 6 cl Wodka 37,5 % + Limo (Mittelweg aus Bar mit 4 cl und selbst gemischt mit ~8 cl) | 0,9 |
| Shot | Schnaps / Likör | 2 cl, 37,5 % / 18 % | 0,3 / 0,1 |

Werte stehen in `DRINKS` in `app.js`. Beim Eintragen wird die Grammzahl mitgespeichert.

**Abende:** Ein Abend läuft vom Tageswechsel (Standard 6 Uhr, im Admin einstellbar) bis zum nächsten Morgen.
Das Bier um 2 Uhr nachts zählt also noch zum Vorabend. Es gibt die Wertung je Abend und fürs ganze Wochenende,
dazu die Abendsieger.

## Offline

Ohne Netz wird weiter eingetragen: Einträge warten auf dem Handy („wartet“) und gehen automatisch raus, sobald
wieder Netz da ist. Jeder Eintrag hat eine eigene Kennung, doppelt gesendete zählen nur einmal. Die Seite selbst
bleibt per Service Worker (`sw.js`) auch ohne Netz aufrufbar.

## Admin

Beim ersten Öffnen von `#admin` legt man den Admin-Code fest (mindestens 6 Zeichen). **Wer zuerst kommt, ist Admin.**
Nach 20 falschen Versuchen ist 10 Minuten Pause. Code vergessen? Im Supabase-SQL-Editor:
`delete from einstellungen where schluessel = 'admin_code';` und neu festlegen.

## Technik

- `index.html` (Aufbau, Aussehen), `app.js` (Logik, Comic-Filter, QR-Code), `config.js` (Supabase-URL und anon-Key),
  `sw.js` (Offline), `sql/schema.sql` (Datenbank, idempotent).
- Daten in Supabase (Projekt „Deckel“, Frankfurt). Tabellen sind gesperrt, alles läuft über Funktionen (RPC).
- Keine externen Bibliotheken, keine Schriften von Google, kein Tracking.
- Ohne Werte in `config.js` läuft die Seite als Demo mit Beispieldaten im Browser.

## Nach der Feier

Im Admin-Bereich „Anlass löschen“: Einträge, Fotos und Einstellungen sind dann endgültig weg.

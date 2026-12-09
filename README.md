# Der Deckel

Getränke-Tracker für JGA, Geburtstag und andere Feiern über mehrere Tage. Jeder öffnet den Link (oder scannt den
QR-Code), wählt seinen Namen, macht ein Selfie und tippt danach nur noch an, was er getrunken hat. Auf dem
Fernseher läuft dazu ein Rennen, in dem die Selfies der Leute aneinander vorbeiziehen.

**Live:** https://jb-0297.github.io/Deckel/ · Fernseher: `…/#tafel` · Admin: `…/#admin`

Installiert wird nichts, es ist eine normale Webseite.

## Ansichten

| Adresse | Für wen | Was |
|---|---|---|
| `/` | alle am Handy | Einmal Namen wählen (das Handy merkt ihn sich, „Nicht Tom?“ zum Wechseln), Selfie direkt mit der Kamera (oder Foto aus der Galerie), Bier/Mische/Shot antippen, Runde schmeißen (für andere eintragen), eigener Deckel, Tafel mit Reitern je Abend, Abendsieger, letzte 10 Einträge |
| `#verlauf` | alle | alle Einträge, filterbar nach Name und Abend |
| `#siegerehrung` | alle, Fernseher | Podium fürs Wochenende (wird nacheinander enthüllt), Abendsieger mit Platz 2 und 3, Titel, Rekorde und Kurioses (Nachteule, Turbo-Stunde, stärkste Stunde, größte Runde, Durchhalter …), alle Plätze. „Bild teilen“ erzeugt ein Bild für die WhatsApp-Gruppe |
| `#tafel` | Fernseher | Rennen mit Zoom auf die Spitze, Überholt-Banner, Runden-Banner, QR-Code zum Mitmachen, Ticker. Wechselt automatisch alle 30 s zwischen „Heute Abend“ und „Wochenende gesamt“; Knopf „Zum Wochenende →“ neben dem Titel. Am Laptop: Leertaste/Pfeiltasten wechseln, F = Vollbild, A = wieder automatisch. Unten rechts fest auf Heute/Wochenende stellbar. Bildschirm bleibt an |
| `#admin` | Gastgeber | Link und QR-Code zum Verteilen; alle Anlässe im Überblick, neuen Anlass anlegen (eigener Link); Titel, Ehrengast (Bräutigam oder Geburtstagskind), Tageswechsel; Namen umbenennen/zusammenlegen, Fotos und Einträge löschen, Admin-Code ändern, Anlass komplett löschen |

**Mehrere Feiern:** Im Admin unter „Neuen Anlass anlegen“ einen Titel eingeben, z. B. „JGA Klaus“. Daraus wird ein eigener Link
`…/Deckel/?e=jga-klaus` (Fernseher: `…/Deckel/?e=jga-klaus#tafel`). Alte Anlässe bleiben in der Übersicht erhalten.
Ohne `?e=` landet man im Anlass `jga`.

**Doppelte Namen:** Tippt jemand einen Namen an, der schon auf einem anderen Handy läuft, fragt die App nach
(„Bist du das wirklich?“). Mit „Ja“ wechselt der Name auf das neue Handy, etwa bei Handywechsel.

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

- `index.html` (Aufbau, Aussehen), `app.js` (Logik, Foto-Zuschnitt, QR-Code), `config.js` (Supabase-URL und anon-Key),
  `sw.js` (Offline), `sql/schema.sql` (Datenbank, idempotent).
- Daten in Supabase (Projekt „Deckel“, Frankfurt). Tabellen sind gesperrt, alles läuft über Funktionen (RPC).
- Keine externen Bibliotheken, keine Schriften von Google, kein Tracking.
- Ohne Werte in `config.js` läuft die Seite als Demo mit Beispieldaten im Browser.

## Nach der Feier

Im Admin-Bereich „Anlass löschen“: Einträge, Namen, Fotos und Einstellungen sind dann endgültig weg. Handys, die den
Anlass noch offen haben, vergessen ihn beim nächsten Abruf und können nichts mehr hineinschreiben.

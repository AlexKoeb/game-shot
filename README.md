# Game Shot – Darts

Dart-Zähler mit Training, Dartbot, Statistik und Zuschauer-Anzeige für den TV. Web-App (PWA) ohne Build-Schritt: HTML, CSS und JavaScript-Module. Läuft offline, speichert nur im Browser, kein Konto.

- Live: **https://alexkoeb.github.io/game-shot/** (GitHub Pages aus dem Zweig `gh-pages` – nach jeder Änderung `main` auch nach `gh-pages` pushen: `git push origin main main:gh-pages`)
- App: `index.html`
- TV-Seite: `tv/` (zeigt einen 4-stelligen Code; am Eingabe-Gerät unter 📺 Zuschauer-Anzeige → „Mit Code verbinden“ eingeben)

## Was die App kann

- **X01**: 301–1001, Double/Single/Master Out, Double In, Legs und Sätze, 1–8 Spieler, Eingabe pro Aufnahme oder pro Dart, Checkout-Vorschlag, Rückgängig
- **Schnellleiste**: 12 Felder, jedes einzeln änderbar, lernt Lieblings-Scores dazu
- **Ansagen**: Geräte-Stimme oder **eigene Stimme** (aufnehmen, exportieren, importieren), Ton-Taste im Spiel
- **Dartbot** von Ø 25 bis Ø 110
- **Verlauf & Statistik**: Schnitt-Verlauf, Doppelquote je Feld, Score-Bereiche
- **Training**: Around the Clock, Bob's 27, Shanghai, Checkout-Leiter, Doppel-Runde, Halve-It, Cricket, Catch 40, Killer (Partyspiel), Scoring; bei Punktgleichheit entscheidet der direkte Vergleich (dann Leg-Differenz, Legs, Schnitt); **Ausbull-Wertung** mit Ausbull-König (beim Zählen oder Ergebnis-Eintragen erfasst, eigener Reiter, beim Sieger und am TV); **TV-Ansicht wählbar** an der Turnierleitung: Übersicht, alle Boards groß (Rest, Legs, Finish-Weg je Board) oder abwechselnd alle 20 s
- **Turnier**: Jeder gegen jeden, Liga + K.-o., Gruppen + K.-o., K.-o.-System (mit Freilosen); mehrere Boards mit automatischer Verteilung, Spiele direkt zählen oder Ergebnis eintragen, Tabelle, Gruppen, Turnierbaum, Dartbots als Teilnehmer, TV-Ansicht; **mehrere Tablets**: die Turnierleitung zeigt einen Code, weitere Tablets zählen damit ins selbe Turnier (Ergebnisse und Live-Stände laufen bei der Leitung zusammen); **Turnier-Archiv**: frühere Turniere ansehen (Tabelle, Baum, alle Spiele), „Nochmal so anlegen“, löschen
- **Verein & Logo**: Name und eigenes Logo hochladen (Einstellungen oder beim Turnier) – erscheint im Turnier, auf den Board-Tablets und am TV. So kann jeder Verein die App mit seinem Auftritt nutzen
- **Aussehen**: Farbe der App (9 Farben oder eigene Vereinsfarbe) und Schrift (App-Schrift und Zahlen-Schrift, 5 eingebaute Schriften, gehen auch offline) – der TV übernimmt beides
- **Zeitschätzung**: beim Einrichten Dauer und Ende (mit Beginn-Uhrzeit), während des Turniers Restzeit nach dem echten Tempo; Restpunkte mit Fortschrittsbalken, grün im Finish-Bereich und Finish-Weg direkt in der Spielerkarte
- **Zuschauer-Anzeige**: per Code (wie bei Dartsliebe), als zweites Fenster (Kabel, AirPlay, Miracast) oder per Cast – Zahlengröße einstellbar (Normal bis Maximal, füllt den ganzen Platz; gut fürs Tablet an der Wand); auch beim Zählen am Tablet über 🔢 oben rechts, dazu „Nur Zahlen“ (Ziffernblock ausblenden)

## Verbindung per Code

Der TV öffnet `…/tv/` und bekommt einen Code. Das Eingabe-Gerät verbindet sich damit über WebRTC: Die Spielstände gehen direkt von Gerät zu Gerät. Zum Finden des anderen Geräts hilft der kostenlose öffentliche PeerJS-Dienst (`js/link.js`, Bibliothek `peerjs@1.5.5` von jsDelivr). Es wird kein Konto und keine Datenbank gebraucht.

## Aufbau

| Datei | Inhalt |
|---|---|
| `js/main.js` | Oberfläche und Ablauf |
| `js/x01.js`, `js/checkout.js` | X01-Spiellogik, Checkout-Wege |
| `js/training.js` | Trainingsspiele |
| `js/tourney.js` | Turnier-Logik (Modi, Spielplan, Tabelle, K.-o.-Baum, Boards) |
| `js/bot.js` | Dartbot (Wurf-Streuung auf echter Scheibe) |
| `js/stats.js` | Statistik aus dem Verlauf |
| `js/voice.js` | Ansagen, eigene Stimme |
| `js/tv.js`, `js/link.js` | TV-Anzeige, Verbindung per Code |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installierbar, offline (bei Änderungen `VERSION` in `sw.js` erhöhen) |

## Lokal starten

```
python3 -m http.server 8000
```

Dann http://localhost:8000 öffnen.

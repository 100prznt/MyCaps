# Kronkorken-Sammlung

Webapp zur Dublettenprüfung für eine Kronkorken-Sammlung.
Ziel: 493 **verschiedene** Kronkorken, die in einen Epoxidharz-Tisch eingegossen werden.

Kernfrage der App: „Foto machen, habe ich den schon?“

## Zusammenarbeit

- Immer auf Deutsch antworten.
- Elias kennt C#/.NET, PHP, JS und HTML gut, Grundlagen nicht erklären.
- Niemals nach Passwörtern oder Zugangsdaten im Chat fragen.

## Architektur

**Browser (JavaScript):** Kamera, Zuschnitt, Bilderkennung und Ähnlichkeitsvergleich.
**Server (PHP):** speichert Fotos, Vektoren und Notizen, dazu ein einfacher Login. Handy und PC sehen dieselbe Sammlung.

Auf dem Server läuft keine KI, normaler Webspace genügt.

## Ablauf der Erkennung

1. **Aufnahme:** Handykamera im Browser mit Kreis-Overlay, danach rund ausschneiden. Keine automatische Kreiserkennung nötig.
2. **Fingerabdruck:** Vortrainiertes Modell (Kandidaten: DINOv2 oder CLIP) über Transformers.js erzeugt einen Vektor. Kein eigenes Training. Das Modell wird beim ersten Aufruf geladen und im Browser gecacht.
3. **Vergleich:** Kosinus-Ähnlichkeit gegen alle gespeicherten Vektoren. Bei 500 Stück genügt ein linearer Durchlauf, keine Vektordatenbank.
4. **Entscheidung:** Die 3 bis 5 ähnlichsten Treffer anzeigen, der Nutzer wählt „Das ist er“ oder „Neu“. Nicht vollautomatisch entscheiden, weil sich manche Varianten nur minimal unterscheiden.

### Bekannte Stolperfallen

- **Drehung:** Das Foto beim Vergleich in etwa 15°-Schritten drehen und den besten Treffer nehmen.
- **Reflexionen:** Diffuses Licht und gleichbleibender Hintergrund, als Hinweis in der App anzeigen.
- **Modellwechsel:** Zu jedem Vektor Modellname und Version speichern. Vektoren verschiedener Modelle sind nicht vergleichbar. Originalfotos behalten, damit sie neu berechnet werden können.

## Funktionsumfang

Erste Version:

- Kamera-Aufnahme und Zuschnitt
- Dublettensuche
- Kronkorken speichern (Foto, Vektor, Notiz)
- Übersicht der Sammlung
- Zähler bis zum Ziel
- Login

Danach ergänzt: Backup, Zugänge für Freunde, Tischplaner für eine runde Platte (Geometrie in `public/js/tisch.js`).

## Deployment

- GitHub Action lädt den Code bei jedem Push auf den Server.
- Zugangsdaten liegen nur als verschlüsselte GitHub-Secrets im Repo, Elias trägt sie selbst ein.
- FTPS oder SFTP statt FTP, möglichst mit eigenem Zugang nur für dieses Verzeichnis.
- HTTPS ist Pflicht, sonst gibt der Browser die Kamera nicht frei.
- Das Deployment darf hochgeladene Fotos, Datenbank und Serverkonfiguration nicht überschreiben oder löschen.

## Sicherheit

- Keine Zugangsdaten ins Repo. Serverkonfiguration per `.gitignore` ausschließen und eine Beispieldatei ohne echte Werte mitliefern.
- Fotos und Konfiguration dürfen nicht per URL abrufbar sein.
- Uploads auf Dateityp und Größe prüfen, im Upload-Ordner kein PHP ausführen.

## Test

Kamera und Trefferquote lassen sich nur mit echten Kronkorken am Handy prüfen.
Zuerst mit 20 bis 30 Stück testen, darunter ein paar sehr ähnliche, bevor die ganze Sammlung erfasst wird.

## Entscheidungen

- Webspace mit PHP 7.4 / 8.0 (am 28.12.2026 lief dort 8.5.14): Code muss mit 7.4 laufen (kein `match`, keine Constructor Promotion).
- MySQL/MariaDB statt SQLite, Schema in `sql/schema.sql`.
- Deployment per FTPS auf eine Subdomain, deren Webroot auf `public/` zeigt. Ihre Adresse gehört nicht ins Repo, der Code leitet sie aus der Anfrage ab.
- Fotos liegen in `storage/fotos` außerhalb des Webroots und werden nur nach Login über `api.php` ausgeliefert.
- Admin steht in `config.php`, Freunde in der Tabelle `nutzer`. In `api.php` sind Aktionen für Freunde gesperrt, solange sie nicht in `$fuerFreunde` stehen.
- Kronkorken von Freunden haben `zu_pruefen = 1`, bis der Admin sie einbucht. Zum Ziel zählen nur eingebuchte, verglichen wird mit allen.
- Namensvorschläge von Freunden stehen in `vorschlag`/`vorschlag_von`, `notiz` ändert sich erst mit der Übernahme. Je Kronkorken gibt es höchstens einen.
- Google Lens bekommt das Foto per Formular-Upload aus dem Browser, nicht per Bild-URL, weil Fotos nicht öffentlich abrufbar sein dürfen. Der Endpunkt ist nicht offiziell dokumentiert.
- Das Ziel 493 steht als `ZIEL` in `public/api.php` und ergibt sich aus den Vorgaben im Tischplaner (77 cm, Ringe). Nicht in `config.php`, weil das Deployment die nicht ändert.
- Die Seite `public/stand/` ist öffentlich. Ihre Daten liefert nur `src/Oeffentlich.php`: Zahlen, Namen der fünf besten Freunde und ein Sammelbild mit 64 Pixeln je Kronkorken. Einzelfotos, Brauereien und offene Einträge gehören nicht dorthin.
- `public/js/groesse.js` prüft vor dem Vergleich, ob der Kronkorken mindestens 80 % der Kreisbreite füllt. Kombiniert Hintergrund- und Kreissuche, kalibriert an den ersten 207 echten Fotos. Die Warnung lässt sich übergehen, im Zweifel entfällt sie.
- Push-Nachrichten gehen nur an den Admin: `src/WebPush.php` verschlüsselt und signiert ohne fremde Bibliothek, `public/sw.js` zeigt sie an und cacht nichts. Der private Schlüssel liegt in der Tabelle `einstellungen`, nicht im Repo.
- Der Tab „Scannen“ heißt im Code weiterhin `pruefen`.
- Das Feld `notiz` heißt in der Oberfläche „Brauerei“.
- Beim Fotoaustausch ändern sich nur Foto (neuer Dateiname), Vektor und Modell, nie Zeitstempel, Autor, Brauerei oder Status.
- Bei jeder Veröffentlichung Version in `package.json`, `public/index.html` und `CHANGELOG.md` erhöhen, ein Test prüft die Übereinstimmung.
- Schemaänderungen immer in `sql/schema.sql` und `src/Migration.php`, damit das Deployment ohne Handarbeit läuft.
- Modell in `public/js/modell.js`: DINOv2-small als `fp16`, Merkmale je Quadrant gemittelt (2×2-Raster).
  In einem Test mit künstlichen, paarweise fast gleichen Korken fand `q8` mit CLS-Token 4 von 8, `fp16` mit Raster 7 von 8.
  Praxistest mit den ersten 50 echten Korken: Bei Dubletten steht der richtige Treffer oben. Modell und Verarbeitung deshalb nicht ohne Anlass ändern.

# MyCaps

Webapp zur Dublettenprüfung für eine Kronkorken-Sammlung: Foto machen, ähnlichste Treffer ansehen, „Das ist er“ oder „Neu“.
Die Bilderkennung (DINOv2 über Transformers.js) läuft komplett im Browser, der Server speichert nur.

## Voraussetzungen

- PHP 7.4 oder neuer mit `pdo_mysql`
- MySQL oder MariaDB
- HTTPS, sonst gibt der Browser die Kamera nicht frei
- Apache mit `.htaccess` (`mod_headers` empfohlen, damit die Erkennung mehrere Threads nutzen kann)

## Einrichtung

1. **Subdomain** anlegen und ihr Webroot auf den Unterordner `public/` zeigen lassen. `src/`, `config/` und `storage/` liegen daneben und sind nicht per URL erreichbar.
2. **Datenbank** anlegen und `sql/schema.sql` importieren, z. B. mit phpMyAdmin.
3. **FTP-Zugang** nur für dieses Verzeichnis anlegen und in GitHub unter *Settings → Secrets and variables → Actions* eintragen:

   | Secret | Inhalt |
   |---|---|
   | `FTP_SERVER` | Hostname, passend zum TLS-Zertifikat |
   | `FTP_USERNAME` | Benutzer |
   | `FTP_PASSWORD` | Passwort |
   | `FTP_SERVER_DIR` | Optional: Zielordner mit `/` am Ende, wenn der Zugang nicht direkt dort landet |

4. **Deployen**: Push auf `main` oder die Action von Hand starten.
5. **Konfiguration**: `config/config.example.php` als `config/config.php` ausfüllen und selbst auf den Server laden. Den Passwort-Hash erzeugt `php bin/passwort-hash.php`.

Das Deployment rührt `config/config.php`, `storage/fotos/` und `storage/sessions/` nicht an.

## Freunde

Unter *Ich → Freunde* legt der Admin (aus `config/config.php`) Zugänge an, das Passwort erzeugt die App.
Freunde sehen die ganze Sammlung. Was sie neu erfassen, ist „zu prüfen“ und zählt erst nach dem Einbuchen durch den Admin zum Ziel.
Eigene Einträge können sie bis dahin ändern oder löschen.
Bei allen anderen können sie eine andere Brauerei vorschlagen. Der bisherige Name gilt, bis der Admin den Vorschlag in der Sammlung übernimmt.
Unter *Ich* sehen sie ihre Statistik und können ihr Passwort ändern. Die Statistik aller zeigt *Ich* beim Admin.

Datenbanken älterer Versionen erweitert die App beim ersten Aufruf selbst.

## Tischplaner

Unter *Tisch* zeigt die App, wie die eingebuchten Kronkorken auf einer runden Platte aussehen und wie viele darauf passen.
Die Maße merkt sich das jeweilige Gerät. Die Vorschaubilder in `storage/vorschau/` erzeugt die App bei Bedarf selbst, sie dürfen jederzeit gelöscht werden.

## Öffentliche Seite

`/stand/` zeigt ohne Anmeldung den Fortschritt, die fünf fleißigsten Freunde und den Tisch mit den Vorgaben des Tischplaners.
Es zählen nur eingebuchte Kronkorken. Einzelne Fotos und Brauereien bleiben geschützt, der Tisch entsteht aus einem kleinen Sammelbild.
Wer keinen Zugang mehr hat, wird dort nicht genannt.

## Benachrichtigungen

Unter *Ich → Benachrichtigungen* schaltet der Admin je Gerät Push-Nachrichten ein. Gemeldet werden neue Scans und neue Namensvorschläge von Freunden. Nach jeder Meldung ist für diesen Freund 30 Minuten Ruhe, getrennt für Scans und Vorschläge.
Auf dem iPhone muss die App dazu auf dem Home-Bildschirm liegen und von dort geöffnet werden.
Der Server braucht die PHP-Module `openssl` und `curl`. Den Schlüssel erzeugt die App selbst und speichert ihn in der Tabelle `einstellungen`. Geht er verloren, müssen die Benachrichtigungen neu eingeschaltet werden.

## Backup und Wiederherstellung

*Ich → Backup herunterladen* liefert ein ZIP mit allen Fotos und `caps.sql`. Zum Wiederherstellen:

1. `caps.sql` importieren, z. B. mit phpMyAdmin. Die Tabelle `caps` muss dabei leer sein oder fehlen.
2. Den Inhalt von `fotos/` nach `storage/fotos/` auf den Server laden.

Nicht enthalten sind `config/config.php` und die Tabellen `login_versuche`, `nutzer`, `push_abos` und `einstellungen`. Freunde brauchen nach einem Umzug also neue Zugänge. Auf einem neuen Server zusätzlich `sql/schema.sql` importieren.

## Entwicklung

```sh
npm ci --ignore-scripts
npm run vendor                      # Transformers.js nach public/vendor kopieren
php -S localhost:8080 -t public     # auf localhost funktioniert die Kamera auch ohne HTTPS
npm test
```

## Modell wechseln

Modell, Revision und Quantisierung stehen in `public/js/modell.js` und werden zu jedem Vektor gespeichert.
Nach einer Änderung bietet die Sammlung „Neu berechnen“ an und erzeugt die Vektoren aus den gespeicherten Fotos neu.
Wer die Verarbeitung in `erkennung.js` oder `erkennung-worker.js` ändert, muss in `modell.js` auch `VORVERARBEITUNG` hochzählen.

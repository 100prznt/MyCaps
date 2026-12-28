<?php
declare(strict_types=1);

use MyCaps\ApiException;
use MyCaps\Auth;
use MyCaps\CapStore;
use MyCaps\Freunde;
use MyCaps\Migration;
use MyCaps\Oeffentlich;
use MyCaps\WebPush;

ini_set('display_errors', '0');

$basis = dirname(__DIR__);
require $basis . '/src/ApiException.php';
require $basis . '/src/Auth.php';
require $basis . '/src/CapStore.php';
require $basis . '/src/Freunde.php';
require $basis . '/src/Migration.php';
require $basis . '/src/Nutzer.php';
require $basis . '/src/Oeffentlich.php';
require $basis . '/src/WebPush.php';
require $basis . '/src/ZipStrom.php';

/** So viele Kronkorken passen auf den Tisch (Vorgaben im Tischplaner). Ein „ziel“ in älteren config.php wird ignoriert. */
const ZIEL = 493;

/** Benachrichtigt nach der Antwort: Der Freund wartet nicht auf den Push-Dienst, und dessen Fehler betreffen ihn nicht. */
function melden(callable $senden): void
{
    session_write_close();
    if (function_exists('fastcgi_finish_request')) {
        fastcgi_finish_request();
    }
    try {
        $senden();
    } catch (Throwable $e) {
        error_log('MyCaps: Push: ' . $e->getMessage());
    }
}

function antwort(array $daten, int $status = 200, array $header = []): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    foreach ($header as $zeile) {
        header($zeile);
    }
    echo json_encode($daten, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
}

function feld(string $name): string
{
    $wert = $_POST[$name] ?? '';
    return is_string($wert) ? $wert : '';
}

try {
    header('X-Content-Type-Options: nosniff');

    if (!is_file($basis . '/config/config.php')) {
        throw new ApiException(503, 'config/config.php fehlt. Siehe README, Abschnitt Einrichtung.');
    }
    $config = require $basis . '/config/config.php';

    $db = new PDO($config['db']['dsn'], $config['db']['user'], $config['db']['password'], [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);

    Migration::ausfuehren($db);

    $methode = $_SERVER['REQUEST_METHOD'];
    $aktion = $methode . ' ' . (is_string($_GET['aktion'] ?? null) ? $_GET['aktion'] : '');
    $caps = new CapStore($db, $basis . '/storage/fotos', $basis . '/storage/vorschau');

    // Öffentliche Seite „stand/“: vor dem Sitzungsstart, damit Besucher weder Cookie noch Sitzungsdatei bekommen.
    if ($aktion === 'GET stand' || $aktion === 'GET stand-bild') {
        $oeffentlich = new Oeffentlich($db, $caps, $basis . '/storage/vorschau');
        if ($aktion === 'GET stand') {
            antwort($oeffentlich->stand(ZIEL), 200, ['Cache-Control: public, max-age=60']);
            exit;
        }
        [$pfad, $version] = $oeffentlich->bild();
        header('Content-Type: image/jpeg');
        header('Content-Length: ' . filesize($pfad));
        header('Cache-Control: ' . (($_GET['v'] ?? '') === $version ? 'public, max-age=31536000, immutable' : 'no-cache'));
        readfile($pfad);
        exit;
    }

    session_cache_limiter(''); // Cache-Header setzt diese Datei selbst
    Auth::startSession($basis . '/storage/sessions');
    $auth = new Auth($db, $config['login']);
    $freunde = new Freunde($db, $config['login']['user']);
    $push = new WebPush($db, 'https://' . ($_SERVER['HTTP_HOST'] ?? 'localhost'));
    $id = (int) ($_GET['id'] ?? 0);

    // Eigener Header erzwingt bei fremden Seiten einen CORS-Preflight, der hier nie erlaubt wird.
    if ($methode === 'POST' && ($_SERVER['HTTP_X_MYCAPS'] ?? '') !== '1') {
        throw new ApiException(403, 'Anfrage abgelehnt.');
    }

    $oeffentlich = ['GET status', 'POST anmelden'];
    $nutzer = $auth->nutzer();
    if ($nutzer === null && !in_array($aktion, $oeffentlich, true)) {
        throw new ApiException(401, 'Bitte anmelden.');
    }

    // Alles, was hier nicht steht, ist nur für den Admin. Neue Aktionen sind damit zunächst gesperrt.
    $fuerFreunde = ['POST abmelden', 'POST passwort', 'GET caps', 'GET foto', 'POST anlegen', 'POST foto', 'POST notiz', 'POST vorschlag', 'POST loeschen'];
    if ($nutzer !== null && !$nutzer->admin && !in_array($aktion, array_merge($oeffentlich, $fuerFreunde), true)) {
        throw new ApiException(403, 'Dafür fehlt dir die Berechtigung.');
    }

    switch ($aktion) {
        case 'GET status':
            antwort([
                'angemeldet' => $nutzer !== null,
                'name'       => $nutzer !== null ? $nutzer->name : null,
                'admin'      => $nutzer !== null && $nutzer->admin,
                'ziel'       => ZIEL,
            ]);
            break;

        case 'POST anmelden':
            $auth->anmelden(feld('user'), feld('passwort'), (string) ($_SERVER['REMOTE_ADDR'] ?? ''));
            antwort(['ok' => true]);
            break;

        case 'POST abmelden':
            $auth->abmelden();
            antwort(['ok' => true]);
            break;

        case 'POST passwort':
            $auth->passwortAendern($nutzer, feld('passwort'));
            antwort(['ok' => true]);
            break;

        case 'GET caps':
            // Die Vektoren machen einige MB aus, deshalb nur bei Änderungen neu übertragen.
            $stand = $caps->stand();
            // Teilvergleich, weil Apache beim Komprimieren ein "-gzip" an den ETag hängt.
            if (strpos((string) ($_SERVER['HTTP_IF_NONE_MATCH'] ?? ''), $stand) !== false) {
                http_response_code(304);
                header('ETag: "' . $stand . '"');
                header('Cache-Control: private, no-cache');
                break;
            }
            antwort(['caps' => $caps->alle()], 200, ['ETag: "' . $stand . '"', 'Cache-Control: private, no-cache']);
            break;

        case 'POST anlegen':
            $neu = $caps->anlegen($nutzer, $_FILES['foto'] ?? null, feld('vektor'), feld('modell'), feld('notiz'));
            antwort(['cap' => $neu], 201);
            if (!$nutzer->admin) {
                melden(function () use ($push, $nutzer, $neu) {
                    $push->neuerScan($nutzer->name, $neu['notiz']);
                });
            }
            break;

        case 'POST foto':
            $cap = $caps->fotoAustauschen($nutzer, $id, $_FILES['foto'] ?? null, feld('vektor'), feld('modell'));
            antwort(['cap' => $cap]);
            break;

        case 'POST notiz':
            $caps->notizAendern($nutzer, $id, feld('notiz'));
            antwort(['ok' => true]);
            break;

        case 'POST vorschlag':
            $neu = $caps->vorschlagen($nutzer, $id, feld('name'));
            antwort(['ok' => true]);
            if ($neu !== null) {
                melden(function () use ($push, $nutzer, $neu) {
                    $push->neuerVorschlag($nutzer->name, $neu['bisher'], $neu['vorschlag']);
                });
            }
            break;

        case 'POST vorschlag-annehmen':
        case 'POST vorschlag-ablehnen':
            $caps->vorschlagEntscheiden($id, feld('name'), $aktion === 'POST vorschlag-annehmen');
            antwort(['ok' => true]);
            break;

        case 'POST einbuchen':
            $caps->einbuchen($id);
            antwort(['ok' => true]);
            break;

        case 'GET freunde':
            antwort(['freunde' => $freunde->alle()]);
            break;

        case 'POST freund-anlegen':
            antwort(['passwort' => $freunde->anlegen(feld('name'))], 201);
            break;

        case 'POST freund-passwort':
            antwort(['passwort' => $freunde->neuesPasswort(feld('name'))]);
            break;

        case 'POST freund-loeschen':
            $freunde->loeschen(feld('name'));
            antwort(['ok' => true]);
            break;

        case 'POST vektor':
            $caps->vektorAendern($id, feld('vektor'), feld('modell'));
            antwort(['ok' => true]);
            break;

        case 'POST loeschen':
            $caps->loeschen($nutzer, $id);
            antwort(['ok' => true]);
            break;

        case 'GET foto':
            session_write_close();
            $pfad = isset($_GET['klein']) ? $caps->vorschauPfad($id) : $caps->fotoPfad($id);
            // Dauerhaft cachebar: Der Client hängt den zufälligen Dateinamen als Version an die URL.
            header('Content-Type: image/jpeg');
            header('Content-Length: ' . filesize($pfad));
            header('Cache-Control: private, max-age=31536000, immutable');
            readfile($pfad);
            break;

        case 'GET push':
            antwort(['schluessel' => $push->oeffentlicherSchluessel()]);
            break;

        case 'POST push-ein':
            $push->anmelden(feld('endpunkt'), feld('p256dh'), feld('auth'));
            antwort(['ok' => true]);
            break;

        case 'POST push-aus':
            $push->abmelden(feld('endpunkt'));
            antwort(['ok' => true]);
            break;

        case 'POST push-test':
            session_write_close();
            antwort($push->senden('Testnachricht', 'Benachrichtigungen funktionieren. Prost!'));
            break;

        case 'GET backup':
            session_write_close();
            set_time_limit(0);
            $zip = $caps->backup();
            // Puffer würden das ganze Archiv im Speicher sammeln.
            ini_set('zlib.output_compression', '0');
            while (ob_get_level() > 0) {
                ob_end_clean();
            }
            header('Content-Type: application/zip');
            header('Content-Disposition: attachment; filename="mycaps-backup-' . date('Y-m-d') . '.zip"');
            header('Content-Length: ' . $zip->groesse());
            header('Cache-Control: no-store');
            $zip->senden();
            break;

        default:
            throw new ApiException(404, 'Unbekannte Aktion.');
    }
} catch (ApiException $e) {
    antwort(['fehler' => $e->getMessage()], $e->getCode());
} catch (Throwable $e) {
    // Details nur ins Log, dort ohne Stacktrace, weil der Zugangsdaten enthalten kann.
    error_log('MyCaps: ' . get_class($e) . ': ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    if (headers_sent()) {
        exit; // Mitten im Backup: Der Download bleibt unvollständig und wird vom Browser als Fehler erkannt.
    }
    antwort(['fehler' => 'Serverfehler. Details stehen im PHP-Fehlerlog.'], 500);
}

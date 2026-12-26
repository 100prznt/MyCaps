<?php
declare(strict_types=1);

use MyCaps\ApiException;
use MyCaps\Auth;
use MyCaps\CapStore;

ini_set('display_errors', '0');

$basis = dirname(__DIR__);
require $basis . '/src/ApiException.php';
require $basis . '/src/Auth.php';
require $basis . '/src/CapStore.php';
require $basis . '/src/ZipStrom.php';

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

    session_cache_limiter(''); // Cache-Header setzt diese Datei selbst
    Auth::startSession($basis . '/storage/sessions');
    $auth = new Auth($db, $config['login']);
    $caps = new CapStore($db, $basis . '/storage/fotos');

    $methode = $_SERVER['REQUEST_METHOD'];
    $aktion = $methode . ' ' . (is_string($_GET['aktion'] ?? null) ? $_GET['aktion'] : '');
    $id = (int) ($_GET['id'] ?? 0);

    // Eigener Header erzwingt bei fremden Seiten einen CORS-Preflight, der hier nie erlaubt wird.
    if ($methode === 'POST' && ($_SERVER['HTTP_X_MYCAPS'] ?? '') !== '1') {
        throw new ApiException(403, 'Anfrage abgelehnt.');
    }

    $oeffentlich = ['GET status', 'POST anmelden'];
    if (!in_array($aktion, $oeffentlich, true) && !$auth->angemeldet()) {
        throw new ApiException(401, 'Bitte anmelden.');
    }

    switch ($aktion) {
        case 'GET status':
            antwort(['angemeldet' => $auth->angemeldet(), 'ziel' => (int) ($config['ziel'] ?? 500)]);
            break;

        case 'POST anmelden':
            $auth->anmelden(feld('user'), feld('passwort'), (string) ($_SERVER['REMOTE_ADDR'] ?? ''));
            antwort(['ok' => true]);
            break;

        case 'POST abmelden':
            $auth->abmelden();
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
            $neu = $caps->anlegen($_FILES['foto'] ?? null, feld('vektor'), feld('modell'), feld('notiz'));
            antwort(['cap' => $neu], 201);
            break;

        case 'POST notiz':
            $caps->notizAendern($id, feld('notiz'));
            antwort(['ok' => true]);
            break;

        case 'POST vektor':
            $caps->vektorAendern($id, feld('vektor'), feld('modell'));
            antwort(['ok' => true]);
            break;

        case 'POST loeschen':
            $caps->loeschen($id);
            antwort(['ok' => true]);
            break;

        case 'GET foto':
            $pfad = $caps->fotoPfad($id);
            session_write_close();
            // Dauerhaft cachebar: Der Client hängt den zufälligen Dateinamen als Version an die URL.
            header('Content-Type: image/jpeg');
            header('Content-Length: ' . filesize($pfad));
            header('Cache-Control: private, max-age=31536000, immutable');
            readfile($pfad);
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

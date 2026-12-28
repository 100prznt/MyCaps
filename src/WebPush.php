<?php
declare(strict_types=1);

namespace MyCaps;

use PDO;
use RuntimeException;

/**
 * Benachrichtigungen an die Geräte des Admins: VAPID-Anmeldung (RFC 8292) und
 * verschlüsselter Inhalt (RFC 8291, aes128gcm), damit die Push-Dienste nicht mitlesen.
 */
final class WebPush
{
    private const RUHE_MINUTEN = 30;
    private const HALTBARKEIT = 86400; // so lange versucht der Dienst die Zustellung, in Sekunden
    private const MAX_GERAETE = 10;
    /** Nur bekannte Push-Dienste, damit der Server nicht beliebige Adressen aufruft. */
    private const DIENSTE = '/^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)$/';
    /** ASN.1-Kopf eines öffentlichen P-256-Schlüssels, danach folgen die 65 Bytes des Punkts. */
    private const SPKI_KOPF = '3059301306072a8648ce3d020106082a8648ce3d030107034200';

    private PDO $db;
    private string $absender;

    public function __construct(PDO $db, string $absender)
    {
        $this->db = $db;
        $this->absender = $absender;
    }

    /** Öffentlicher Schlüssel, mit dem der Browser sein Abo anlegt. */
    public function oeffentlicherSchluessel(): string
    {
        return self::base64url(self::punkt($this->schluessel()));
    }

    public function anmelden(string $endpunkt, string $p256dh, string $auth): void
    {
        $url = parse_url($endpunkt);
        if (strlen($endpunkt) > 1000 || ($url['scheme'] ?? '') !== 'https' || isset($url['port']) || isset($url['user'])
            || preg_match(self::DIENSTE, $url['host'] ?? '') !== 1) {
            throw new ApiException(400, 'Dieser Push-Dienst wird nicht unterstützt.');
        }
        $punkt = self::vonBase64url($p256dh);
        if (strlen($punkt) !== 65 || $punkt[0] !== "\x04" || openssl_pkey_get_public(self::pem($punkt)) === false
            || strlen(self::vonBase64url($auth)) !== 16) {
            throw new ApiException(400, 'Die Schlüssel des Geräts sind ungültig.');
        }
        $this->db->prepare(
            'INSERT INTO push_abos (kennung, endpunkt, p256dh, auth) VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE p256dh = VALUES(p256dh), auth = VALUES(auth), erneuert_am = CURRENT_TIMESTAMP'
        )->execute([hash('sha256', $endpunkt), $endpunkt, $p256dh, $auth]);
        // Vergessene Geräte nicht ansammeln: Jeder App-Start erneuert das Abo, die ältesten fallen weg.
        $alte = $this->db->query(
            'SELECT kennung FROM push_abos ORDER BY erneuert_am DESC, kennung LIMIT 100 OFFSET ' . self::MAX_GERAETE
        )->fetchAll(PDO::FETCH_COLUMN);
        foreach ($alte as $kennung) {
            $this->entfernen($kennung);
        }
    }

    public function abmelden(string $endpunkt): void
    {
        $this->entfernen(hash('sha256', $endpunkt));
    }

    /** Meldet den ersten Scan eines Freundes, danach ist für dessen Scans eine Weile Ruhe. */
    public function neuerScan(string $freund, string $brauerei): void
    {
        if (!$this->faellig($freund, 'zuletzt_gemeldet')) {
            return;
        }
        $offen = (int) $this->db->query('SELECT COUNT(*) FROM caps WHERE zu_pruefen = 1')->fetchColumn();
        $this->senden(
            $freund . ' hat einen neuen Cap gescannt',
            ($brauerei === '' ? '' : self::kurz($brauerei) . ' · ') . $offen . ' zu prüfen'
        );
    }

    /** Wie neuerScan, mit eigener Ruhezeit, damit ein Scan den Vorschlag nicht verschluckt. */
    public function neuerVorschlag(string $freund, string $bisher, string $vorschlag): void
    {
        if ($this->faellig($freund, 'vorschlag_gemeldet')) {
            $this->senden(
                $freund . ' schlägt einen neuen Namen vor',
                ($bisher === '' ? 'Ohne Namen' : self::kurz($bisher)) . ' → ' . self::kurz($vorschlag)
            );
        }
    }

    /** Gibt es Geräte und ist die Ruhezeit vorbei? Startet sie dann neu. $spalte steht in der Tabelle nutzer. */
    private function faellig(string $freund, string $spalte): bool
    {
        if ((int) $this->db->query('SELECT COUNT(*) FROM push_abos')->fetchColumn() === 0) {
            return false;
        }
        // Prüfen und Merken in einem Schritt, damit zwei gleichzeitige Anfragen nur eine Nachricht auslösen.
        $stmt = $this->db->prepare(
            "UPDATE nutzer SET $spalte = NOW()
             WHERE name = ? AND ($spalte IS NULL OR $spalte <= NOW() - INTERVAL " . self::RUHE_MINUTEN . ' MINUTE)'
        );
        $stmt->execute([$freund]);
        return $stmt->rowCount() > 0;
    }

    /** Auf 100 Zeichen kürzen, ohne mbstring vorauszusetzen. */
    private static function kurz(string $text): string
    {
        return preg_match('/^.{0,100}/us', $text, $m) === 1 ? $m[0] : '';
    }

    /** Schickt an alle Geräte und liefert ['zugestellt' => n, 'fehler' => [Beschreibungen]]. */
    public function senden(string $titel, string $text): array
    {
        $abos = $this->db->query('SELECT kennung, endpunkt, p256dh, auth FROM push_abos')->fetchAll();
        $ergebnis = ['zugestellt' => 0, 'fehler' => []];
        if ($abos === []) {
            return $ergebnis;
        }
        $schluessel = $this->schluessel();
        $inhalt = (string) json_encode(['titel' => $titel, 'text' => $text], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        foreach ($abos as $abo) {
            $dienst = (string) parse_url($abo['endpunkt'], PHP_URL_HOST);
            [$status, $antwort] = $this->uebertragen(
                $abo['endpunkt'],
                self::verschluesseln($inhalt, self::vonBase64url($abo['p256dh']), self::vonBase64url($abo['auth'])),
                'vapid t=' . $this->jwt($schluessel, 'https://' . $dienst) . ', k=' . self::base64url(self::punkt($schluessel))
            );
            if ($status >= 200 && $status < 300) {
                $ergebnis['zugestellt']++;
                continue;
            }
            if ($status === 404 || $status === 410) {
                $this->entfernen($abo['kennung']); // Abo gibt es nicht mehr, etwa nach dem Löschen der App.
            }
            $ergebnis['fehler'][] = $dienst . ': ' . $status . ' ' . $antwort;
        }
        return $ergebnis;
    }

    private function entfernen(string $kennung): void
    {
        $this->db->prepare('DELETE FROM push_abos WHERE kennung = ?')->execute([$kennung]);
    }

    /** Eigener Schlüssel dieser Installation, beim ersten Bedarf erzeugt. Ein neuer macht alle Abos ungültig. */
    private function schluessel()
    {
        $lesen = "SELECT wert FROM einstellungen WHERE name = 'push_schluessel'";
        $pem = $this->db->query($lesen)->fetchColumn();
        if ($pem === false) {
            if (!openssl_pkey_export(self::neuerSchluessel(), $neu)) {
                throw new RuntimeException('Push-Schlüssel lässt sich nicht speichern: ' . openssl_error_string());
            }
            // Kommt eine andere Anfrage zuvor, gilt deren Schlüssel.
            $this->db->prepare("INSERT IGNORE INTO einstellungen (name, wert) VALUES ('push_schluessel', ?)")->execute([$neu]);
            $pem = $this->db->query($lesen)->fetchColumn();
        }
        $schluessel = openssl_pkey_get_private((string) $pem);
        if ($schluessel === false) {
            throw new RuntimeException('Push-Schlüssel ist unlesbar.');
        }
        return $schluessel;
    }

    private static function neuerSchluessel()
    {
        $schluessel = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
        if ($schluessel === false) {
            throw new RuntimeException('Schlüssel lässt sich nicht erzeugen: ' . openssl_error_string());
        }
        return $schluessel;
    }

    /** Öffentlicher Teil als unkomprimierter Punkt mit 65 Bytes. */
    private static function punkt($schluessel): string
    {
        $ec = openssl_pkey_get_details($schluessel)['ec'];
        return "\x04" . self::auf32($ec['x']) . self::auf32($ec['y']);
    }

    private static function pem(string $punkt): string
    {
        return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode(hex2bin(self::SPKI_KOPF) . $punkt), 64, "\n") . "-----END PUBLIC KEY-----\n";
    }

    private static function verschluesseln(string $inhalt, string $empfaenger, string $auth): string
    {
        $eigener = self::neuerSchluessel(); // je Nachricht neu
        $absender = self::punkt($eigener);
        $geheimnis = openssl_pkey_derive(self::pem($empfaenger), $eigener);
        if ($geheimnis === false) {
            throw new RuntimeException('Push-Schlüsselaustausch fehlgeschlagen: ' . openssl_error_string());
        }
        $salz = random_bytes(16);
        $basis = hash_hkdf('sha256', self::auf32($geheimnis), 32, "WebPush: info\0" . $empfaenger . $absender, $auth);
        $schluessel = hash_hkdf('sha256', $basis, 16, "Content-Encoding: aes128gcm\0", $salz);
        $nonce = hash_hkdf('sha256', $basis, 12, "Content-Encoding: nonce\0", $salz);
        // 0x02 kennzeichnet den letzten Datensatz.
        $daten = openssl_encrypt($inhalt . "\x02", 'aes-128-gcm', $schluessel, OPENSSL_RAW_DATA, $nonce, $tag);
        if ($daten === false) {
            throw new RuntimeException('Push-Verschlüsselung fehlgeschlagen: ' . openssl_error_string());
        }
        return $salz . pack('N', 4096) . chr(65) . $absender . $daten . $tag;
    }

    /** Signiertes Token für einen Push-Dienst, $dienst ist dessen Origin. */
    private function jwt($schluessel, string $dienst): string
    {
        $inhalt = self::base64url('{"typ":"JWT","alg":"ES256"}') . '.' . self::base64url((string) json_encode(
            ['aud' => $dienst, 'exp' => time() + 12 * 3600, 'sub' => $this->absender],
            JSON_UNESCAPED_SLASHES
        ));
        if (!openssl_sign($inhalt, $der, $schluessel, OPENSSL_ALGO_SHA256)) {
            throw new RuntimeException('Push-Signatur fehlgeschlagen: ' . openssl_error_string());
        }
        // OpenSSL liefert DER (SEQUENCE mit zwei INTEGER), JWT verlangt r und s mit je 32 Bytes. Bei P-256 sind alle Längen ein Byte.
        $laengeR = ord($der[3]);
        $r = substr($der, 4, $laengeR);
        $s = substr($der, 6 + $laengeR, ord($der[5 + $laengeR]));
        return $inhalt . '.' . self::base64url(self::auf32($r) . self::auf32($s));
    }

    /** Liefert [HTTP-Status oder 0, Kurztext]. */
    private function uebertragen(string $url, string $daten, string $anmeldung): array
    {
        $curl = curl_init($url);
        curl_setopt_array($curl, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $daten,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT        => 8,
            // Reicht allen Diensten und umgeht Probleme älterer curl-Versionen mit HTTP/2.
            CURLOPT_HTTP_VERSION   => CURL_HTTP_VERSION_1_1,
            CURLOPT_HTTPHEADER     => [
                'Authorization: ' . $anmeldung,
                'Content-Type: application/octet-stream',
                'Content-Encoding: aes128gcm',
                'TTL: ' . self::HALTBARKEIT,
                'Urgency: normal',
            ],
        ]);
        $antwort = curl_exec($curl);
        if ($antwort === false) {
            return [0, 'nicht erreichbar, ' . curl_error($curl)];
        }
        $text = trim((string) preg_replace('/[^\x20-\x7E]+|\s+/', ' ', strip_tags((string) $antwort)));
        return [(int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE), substr($text, 0, 120)];
    }

    /** Führende Nullen ergänzen oder entfernen. */
    private static function auf32(string $zahl): string
    {
        return str_pad(ltrim($zahl, "\0"), 32, "\0", STR_PAD_LEFT);
    }

    private static function base64url(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }

    private static function vonBase64url(string $text): string
    {
        return (string) base64_decode(strtr($text, '-_', '+/'), true);
    }
}

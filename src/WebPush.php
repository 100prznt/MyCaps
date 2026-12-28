<?php
declare(strict_types=1);

namespace MyCaps;

/** Web-Push mit VAPID-Anmeldung (RFC 8292). Bisher nur der Selbsttest, ob der Webspace alles Nötige kann. */
final class WebPush
{
    private const DIENSTE = [
        'Apple (iPhone, Safari)' => 'https://web.push.apple.com/mycaps-selbsttest',
        'Google (Chrome)'        => 'https://fcm.googleapis.com/fcm/send/mycaps-selbsttest',
        'Mozilla (Firefox)'      => 'https://updates.push.services.mozilla.com/wpush/v2/mycaps-selbsttest',
    ];

    /**
     * Prüft Schlüssel, Signatur und Erreichbarkeit der Push-Dienste mit einem Wegwerfschlüssel.
     * Die Empfänger sind erfunden: Eine Ablehnung (4xx) ist das erwartete Ergebnis und beweist, dass die Verbindung steht.
     * Liefert [['name' => ..., 'ok' => bool, 'info' => ...], ...].
     */
    public static function selbsttest(string $absender): array
    {
        $punkte = [['name' => 'PHP', 'ok' => PHP_VERSION_ID >= 70400, 'info' => PHP_VERSION]];
        foreach (['openssl', 'curl'] as $modul) {
            $punkte[] = ['name' => 'Modul ' . $modul, 'ok' => extension_loaded($modul), 'info' => extension_loaded($modul) ? 'vorhanden' : 'fehlt'];
        }
        if (!extension_loaded('openssl') || !extension_loaded('curl')) {
            return $punkte;
        }

        $schluessel = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
        $details = $schluessel === false ? false : openssl_pkey_get_details($schluessel);
        $ok = $details !== false && isset($details['ec']['x'], $details['ec']['y']);
        $punkte[] = ['name' => 'Schlüssel erzeugen', 'ok' => $ok, 'info' => $ok ? 'P-256' : (string) openssl_error_string()];
        if (!$ok) {
            return $punkte;
        }
        $probe = self::jwt($schluessel, 'https://example.com', $absender);
        $punkte[] = ['name' => 'Signieren', 'ok' => $probe !== null, 'info' => $probe !== null ? 'ES256' : (string) openssl_error_string()];
        if ($probe === null) {
            return $punkte;
        }

        $oeffentlich = self::base64url("\x04" . self::auf32($details['ec']['x']) . self::auf32($details['ec']['y']));
        foreach (self::DIENSTE as $name => $url) {
            $teile = parse_url($url);
            $jwt = self::jwt($schluessel, $teile['scheme'] . '://' . $teile['host'], $absender);
            [$status, $info] = self::senden($url, (string) $jwt, $oeffentlich);
            $punkte[] = ['name' => $name, 'ok' => $status >= 200 && $status < 500, 'info' => $info];
        }
        return $punkte;
    }

    /** Signiertes Token für einen Push-Dienst, null bei Fehler. $dienst ist dessen Origin. */
    private static function jwt($schluessel, string $dienst, string $absender): ?string
    {
        $inhalt = self::base64url('{"typ":"JWT","alg":"ES256"}') . '.' . self::base64url((string) json_encode(
            ['aud' => $dienst, 'exp' => time() + 12 * 3600, 'sub' => $absender],
            JSON_UNESCAPED_SLASHES
        ));
        if (!openssl_sign($inhalt, $der, $schluessel, OPENSSL_ALGO_SHA256)) {
            return null;
        }
        // OpenSSL liefert DER (SEQUENCE mit zwei INTEGER), JWT verlangt r und s mit je 32 Bytes. Bei P-256 sind alle Längen einstellig codiert.
        $laengeR = ord($der[3]);
        $r = substr($der, 4, $laengeR);
        $s = substr($der, 6 + $laengeR, ord($der[5 + $laengeR]));
        return $inhalt . '.' . self::base64url(self::auf32($r) . self::auf32($s));
    }

    /** Push ohne Inhalt. Liefert [HTTP-Status oder 0, Beschreibung]. */
    private static function senden(string $url, string $jwt, string $oeffentlich): array
    {
        $curl = curl_init($url);
        curl_setopt_array($curl, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => '',
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT        => 8,
            // Reicht allen Diensten und umgeht Probleme älterer curl-Versionen mit HTTP/2.
            CURLOPT_HTTP_VERSION   => CURL_HTTP_VERSION_1_1,
            CURLOPT_HTTPHEADER     => [
                'Authorization: vapid t=' . $jwt . ', k=' . $oeffentlich,
                'TTL: 60',
                'Content-Length: 0',
            ],
        ]);
        $antwort = curl_exec($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        if ($antwort === false) {
            return [0, 'nicht erreichbar: ' . curl_error($curl)];
        }
        $text = trim((string) preg_replace('/[^\x20-\x7E]+|\s+/', ' ', strip_tags((string) $antwort)));
        return [$status, trim('erreichbar, Antwort ' . $status . ' ' . substr($text, 0, 120))];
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
}

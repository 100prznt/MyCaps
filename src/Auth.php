<?php
declare(strict_types=1);

namespace MyCaps;

use PDO;

final class Auth
{
    private const MAX_VERSUCHE = 10;
    private const FENSTER_MINUTEN = 15;
    private const SITZUNG_SEKUNDEN = 30 * 86400;

    private PDO $db;
    private array $login;

    public function __construct(PDO $db, array $login)
    {
        $this->db = $db;
        $this->login = $login;
    }

    public static function startSession(string $speicherpfad): void
    {
        // Eigener Pfad, weil Shared-Hoster den gemeinsamen Session-Ordner oft nach Minuten aufräumen.
        if (!is_dir($speicherpfad) && !mkdir($speicherpfad, 0700, true) && !is_dir($speicherpfad)) {
            throw new \RuntimeException('Session-Ordner kann nicht angelegt werden.');
        }
        ini_set('session.gc_maxlifetime', (string) self::SITZUNG_SEKUNDEN);
        ini_set('session.gc_probability', '1');
        ini_set('session.gc_divisor', '100');
        ini_set('session.use_strict_mode', '1');
        session_save_path($speicherpfad);
        session_name('mycaps');
        session_set_cookie_params([
            'lifetime' => self::SITZUNG_SEKUNDEN,
            'path'     => '/',
            'secure'   => self::istHttps(),
            'httponly' => true,
            'samesite' => 'Strict',
        ]);
        session_start();
    }

    public function angemeldet(): bool
    {
        // Ein geändertes Passwort macht bestehende Sitzungen ungültig.
        return isset($_SESSION['login'])
            && hash_equals($this->kennung(), (string) $_SESSION['login']);
    }

    public function anmelden(string $user, string $passwort, string $ip): void
    {
        $ipHash = hash('sha256', $ip);
        $this->db->exec('DELETE FROM login_versuche WHERE zeitpunkt < NOW() - INTERVAL 1 DAY');

        $stmt = $this->db->prepare(
            'SELECT COUNT(*) FROM login_versuche WHERE ip_hash = ? AND zeitpunkt > NOW() - INTERVAL '
            . self::FENSTER_MINUTEN . ' MINUTE'
        );
        $stmt->execute([$ipHash]);
        if ((int) $stmt->fetchColumn() >= self::MAX_VERSUCHE) {
            throw new ApiException(429, 'Zu viele Fehlversuche. Bitte in einer Viertelstunde erneut probieren.');
        }

        // Beide Prüfungen immer ausführen, damit die Antwortzeit den Benutzernamen nicht verrät.
        $passwortOk = password_verify($passwort, $this->login['password_hash']);
        $userOk = hash_equals($this->login['user'], $user);
        if (!$passwortOk || !$userOk) {
            $this->db->prepare('INSERT INTO login_versuche (ip_hash) VALUES (?)')->execute([$ipHash]);
            throw new ApiException(401, 'Benutzername oder Passwort ist falsch.');
        }

        $this->db->prepare('DELETE FROM login_versuche WHERE ip_hash = ?')->execute([$ipHash]);
        session_regenerate_id(true);
        $_SESSION['login'] = $this->kennung();
    }

    public function abmelden(): void
    {
        $_SESSION = [];
        session_destroy();
    }

    private function kennung(): string
    {
        return hash('sha256', $this->login['user'] . '|' . $this->login['password_hash']);
    }

    private static function istHttps(): bool
    {
        return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    }
}

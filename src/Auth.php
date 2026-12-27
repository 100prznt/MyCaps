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

    /** Der angemeldete Nutzer oder null. */
    public function nutzer(): ?Nutzer
    {
        if (!isset($_SESSION['login'])) {
            return null;
        }
        // Ohne Namen gehört die Sitzung dem Admin.
        $freund = $_SESSION['freund'] ?? null;
        $konto = $freund === null ? $this->adminKonto() : $this->freundKonto((string) $freund);
        // Ein geändertes Passwort oder gelöschter Zugang macht bestehende Sitzungen ungültig.
        if ($konto === null || !hash_equals(self::kennung($konto), (string) $_SESSION['login'])) {
            return null;
        }
        return new Nutzer($konto['user'], $freund === null);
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

        $istAdmin = hash_equals($this->login['user'], $user);
        $konto = $istAdmin ? $this->adminKonto() : $this->freundKonto(trim($user));
        // Auch bei unbekanntem Namen einen Hash prüfen, damit die Antwortzeit ihn nicht verrät.
        $passwortOk = password_verify($passwort, $konto['password_hash'] ?? $this->login['password_hash']);
        if ($konto === null || !$passwortOk) {
            $this->db->prepare('INSERT INTO login_versuche (ip_hash) VALUES (?)')->execute([$ipHash]);
            throw new ApiException(401, 'Benutzername oder Passwort ist falsch.');
        }

        // Fehlversuche bleiben stehen, sonst könnte ein Freund die Sperre mit dem eigenen Login zurücksetzen.
        session_regenerate_id(true);
        $_SESSION = ['login' => self::kennung($konto)];
        if (!$istAdmin) {
            $_SESSION['freund'] = $konto['user'];
        }
    }

    /** Freunde ändern ihr Passwort selbst. Diese Sitzung bleibt gültig, alle anderen enden. */
    public function passwortAendern(Nutzer $nutzer, string $passwort): void
    {
        if ($nutzer->admin) {
            throw new ApiException(400, 'Das Passwort des Admins steht in config/config.php.');
        }
        // bcrypt wertet nur 72 Bytes aus, Längeres würde stillschweigend abgeschnitten.
        if (strlen($passwort) < 10 || strlen($passwort) > 72) {
            throw new ApiException(400, 'Das Passwort muss 10 bis 72 Zeichen lang sein. Umlaute und Emojis zählen mehrfach.');
        }
        $hash = password_hash($passwort, PASSWORD_BCRYPT);
        $this->db->prepare('UPDATE nutzer SET password_hash = ? WHERE name = ?')->execute([$hash, $nutzer->name]);
        session_regenerate_id(true);
        $_SESSION['login'] = self::kennung(['user' => $nutzer->name, 'password_hash' => $hash]);
    }

    public function abmelden(): void
    {
        $_SESSION = [];
        session_destroy();
    }

    private function adminKonto(): array
    {
        return ['user' => $this->login['user'], 'password_hash' => $this->login['password_hash']];
    }

    private function freundKonto(string $name): ?array
    {
        $stmt = $this->db->prepare('SELECT name AS user, password_hash FROM nutzer WHERE name = ?');
        $stmt->execute([$name]);
        return $stmt->fetch() ?: null;
    }

    private static function kennung(array $konto): string
    {
        return hash('sha256', $konto['user'] . '|' . $konto['password_hash']);
    }

    private static function istHttps(): bool
    {
        return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    }
}

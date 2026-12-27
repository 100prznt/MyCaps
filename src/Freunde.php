<?php
declare(strict_types=1);

namespace MyCaps;

use PDO;

/** Verwaltung der Freunde-Zugänge durch den Admin. */
final class Freunde
{
    // Ohne leicht verwechselbare Zeichen wie 0/o und 1/l.
    private const ZEICHEN = 'abcdefghijkmnpqrstuvwxyz23456789';

    private PDO $db;
    private string $adminName;

    public function __construct(PDO $db, string $adminName)
    {
        $this->db = $db;
        $this->adminName = $adminName;
    }

    public function alle(): array
    {
        return $this->db->query('SELECT name, erstellt_am FROM nutzer ORDER BY name')->fetchAll();
    }

    /** Legt den Zugang an und liefert das Passwort, das nur jetzt im Klartext vorliegt. */
    public function anlegen(string $name): string
    {
        $name = trim($name);
        if (preg_match('/^[^\p{C}]{1,50}$/u', $name) !== 1) {
            throw new ApiException(400, 'Bitte einen Namen mit höchstens 50 Zeichen angeben.');
        }
        if (strcasecmp($name, $this->adminName) === 0 || $this->vorhanden($name)) {
            throw new ApiException(409, 'Diesen Namen gibt es schon.');
        }
        $passwort = self::passwort();
        $this->db->prepare('INSERT INTO nutzer (name, password_hash) VALUES (?, ?)')
            ->execute([$name, password_hash($passwort, PASSWORD_BCRYPT)]);
        return $passwort;
    }

    /** Neues Passwort; bestehende Sitzungen dieses Freundes enden damit. */
    public function neuesPasswort(string $name): string
    {
        $this->erwarte($name);
        $passwort = self::passwort();
        $this->db->prepare('UPDATE nutzer SET password_hash = ? WHERE name = ?')
            ->execute([password_hash($passwort, PASSWORD_BCRYPT), $name]);
        return $passwort;
    }

    /** Entfernt nur den Zugang, die erfassten Kronkorken bleiben. */
    public function loeschen(string $name): void
    {
        $this->erwarte($name);
        $this->db->prepare('DELETE FROM nutzer WHERE name = ?')->execute([$name]);
    }

    private function vorhanden(string $name): bool
    {
        $stmt = $this->db->prepare('SELECT 1 FROM nutzer WHERE name = ?');
        $stmt->execute([$name]);
        return $stmt->fetchColumn() !== false;
    }

    private function erwarte(string $name): void
    {
        if (!$this->vorhanden($name)) {
            throw new ApiException(404, 'Diesen Zugang gibt es nicht.');
        }
    }

    private static function passwort(): string
    {
        $passwort = '';
        for ($i = 0; $i < 12; $i++) {
            $passwort .= ($i > 0 && $i % 4 === 0 ? '-' : '') . self::ZEICHEN[random_int(0, strlen(self::ZEICHEN) - 1)];
        }
        return $passwort;
    }
}

<?php
declare(strict_types=1);

namespace MyCaps;

use PDO;

/**
 * Bringt bestehende Datenbanken auf den Stand von sql/schema.sql.
 * Geprüft wird die Tabelle selbst, damit auch ein eingespieltes altes Backup nachgezogen wird.
 */
final class Migration
{
    public static function ausfuehren(PDO $db): void
    {
        if (self::aktuell($db)) {
            return;
        }
        // Nur eine Anfrage darf umbauen, parallele warten.
        $db->query("SELECT GET_LOCK('mycaps_migration', 20)")->fetchAll();
        try {
            if (self::aktuell($db)) {
                return;
            }
            if (!self::hatSpalte($db, 'caps', 'erfasst_von')) {
                $db->exec(
                    'CREATE TABLE IF NOT EXISTS nutzer (
                        name          VARCHAR(50)  NOT NULL PRIMARY KEY,
                        password_hash VARCHAR(255) NOT NULL,
                        erstellt_am   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
                );
                // Bestehende Einträge gelten als eingebucht und vom Admin erfasst.
                $db->exec(
                    "ALTER TABLE caps
                        ADD COLUMN zu_pruefen  TINYINT(1)  NOT NULL DEFAULT 0,
                        ADD COLUMN erfasst_von VARCHAR(50) NOT NULL DEFAULT ''"
                );
            }
            if (!self::hatSpalte($db, 'caps', 'vorschlag_von')) {
                $db->exec(
                    "ALTER TABLE caps
                        ADD COLUMN vorschlag     VARCHAR(500) NOT NULL DEFAULT '',
                        ADD COLUMN vorschlag_von VARCHAR(50)  NOT NULL DEFAULT ''"
                );
            }
            if (!self::hatSpalte($db, 'nutzer', 'zuletzt_gemeldet')) {
                $db->exec(
                    'CREATE TABLE IF NOT EXISTS push_abos (
                        kennung     CHAR(64)      NOT NULL PRIMARY KEY,
                        endpunkt    VARCHAR(1000) NOT NULL,
                        p256dh      VARCHAR(100)  NOT NULL,
                        auth        VARCHAR(50)   NOT NULL,
                        erneuert_am DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
                    ) ENGINE=InnoDB DEFAULT CHARSET=ascii'
                );
                $db->exec(
                    'CREATE TABLE IF NOT EXISTS einstellungen (
                        name VARCHAR(50) NOT NULL PRIMARY KEY,
                        wert TEXT        NOT NULL
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
                );
                $db->exec('ALTER TABLE nutzer ADD COLUMN zuletzt_gemeldet DATETIME NULL');
            }
            if (!self::hatSpalte($db, 'nutzer', 'vorschlag_gemeldet')) {
                $db->exec('ALTER TABLE nutzer ADD COLUMN vorschlag_gemeldet DATETIME NULL');
            }
        } finally {
            $db->query("SELECT RELEASE_LOCK('mycaps_migration')")->fetchAll();
        }
    }

    /** Prüft je Tabelle die zuletzt eingeführte Spalte, weil ein Backup nur caps zurücksetzt. */
    private static function aktuell(PDO $db): bool
    {
        return self::hatSpalte($db, 'caps', 'vorschlag_von') && self::hatSpalte($db, 'nutzer', 'vorschlag_gemeldet');
    }

    private static function hatSpalte(PDO $db, string $tabelle, string $name): bool
    {
        // nutzer fehlt in sehr alten Datenbanken noch ganz.
        return $db->query("SHOW TABLES LIKE '" . $tabelle . "'")->fetchAll() !== []
            && $db->query('SHOW COLUMNS FROM ' . $tabelle . " LIKE '" . $name . "'")->fetchAll() !== [];
    }
}

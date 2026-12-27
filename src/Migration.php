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
            if (!self::hatSpalte($db, 'erfasst_von')) {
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
            $db->exec(
                "ALTER TABLE caps
                    ADD COLUMN vorschlag     VARCHAR(500) NOT NULL DEFAULT '',
                    ADD COLUMN vorschlag_von VARCHAR(50)  NOT NULL DEFAULT ''"
            );
        } finally {
            $db->query("SELECT RELEASE_LOCK('mycaps_migration')")->fetchAll();
        }
    }

    /** Prüft die zuletzt eingeführte Spalte. */
    private static function aktuell(PDO $db): bool
    {
        return self::hatSpalte($db, 'vorschlag_von');
    }

    private static function hatSpalte(PDO $db, string $name): bool
    {
        return $db->query("SHOW COLUMNS FROM caps LIKE '" . $name . "'")->fetchAll() !== [];
    }
}

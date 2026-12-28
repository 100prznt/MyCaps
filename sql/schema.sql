-- Fuer Neuinstallationen; bestehende Datenbanken aktualisiert src/Migration.php.
-- Einmalig in die MySQL-/MariaDB-Datenbank importieren (z. B. per phpMyAdmin).

CREATE TABLE IF NOT EXISTS caps (
    id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    foto         CHAR(36)     NOT NULL COMMENT 'Dateiname in storage/fotos',
    notiz        VARCHAR(500) NOT NULL DEFAULT '',
    modell       VARCHAR(190) NOT NULL COMMENT 'Modellname, Version und Vorverarbeitung',
    vektor       BLOB         NOT NULL COMMENT 'Float32, Little Endian, auf Laenge 1 normiert',
    erstellt_am  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    zu_pruefen   TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = von einem Freund erfasst, noch nicht eingebucht',
    erfasst_von  VARCHAR(50)  NOT NULL DEFAULT '' COMMENT 'Name des Freundes, leer = Admin',
    vorschlag    VARCHAR(500) NOT NULL DEFAULT '' COMMENT 'Von einem Freund vorgeschlagener neuer Inhalt fuer notiz, leer = keiner',
    vorschlag_von VARCHAR(50) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Zugaenge der Freunde. Der Admin steht in config/config.php.
CREATE TABLE IF NOT EXISTS nutzer (
    name          VARCHAR(50)  NOT NULL PRIMARY KEY,
    password_hash VARCHAR(255) NOT NULL,
    erstellt_am   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    zuletzt_gemeldet DATETIME  NULL COMMENT 'Letzte Push-Nachricht ueber einen Scan dieses Freundes',
    vorschlag_gemeldet DATETIME NULL COMMENT 'Letzte Push-Nachricht ueber einen Namensvorschlag dieses Freundes'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Geraete des Admins, die Benachrichtigungen bekommen.
CREATE TABLE IF NOT EXISTS push_abos (
    kennung     CHAR(64)      NOT NULL PRIMARY KEY COMMENT 'SHA-256 von endpunkt',
    endpunkt    VARCHAR(1000) NOT NULL,
    p256dh      VARCHAR(100)  NOT NULL,
    auth        VARCHAR(50)   NOT NULL,
    erneuert_am DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=ascii;

-- Von der App selbst erzeugte Werte, z. B. der private Push-Schluessel.
CREATE TABLE IF NOT EXISTS einstellungen (
    name VARCHAR(50) NOT NULL PRIMARY KEY,
    wert TEXT        NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_versuche (
    id        INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ip_hash   CHAR(64)     NOT NULL,
    zeitpunkt DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_ip_zeit (ip_hash, zeitpunkt)
) ENGINE=InnoDB DEFAULT CHARSET=ascii;

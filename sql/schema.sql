-- Einmalig in die MySQL-/MariaDB-Datenbank importieren (z. B. per phpMyAdmin).

CREATE TABLE IF NOT EXISTS caps (
    id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    foto         CHAR(36)     NOT NULL COMMENT 'Dateiname in storage/fotos',
    notiz        VARCHAR(500) NOT NULL DEFAULT '',
    modell       VARCHAR(190) NOT NULL COMMENT 'Modellname, Version und Vorverarbeitung',
    vektor       BLOB         NOT NULL COMMENT 'Float32, Little Endian, auf Laenge 1 normiert',
    erstellt_am  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_versuche (
    id        INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ip_hash   CHAR(64)     NOT NULL,
    zeitpunkt DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_ip_zeit (ip_hash, zeitpunkt)
) ENGINE=InnoDB DEFAULT CHARSET=ascii;

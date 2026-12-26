<?php
declare(strict_types=1);

namespace MyCaps;

/**
 * Schreibt ein ZIP direkt in die Ausgabe: ohne Zwischendatei und ohne die Erweiterung zip.
 * Die Einträge bleiben unkomprimiert, bei JPEG brächte das nichts. Dadurch steht die
 * Gesamtgröße vorab fest, und der Browser erkennt einen abgebrochenen Download.
 * Kein ZIP64, also höchstens 4 GB und 65535 Einträge.
 */
final class ZipStrom
{
    private const KOPF = 30;
    private const VERZEICHNIS = 46;
    private const ENDE = 22;

    /** @var array<string, array{groesse: int, inhalt: ?string, pfad: ?string}> */
    private array $eintraege = [];

    public function text(string $name, string $inhalt): void
    {
        $this->eintraege[$name] = ['groesse' => strlen($inhalt), 'inhalt' => $inhalt, 'pfad' => null];
    }

    public function datei(string $name, string $pfad): void
    {
        $this->eintraege[$name] = ['groesse' => (int) filesize($pfad), 'inhalt' => null, 'pfad' => $pfad];
    }

    public function groesse(): int
    {
        $summe = self::ENDE;
        foreach ($this->eintraege as $name => $e) {
            $summe += self::KOPF + self::VERZEICHNIS + 2 * strlen($name) + $e['groesse'];
        }
        return $summe;
    }

    public function senden(): void
    {
        $jetzt = getdate();
        $zeit = $jetzt['hours'] << 11 | $jetzt['minutes'] << 5 | $jetzt['seconds'] >> 1;
        $datum = ($jetzt['year'] - 1980) << 9 | $jetzt['mon'] << 5 | $jetzt['mday'];

        $verzeichnis = '';
        $position = 0;
        foreach ($this->eintraege as $name => $e) {
            $crc = $e['pfad'] === null ? hash('crc32b', $e['inhalt']) : hash_file('crc32b', $e['pfad']);
            if ($crc === false) {
                throw new \RuntimeException('Datei nicht lesbar: ' . $name);
            }
            // Version, Flags (UTF-8), Methode "gespeichert", Zeit, Datum, CRC, Größen, Namenslänge, Zusatzfeld
            $felder = pack('v5V3v2', 20, 0x0800, 0, $zeit, $datum, hexdec($crc), $e['groesse'], $e['groesse'], strlen($name), 0);

            echo "PK\x03\x04", $felder, $name;
            if ($e['pfad'] === null) {
                echo $e['inhalt'];
            } elseif (readfile($e['pfad']) !== $e['groesse']) {
                throw new \RuntimeException('Datei während des Backups geändert: ' . $name);
            }
            flush();

            $verzeichnis .= "PK\x01\x02" . pack('v', 20) . $felder . pack('v3V2', 0, 0, 0, 0, $position) . $name;
            $position += self::KOPF + strlen($name) + $e['groesse'];
        }

        $anzahl = count($this->eintraege);
        echo $verzeichnis, "PK\x05\x06", pack('v4V2v', 0, 0, $anzahl, $anzahl, strlen($verzeichnis), $position, 0);
    }
}

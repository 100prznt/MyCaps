<?php
declare(strict_types=1);

namespace MyCaps;

use PDO;

/** Kronkorken in der Datenbank, Fotos als Dateien außerhalb des Webroots. */
final class CapStore
{
    private const SPALTEN = 'id, foto, notiz, modell, vektor, erstellt_am, zu_pruefen, erfasst_von, vorschlag, vorschlag_von';
    private const MAX_FOTO_BYTES = 5 * 1024 * 1024;
    private const MAX_KANTE = 4096;
    private const VORSCHAU_KANTE = 200;
    private const MAX_DIMENSIONEN = 2048;

    private PDO $db;
    private string $fotoOrdner;
    private string $vorschauOrdner;

    public function __construct(PDO $db, string $fotoOrdner, string $vorschauOrdner)
    {
        $this->db = $db;
        $this->fotoOrdner = $fotoOrdner;
        $this->vorschauOrdner = $vorschauOrdner;
    }

    /** Ändert sich mit jeder Änderung an der Sammlung. */
    public function stand(): string
    {
        $zeile = $this->db->query(
            "SELECT COUNT(*) AS n, COALESCE(SUM(CRC32(CONCAT_WS('|', id, foto, modell, zu_pruefen, erfasst_von, vorschlag, vorschlag_von, notiz))), 0) AS s FROM caps"
        )->fetch();
        return hash('sha256', $zeile['n'] . '|' . $zeile['s']);
    }

    public function alle(): array
    {
        $zeilen = $this->db->query(
            'SELECT ' . self::SPALTEN . ' FROM caps ORDER BY id DESC'
        )->fetchAll();

        return array_map([$this, 'ausgabe'], $zeilen);
    }

    private function ausgabe(array $z): array
    {
        return [
            'id'          => (int) $z['id'],
            'foto'        => substr($z['foto'], 0, 32),
            'notiz'       => $z['notiz'],
            'modell'      => $z['modell'],
            'vektor'      => base64_encode($z['vektor']),
            'erstellt_am' => $z['erstellt_am'],
            'zu_pruefen'  => (bool) $z['zu_pruefen'],
            'erfasst_von' => $z['erfasst_von'],
            'vorschlag'     => $z['vorschlag'],
            'vorschlag_von' => $z['vorschlag_von'],
        ];
    }

    /** Von Freunden erfasste Kronkorken sind erst einmal „zu prüfen“. */
    public function anlegen(Nutzer $nutzer, ?array $upload, string $vektor, string $modell, string $notiz): array
    {
        $vektorBytes = $this->pruefeVektor($vektor);
        $this->pruefeModell($modell);
        $notiz = $this->pruefeNotiz($notiz);
        $tmp = $this->pruefeFoto($upload);

        $name = $this->fotoAblegen($tmp);

        try {
            $this->db->prepare(
                'INSERT INTO caps (foto, notiz, modell, vektor, zu_pruefen, erfasst_von) VALUES (?, ?, ?, ?, ?, ?)'
            )->execute([$name, $notiz, $modell, $vektorBytes, $nutzer->admin ? 0 : 1, $nutzer->kuerzel()]);
        } catch (\Throwable $e) {
            $this->fotoEntfernen($name);
            throw $e;
        }

        return $this->einzeln((int) $this->db->lastInsertId());
    }

    /** Ersetzt nur Foto und Vektor. Zeitstempel, Autor, Brauerei und Status bleiben unverändert. */
    public function fotoAustauschen(Nutzer $nutzer, int $id, ?array $upload, string $vektor, string $modell): array
    {
        $alt = $this->aenderbareZeile($nutzer, $id)['foto'];
        $vektorBytes = $this->pruefeVektor($vektor);
        $this->pruefeModell($modell);
        // Neuer Dateiname, damit kein Browser das alte Bild aus dem Cache zeigt.
        $neu = $this->fotoAblegen($this->pruefeFoto($upload));

        try {
            // Mit altem Namen als Bedingung gewinnt bei gleichzeitigem Austausch genau einer.
            $stmt = $this->db->prepare('UPDATE caps SET foto = ?, vektor = ?, modell = ? WHERE id = ? AND foto = ?');
            $stmt->execute([$neu, $vektorBytes, $modell, $id, $alt]);
            if ($stmt->rowCount() !== 1) {
                throw new ApiException(409, 'Der Kronkorken wurde gerade von jemand anderem geändert.');
            }
        } catch (\Throwable $e) {
            $this->fotoEntfernen($neu);
            throw $e;
        }
        $this->fotoEntfernen($alt);
        return $this->einzeln($id);
    }

    private function einzeln(int $id): array
    {
        $stmt = $this->db->prepare('SELECT ' . self::SPALTEN . ' FROM caps WHERE id = ?');
        $stmt->execute([$id]);
        return $this->ausgabe($stmt->fetch());
    }

    private function fotoAblegen(string $tmp): string
    {
        if (!is_dir($this->fotoOrdner) && !mkdir($this->fotoOrdner, 0755, true) && !is_dir($this->fotoOrdner)) {
            throw new \RuntimeException('Foto-Ordner kann nicht angelegt werden.');
        }
        // Der Dateiname kommt nie vom Client.
        $name = bin2hex(random_bytes(16)) . '.jpg';
        if (!move_uploaded_file($tmp, $this->fotoOrdner . '/' . $name)) {
            throw new \RuntimeException('Foto kann nicht gespeichert werden.');
        }
        return $name;
    }

    private function fotoEntfernen(string $name): void
    {
        foreach ([$this->fotoOrdner, $this->vorschauOrdner] as $ordner) {
            if (is_file($ordner . '/' . $name)) {
                unlink($ordner . '/' . $name);
            }
        }
    }

    /** Der Kronkorken wurde übergeben und zählt ab jetzt regulär zur Sammlung. */
    public function einbuchen(int $id): void
    {
        $this->zeile($id);
        $this->db->prepare('UPDATE caps SET zu_pruefen = 0 WHERE id = ?')->execute([$id]);
    }

    public function notizAendern(Nutzer $nutzer, int $id, string $notiz): void
    {
        $this->aenderbareZeile($nutzer, $id);
        $this->db->prepare('UPDATE caps SET notiz = ? WHERE id = ?')
            ->execute([$this->pruefeNotiz($notiz), $id]);
        if ($nutzer->admin) {
            // Mit der eigenen Eingabe hat der Admin über den Namen entschieden.
            $this->vorschlagSetzen($id, '', '');
        }
    }

    /**
     * Freunde schlagen einen neuen Namen vor; ein leerer Name zieht den eigenen Vorschlag zurück.
     * Liefert ['bisher' => ..., 'vorschlag' => ...] oder null, wenn nichts Neues zu prüfen ist.
     */
    public function vorschlagen(Nutzer $nutzer, int $id, string $name): ?array
    {
        $zeile = $this->zeile($id);
        $name = $this->pruefeNotiz($name);
        if ($nutzer->admin) {
            throw new ApiException(400, 'Als Admin änderst du den Namen direkt.');
        }
        if ($zeile['vorschlag'] !== '' && $zeile['vorschlag_von'] !== $nutzer->name) {
            throw new ApiException(409, 'Es wartet schon ein Vorschlag von ' . $zeile['vorschlag_von'] . ' auf Prüfung.');
        }
        if ($name !== '' && $name === $zeile['notiz']) {
            throw new ApiException(400, 'Die Brauerei heißt schon so.');
        }
        $this->vorschlagSetzen($id, $name, $name === '' ? '' : $nutzer->name);
        return $name === '' || $name === $zeile['vorschlag'] ? null : ['bisher' => $zeile['notiz'], 'vorschlag' => $name];
    }

    /** $gesehen ist der angezeigte Vorschlag, damit nie ein inzwischen geänderter übernommen wird. */
    public function vorschlagEntscheiden(int $id, string $gesehen, bool $annehmen): void
    {
        $zeile = $this->zeile($id);
        if ($zeile['vorschlag'] === '' || $zeile['vorschlag'] !== $gesehen) {
            throw new ApiException(409, 'Der Vorschlag wurde inzwischen geändert. Bitte die Sammlung neu öffnen.');
        }
        if ($annehmen) {
            $this->db->prepare('UPDATE caps SET notiz = ? WHERE id = ?')->execute([$gesehen, $id]);
        }
        $this->vorschlagSetzen($id, '', '');
    }

    private function vorschlagSetzen(int $id, string $name, string $von): void
    {
        $this->db->prepare('UPDATE caps SET vorschlag = ?, vorschlag_von = ? WHERE id = ?')->execute([$name, $von, $id]);
    }

    public function vektorAendern(int $id, string $vektor, string $modell): void
    {
        $this->zeile($id);
        $this->pruefeModell($modell);
        $this->db->prepare('UPDATE caps SET vektor = ?, modell = ? WHERE id = ?')
            ->execute([$this->pruefeVektor($vektor), $modell, $id]);
    }

    public function loeschen(Nutzer $nutzer, int $id): void
    {
        $foto = $this->aenderbareZeile($nutzer, $id)['foto'];
        $this->db->prepare('DELETE FROM caps WHERE id = ?')->execute([$id]);
        $this->fotoEntfernen($foto);
    }

    /** Alle Fotos und ein SQL-Skript, das die Tabelle samt Vektoren wiederherstellt. */
    public function backup(): ZipStrom
    {
        $tabelle = $this->db->query('SHOW CREATE TABLE caps')->fetch()['Create Table'];
        $sql = "-- MyCaps-Backup vom " . date('d.m.Y H:i') . "\n"
            . "SET NAMES utf8mb4;\n\n"
            . preg_replace('/^CREATE TABLE/', 'CREATE TABLE IF NOT EXISTS', $tabelle) . ";\n\n";

        $zip = new ZipStrom();
        $fehlend = [];
        $zeilen = $this->db->query('SELECT ' . self::SPALTEN . ' FROM caps ORDER BY id');
        foreach ($zeilen as $z) {
            $sql .= 'INSERT INTO caps (' . self::SPALTEN . ') VALUES (' . implode(', ', [
                (int) $z['id'],
                $this->db->quote($z['foto']),
                $this->db->quote($z['notiz']),
                $this->db->quote($z['modell']),
                "X'" . bin2hex($z['vektor']) . "'",
                $this->db->quote($z['erstellt_am']),
                (int) $z['zu_pruefen'],
                $this->db->quote($z['erfasst_von']),
                $this->db->quote($z['vorschlag']),
                $this->db->quote($z['vorschlag_von']),
            ]) . ");\n";

            $pfad = $this->fotoOrdner . '/' . $z['foto'];
            if (is_file($pfad)) {
                $zip->datei('fotos/' . $z['foto'], $pfad);
            } else {
                $fehlend[] = 'Nr. ' . $z['id'] . ': ' . $z['foto'];
            }
        }
        $zip->text('caps.sql', $sql);
        if ($fehlend) {
            $zip->text('FEHLENDE-FOTOS.txt', "Diese Fotos lagen nicht auf dem Server:\n" . implode("\n", $fehlend) . "\n");
        }
        return $zip;
    }

    public function fotoPfad(int $id): string
    {
        $pfad = $this->fotoOrdner . '/' . $this->zeile($id)['foto'];
        if (!is_file($pfad)) {
            throw new ApiException(404, 'Foto nicht gefunden.');
        }
        return $pfad;
    }

    /** Freunde dürfen nur eigene Einträge ändern, und nur bis zum Einbuchen. */
    private function aenderbareZeile(Nutzer $nutzer, int $id): array
    {
        $zeile = $this->zeile($id);
        if (!$nutzer->admin && !($zeile['zu_pruefen'] && $zeile['erfasst_von'] === $nutzer->name)) {
            throw new ApiException(403, 'Du kannst nur eigene Kronkorken ändern, die noch nicht eingebucht sind.');
        }
        return $zeile;
    }

    private function zeile(int $id): array
    {
        $stmt = $this->db->prepare('SELECT id, foto, notiz, zu_pruefen, erfasst_von, vorschlag, vorschlag_von FROM caps WHERE id = ?');
        $stmt->execute([$id]);
        $zeile = $stmt->fetch();
        if ($zeile === false) {
            throw new ApiException(404, 'Kronkorken nicht gefunden.');
        }
        return $zeile;
    }

    /**
     * Verkleinertes Foto für Übersicht und Tischplaner, beim ersten Abruf erzeugt.
     * Klappt das nicht, etwa ohne GD, wird das Original geliefert.
     */
    public function vorschauPfad(int $id): string
    {
        $original = $this->fotoPfad($id);
        $ziel = $this->vorschauOrdner . '/' . basename($original);
        if (is_file($ziel)) {
            return $ziel;
        }
        if (!function_exists('imagecreatefromjpeg')
            || (!is_dir($this->vorschauOrdner) && !@mkdir($this->vorschauOrdner, 0755, true) && !is_dir($this->vorschauOrdner))) {
            return $original;
        }
        $bild = @imagecreatefromjpeg($original);
        if ($bild === false) {
            return $original;
        }
        $klein = imagecreatetruecolor(self::VORSCHAU_KANTE, self::VORSCHAU_KANTE);
        imagecopyresampled(
            $klein, $bild, 0, 0, 0, 0,
            self::VORSCHAU_KANTE, self::VORSCHAU_KANTE, imagesx($bild), imagesy($bild)
        );
        // Erst fertig schreiben, dann umbenennen: Parallele Abrufe sehen nie ein halbes Bild.
        $tmp = $ziel . '.' . bin2hex(random_bytes(4));
        if (@imagejpeg($klein, $tmp, 85) && @rename($tmp, $ziel)) {
            return $ziel;
        }
        if (is_file($tmp)) {
            unlink($tmp);
        }
        return $original;
    }

    private function pruefeFoto(?array $upload): string
    {
        $fehler = $upload['error'] ?? UPLOAD_ERR_NO_FILE;
        if ($fehler === UPLOAD_ERR_INI_SIZE || $fehler === UPLOAD_ERR_FORM_SIZE) {
            throw new ApiException(413, 'Das Foto ist zu groß.');
        }
        if ($fehler !== UPLOAD_ERR_OK || !is_string($upload['tmp_name'])) {
            throw new ApiException(400, 'Es wurde kein Foto übertragen.');
        }
        if (filesize($upload['tmp_name']) > self::MAX_FOTO_BYTES) {
            throw new ApiException(413, 'Das Foto ist zu groß.');
        }
        $info = @getimagesize($upload['tmp_name']);
        if ($info === false || $info[2] !== IMAGETYPE_JPEG) {
            throw new ApiException(415, 'Nur JPEG-Fotos sind erlaubt.');
        }
        if ($info[0] > self::MAX_KANTE || $info[1] > self::MAX_KANTE) {
            throw new ApiException(413, 'Die Abmessungen des Fotos sind zu groß.');
        }
        return $upload['tmp_name'];
    }

    private function pruefeVektor(string $base64): string
    {
        $bytes = base64_decode($base64, true);
        if ($bytes === false || $bytes === '' || strlen($bytes) % 4 !== 0
            || strlen($bytes) > self::MAX_DIMENSIONEN * 4) {
            throw new ApiException(400, 'Der Vektor ist ungültig.');
        }
        $summe = 0.0;
        foreach (unpack('g*', $bytes) as $wert) {
            $summe += $wert * $wert;
        }
        if (!is_finite($summe) || abs($summe - 1.0) > 0.01) {
            throw new ApiException(400, 'Der Vektor ist nicht normiert.');
        }
        return $bytes;
    }

    private function pruefeModell(string $modell): void
    {
        if ($modell === '' || strlen($modell) > 190) {
            throw new ApiException(400, 'Der Modellname ist ungültig.');
        }
    }

    private function pruefeNotiz(string $notiz): string
    {
        $notiz = trim($notiz);
        // Zeichen statt Bytes zählen, ohne mbstring vorauszusetzen; false bei ungültigem UTF-8.
        $laenge = preg_match_all('/./us', $notiz);
        if ($laenge === false || $laenge > 500) {
            throw new ApiException(400, 'Der Name der Brauerei ist ungültig oder länger als 500 Zeichen.');
        }
        return $notiz;
    }
}

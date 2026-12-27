<?php
declare(strict_types=1);

namespace MyCaps;

use PDO;

/**
 * Daten für die Seite „stand/“, abrufbar ohne Anmeldung. Berücksichtigt nur eingebuchte Kronkorken.
 * Nach außen gehen Zahlen, Namen von Freunden mit Zugang und ein Sammelbild, nie einzelne Fotos oder Brauereien.
 */
final class Oeffentlich
{
    private const TOP = 5;
    private const SPALTEN = 23;
    private const KACHEL = 64;

    private PDO $db;
    private CapStore $caps;
    private string $ordner;

    public function __construct(PDO $db, CapStore $caps, string $ordner)
    {
        $this->db = $db;
        $this->caps = $caps;
        $this->ordner = $ordner;
    }

    public function stand(int $ziel): array
    {
        $gesamt = $this->db->query('SELECT COUNT(*) AS n, MAX(erstellt_am) AS zuletzt FROM caps WHERE zu_pruefen = 0')->fetch();
        // Wer keinen Zugang mehr hat, wird auch nicht mehr öffentlich genannt.
        $freunde = $this->db->query(
            'SELECT n.name, COUNT(*) AS anzahl FROM caps c JOIN nutzer n ON n.name = c.erfasst_von
             WHERE c.zu_pruefen = 0 GROUP BY n.name ORDER BY anzahl DESC, n.name LIMIT ' . self::TOP
        )->fetchAll();

        return [
            'anzahl'  => (int) $gesamt['n'],
            'ziel'    => $ziel,
            'zuletzt' => $gesamt['zuletzt'],
            'freunde' => array_map(static function (array $z): array {
                return ['name' => $z['name'], 'anzahl' => (int) $z['anzahl']];
            }, $freunde),
            'bild'    => ['version' => $this->version($this->fotos()), 'spalten' => self::SPALTEN, 'kachel' => self::KACHEL],
        ];
    }

    /** Liefert [Pfad, Version] des Sammelbilds, zeilenweise nach Nummer gefüllt. Neu erzeugt wird es nur bei Änderungen. */
    public function bild(): array
    {
        if (!function_exists('imagecreatefromjpeg')) {
            throw new ApiException(503, 'Die Tischvorschau ist auf diesem Server nicht möglich.');
        }
        $fotos = $this->fotos();
        if ($fotos === []) {
            throw new ApiException(404, 'Noch keine Kronkorken vorhanden.');
        }
        $version = $this->version($fotos);
        $ziel = $this->ordner . '/stand-' . $version . '.jpg';
        if (is_file($ziel)) {
            return [$ziel, $version];
        }
        if (!is_dir($this->ordner) && !@mkdir($this->ordner, 0755, true) && !is_dir($this->ordner)) {
            throw new ApiException(503, 'Die Tischvorschau lässt sich gerade nicht erzeugen.');
        }
        // Nur ein Aufruf rechnet, gleichzeitige warten auf dessen Ergebnis.
        $sperre = fopen($this->ordner . '/stand.lock', 'c');
        if ($sperre === false || !flock($sperre, LOCK_EX)) {
            throw new ApiException(503, 'Die Tischvorschau lässt sich gerade nicht erzeugen.');
        }
        try {
            clearstatcache();
            if (!is_file($ziel)) {
                $this->erzeugen($fotos, $ziel);
            }
        } finally {
            fclose($sperre);
        }
        return [$ziel, $version];
    }

    private function erzeugen(array $fotos, string $ziel): void
    {
        set_time_limit(120);
        $k = self::KACHEL;
        $blatt = imagecreatetruecolor(self::SPALTEN * $k, (int) ceil(count($fotos) / self::SPALTEN) * $k);
        imagefill($blatt, 0, 0, (int) imagecolorallocate($blatt, 153, 153, 153));
        foreach (array_keys($fotos) as $i => $id) {
            try {
                $bild = @imagecreatefromjpeg($this->caps->vorschauPfad($id));
            } catch (ApiException $e) {
                continue; // Fehlendes Foto: Der Platz bleibt grau.
            }
            if ($bild !== false) {
                imagecopyresampled(
                    $blatt, $bild, ($i % self::SPALTEN) * $k, intdiv($i, self::SPALTEN) * $k, 0, 0,
                    $k, $k, imagesx($bild), imagesy($bild)
                );
            }
        }
        $tmp = $this->ordner . '/stand.tmp';
        if (!@imagejpeg($blatt, $tmp, 80) || !@rename($tmp, $ziel)) {
            throw new ApiException(503, 'Die Tischvorschau lässt sich gerade nicht erzeugen.');
        }
        foreach (glob($this->ordner . '/stand-*.jpg') ?: [] as $alt) {
            if ($alt !== $ziel) {
                @unlink($alt);
            }
        }
    }

    /** Nummer → Dateiname */
    private function fotos(): array
    {
        return $this->db->query('SELECT id, foto FROM caps WHERE zu_pruefen = 0 ORDER BY id')->fetchAll(PDO::FETCH_KEY_PAIR);
    }

    private function version(array $fotos): string
    {
        return substr(hash('sha256', self::SPALTEN . '|' . self::KACHEL . '|' . implode('|', $fotos)), 0, 32);
    }
}

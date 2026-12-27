<?php
declare(strict_types=1);

namespace MyCaps;

/** Der angemeldete Nutzer. Der Admin steht in config.php, Freunde stehen in der Tabelle nutzer. */
final class Nutzer
{
    public string $name;
    public bool $admin;

    public function __construct(string $name, bool $admin)
    {
        $this->name = $name;
        $this->admin = $admin;
    }

    /** Wert für caps.erfasst_von; leer steht für den Admin. */
    public function kuerzel(): string
    {
        return $this->admin ? '' : $this->name;
    }
}

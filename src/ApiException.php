<?php
declare(strict_types=1);

namespace MyCaps;

/** Fehler, dessen Text der Nutzer sehen darf. Der Code ist der HTTP-Status. */
final class ApiException extends \RuntimeException
{
    public function __construct(int $status, string $message)
    {
        parent::__construct($message, $status);
    }
}

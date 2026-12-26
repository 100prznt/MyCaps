<?php
// Nach config/config.php kopieren und ausfüllen. config.php nie committen.
return [
    'db' => [
        'dsn'      => 'mysql:host=localhost;dbname=DATENBANKNAME;charset=utf8mb4',
        'user'     => 'DATENBANKNUTZER',
        'password' => 'DATENBANKPASSWORT',
    ],
    'login' => [
        'user'          => 'BENUTZERNAME',
        // Erzeugen mit: php bin/passwort-hash.php
        'password_hash' => '',
    ],
    'ziel' => 500,
];

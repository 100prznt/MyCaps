<?php
// Erzeugt den Wert für login.password_hash in config/config.php.
if (PHP_SAPI !== 'cli') {
    exit(1);
}

fwrite(STDERR, 'Passwort (Eingabe ist sichtbar): ');
$passwort = rtrim((string) fgets(STDIN), "\r\n");
if (strlen($passwort) < 10) {
    fwrite(STDERR, "Bitte mindestens 10 Zeichen verwenden.\n");
    exit(1);
}
echo password_hash($passwort, PASSWORD_BCRYPT), "\n";

/**
 * Zählt je Person gescannte, bestätigte und offene Kronkorken. Gelöschte zählen nicht mit.
 * freunde: Namen mit aktivem Zugang, sie erscheinen auch ohne Kronkorken. Der Admin (erfasst_von leer) steht immer vorn.
 */
export function statistik(caps, freunde = []) {
  const zeilen = new Map(['', ...freunde].map((name) => [name, leer(name)]));
  for (const { erfasst_von: name, zu_pruefen: offen } of caps) {
    if (!zeilen.has(name)) zeilen.set(name, leer(name));
    const zeile = zeilen.get(name);
    zeile.gescannt++;
    if (offen) zeile.offen++;
    else zeile.bestaetigt++;
  }
  const [admin, ...rest] = zeilen.values();
  return [admin, ...rest.sort((a, b) => b.gescannt - a.gescannt || a.name.localeCompare(b.name, 'de'))];
}

const leer = (name) => ({ name, gescannt: 0, bestaetigt: 0, offen: 0 });

/** Skalarprodukt; bei normierten Vektoren gleich der Kosinus-Ähnlichkeit. */
export function kosinus(a, b) {
  let summe = 0;
  for (let i = 0; i < a.length; i++) summe += a[i] * b[i];
  return summe;
}

/**
 * Vergleicht alle Drehungen des neuen Fotos mit der Sammlung.
 * Je Kronkorken zählt die beste Drehung. Vektoren anderer Modelle werden übersprungen.
 */
export function aehnlichste(drehungen, caps, modell, anzahl = 5) {
  return caps
    .filter((cap) => cap.modell === modell)
    .map((cap) => ({ cap, wert: Math.max(...drehungen.map((v) => kosinus(v, cap.vektor))) }))
    .sort((a, b) => b.wert - a.wert)
    .slice(0, anzahl);
}

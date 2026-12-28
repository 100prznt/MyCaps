import { oklab } from './tisch.js';

/** Darunter gilt ein Kronkorken als zu klein im Bild. Die ersten 207 echten Fotos lagen im Mittel bei 0,94. */
export const MINDESTANTEIL = 0.8;
export const MESSKANTE = 64;

const ECKE = 4;
const RICHTUNGEN = 64;
const ABWEICHUNG = 0.07; // OKLab-Abstand, ab dem ein Bildpunkt nicht mehr zum Hintergrund gehört

/**
 * Schätzt, welchen Anteil der Kreisbreite der Kronkorken einnimmt (0 bis 1).
 * daten: RGBA des quadratischen Ausschnitts mit MESSKANTE × MESSKANTE Pixeln, der Kreis berührt dessen Kanten.
 *
 * Die Ecken liegen außerhalb des Kreises und zeigen den Hintergrund. Von außen nach innen wird je Richtung
 * gesucht, wo er endet. Unruhiger Hintergrund lässt den Korken eher zu groß erscheinen, dann entfällt nur die Warnung.
 */
export function korkenAnteil(daten) {
  const n = MESSKANTE;
  const farben = Array.from({ length: n * n }, (_, i) => oklab(daten[4 * i], daten[4 * i + 1], daten[4 * i + 2]));
  const ecke = (x0, y0) => {
    const summe = [0, 0, 0];
    for (let y = y0; y < y0 + ECKE; y++) {
      for (let x = x0; x < x0 + ECKE; x++) farben[y * n + x].forEach((wert, k) => { summe[k] += wert; });
    }
    return summe.map((wert) => wert / ECKE ** 2);
  };
  const [lo, ro, lu, ru] = [ecke(0, 0), ecke(n - ECKE, 0), ecke(0, n - ECKE), ecke(n - ECKE, n - ECKE)];
  const mitte = (n - 1) / 2;
  const istKorken = (r, winkel) => {
    const x = Math.round(mitte + r * Math.cos(winkel));
    const y = Math.round(mitte + r * Math.sin(winkel));
    const u = x / (n - 1);
    const v = y / (n - 1);
    // Hintergrund zwischen den Ecken interpolieren, das gleicht ungleichmäßiges Licht aus.
    const abstand = farben[y * n + x].map((wert, k) => wert - (1 - v) * ((1 - u) * lo[k] + u * ro[k]) - v * ((1 - u) * lu[k] + u * ru[k]));
    return Math.hypot(...abstand) > ABWEICHUNG;
  };
  const radien = Array.from({ length: RICHTUNGEN }, (_, i) => {
    const winkel = (2 * Math.PI * i) / RICHTUNGEN;
    let r = mitte;
    // Zwei Treffer hintereinander, damit einzelne Störungen nicht zählen.
    while (r > 0 && !(istKorken(r, winkel) && istKorken(r - 1, winkel))) r -= 0.5;
    return Math.max(0, r);
  });
  // Gegenüberliegende Radien ergeben den Durchmesser, auch wenn der Korken nicht genau mittig liegt.
  const breiten = radien.slice(0, RICHTUNGEN / 2).map((r, i) => (r + radien[i + RICHTUNGEN / 2]) / (2 * mitte));
  return breiten.sort((a, b) => a - b)[RICHTUNGEN / 4];
}

import { oklab } from './tisch.js';

/** Darunter gilt ein Kronkorken als zu klein im Bild. Die ersten 207 echten Fotos lagen im Mittel bei 0,94. */
export const MINDESTANTEIL = 0.8;
export const MESSKANTE = 64;

const ECKE = 4;
const RICHTUNGEN = 64;
const ABWEICHUNG = 0.07; // OKLab-Abstand, ab dem ein Bildpunkt nicht mehr zum Hintergrund gehört

const KREISPUNKTE = 48;
const KANTE = 0.12; // OKLab-Abstand quer zum Rand, der als volle Kante zählt
const MINDESTKANTE = 0.6; // so vollständig muss der deutlichste Kreis sein, sonst ist die Kreissuche unbrauchbar
const GLEICHWERTIG = 0.8;

/**
 * Schätzt, welchen Anteil der Kreisbreite der Kronkorken einnimmt (0 bis 1).
 * daten: RGBA des quadratischen Ausschnitts mit MESSKANTE × MESSKANTE Pixeln, der Kreis berührt dessen Kanten.
 *
 * Zwei Verfahren, die sich beide nur nach oben gern verschätzen, deshalb gilt der kleinere Wert:
 * Die Suche nach dem Ende des Hintergrunds versagt bei Mustern, die Kreissuche bei störenden Kreisen weiter außen.
 */
export function korkenAnteil(daten) {
  const farben = Array.from({ length: MESSKANTE ** 2 }, (_, i) => oklab(daten[4 * i], daten[4 * i + 1], daten[4 * i + 2]));
  return Math.min(nachHintergrund(farben), nachKreis(farben));
}

/** Äußerster Kreis, der ähnlich vollständig ist wie der deutlichste. Aufgedruckte Ringe liegen weiter innen. */
function nachKreis(farben) {
  const n = MESSKANTE;
  const mitte = (n - 1) / 2;
  const punkte = Array.from({ length: KREISPUNKTE }, (_, i) => {
    const winkel = (2 * Math.PI * i) / KREISPUNKTE;
    return [Math.cos(winkel), Math.sin(winkel)];
  });
  const farbe = (x, y) => {
    const [spalte, zeile] = [Math.round(x), Math.round(y)];
    return spalte < 0 || zeile < 0 || spalte >= n || zeile >= n ? null : farben[zeile * n + spalte];
  };
  /** Wie vollständig verläuft hier eine Kante? 0 bis 1, 0 auch, wenn der Kreis zur Hälfte aus dem Bild ragt. */
  const vollstaendig = (x, y, r) => {
    let summe = 0;
    let anzahl = 0;
    for (const [u, v] of punkte) {
      const innen = farbe(x + (r - 1.2) * u, y + (r - 1.2) * v);
      const aussen = farbe(x + (r + 1.2) * u, y + (r + 1.2) * v);
      if (!innen || !aussen) continue;
      anzahl++;
      summe += Math.min(1, Math.hypot(innen[0] - aussen[0], innen[1] - aussen[1], innen[2] - aussen[2]) / KANTE);
    }
    return anzahl >= KREISPUNKTE / 2 ? summe / anzahl : 0;
  };
  const kreise = [];
  for (let r = 12; r <= n / 2; r++) {
    let bester = 0;
    const versatz = Math.min(8, n / 2 + 3 - r);
    for (let y = -8; y <= 8; y++) {
      for (let x = -8; x <= 8; x++) {
        if (Math.hypot(x, y) <= versatz) bester = Math.max(bester, vollstaendig(mitte + x, mitte + y, r));
      }
    }
    kreise.push({ r, wert: bester });
  }
  const deutlichster = Math.max(...kreise.map((k) => k.wert));
  if (deutlichster < MINDESTKANTE) return 1;
  return Math.min(1, kreise.filter((k) => k.wert >= GLEICHWERTIG * deutlichster).pop().r / mitte);
}

/**
 * Die Ecken liegen außerhalb des Kreises und zeigen den Hintergrund. Von außen nach innen wird je Richtung
 * gesucht, wo er endet.
 */
function nachHintergrund(farben) {
  const n = MESSKANTE;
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

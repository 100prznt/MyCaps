import assert from 'node:assert/strict';
import test from 'node:test';
import { korkenAnteil, MESSKANTE, MINDESTANTEIL } from '../public/js/groesse.js';

/** Kreis mit Innenring auf leicht ungleichmäßig beleuchtetem Grund. */
function foto(anteil, { grund = [200, 200, 195], farbe = [180, 30, 30], dx = 0, dy = 0 } = {}) {
  const daten = new Uint8ClampedArray(4 * MESSKANTE ** 2);
  const mitte = (MESSKANTE - 1) / 2;
  for (let y = 0; y < MESSKANTE; y++) {
    for (let x = 0; x < MESSKANTE; x++) {
      const r = Math.hypot(x - mitte - dx, y - mitte - dy) / (MESSKANTE / 2);
      const innen = r < anteil * 0.6 ? [245, 245, 245] : farbe;
      const wert = r < anteil ? innen : grund.map((w) => w - 25 * (x / MESSKANTE) + ((x * 7 + y * 13) % 5));
      daten.set([...wert, 255], 4 * (y * MESSKANTE + x));
    }
  }
  return daten;
}

test('misst den Anteil auf wenige Prozent genau, auch außermittig', () => {
  for (const anteil of [0.4, 0.6, 0.75, 0.9]) {
    assert.ok(Math.abs(korkenAnteil(foto(anteil)) - anteil) < 0.05, `mittig ${anteil}: ${korkenAnteil(foto(anteil))}`);
  }
  assert.ok(Math.abs(korkenAnteil(foto(0.6, { dx: 5, dy: -4 })) - 0.6) < 0.07);
});

test('Grenze: formatfüllend reicht, deutlich zu klein nicht', () => {
  for (const farbe of [[180, 30, 30], [20, 20, 20], [250, 250, 250]]) {
    assert.ok(korkenAnteil(foto(1, { farbe, grund: [160, 160, 155] })) >= MINDESTANTEIL);
    assert.ok(korkenAnteil(foto(0.7, { farbe, grund: [160, 160, 155] })) < MINDESTANTEIL);
  }
});

test('gemusterter Untergrund verdeckt einen zu kleinen Kronkorken nicht', () => {
  for (const [anteil, zuKlein] of [[0.65, true], [0.95, false]]) {
    const daten = foto(anteil, { grund: [70, 65, 60], farbe: [30, 120, 60], dx: anteil < 0.9 ? 3 : 0, dy: anteil < 0.9 ? -4 : 0 });
    // Helle Flecken auf dem Untergrund, auch in den Ecken
    const m = (MESSKANTE - 1) / 2;
    for (const [fx, fy, fr] of [[4, 5, 5], [58, 8, 6], [3, 44, 6], [60, 58, 5], [30, 62, 4], [61, 36, 3], [20, 2, 3]]) {
      for (let y = 0; y < MESSKANTE; y++) {
        for (let x = 0; x < MESSKANTE; x++) {
          const aufKorken = Math.hypot(x - m - (zuKlein ? 3 : 0), y - m + (zuKlein ? 4 : 0)) < (anteil * MESSKANTE) / 2;
          if (!aufKorken && Math.hypot(x - fx, y - fy) < fr) daten.set([190, 185, 170, 255], 4 * (y * MESSKANTE + x));
        }
      }
    }
    assert.equal(korkenAnteil(daten) < MINDESTANTEIL, zuKlein, `${anteil}: ${korkenAnteil(daten)}`);
  }
});

test('leerer Hintergrund ergibt fast nichts', () => assert.ok(korkenAnteil(foto(0)) < 0.2));

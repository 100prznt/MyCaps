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

test('leerer Hintergrund ergibt fast nichts', () => assert.ok(korkenAnteil(foto(0)) < 0.2));

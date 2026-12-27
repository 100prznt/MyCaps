import assert from 'node:assert/strict';
import test from 'node:test';
import { anordnen, mindestdurchmesser, mittlereFarbe, plaetze } from '../public/js/tisch.js';

const masse = { tisch: 820, rand: 10, korken: 32, abstand: 1 };

for (const muster of ['waben', 'ringe']) {
  test(`${muster}: kein Korken überlappt oder ragt in den Rand`, () => {
    for (const tisch of [52, 60, 85, 118, 151, 400, 820]) {
      const p = plaetze({ ...masse, tisch }, muster);
      assert.ok(p.length > 0, `leer bei ${tisch}`);
      p.forEach((a, i) => {
        assert.ok(a.r + 16 <= tisch / 2 - 10 + 1e-3);
        for (const b of p.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 33 - 1e-3, `Überlappung bei ${tisch}`);
      });
    }
  });

  test(`${muster}: Mindestdurchmesser ist knapp`, () => {
    for (const n of [1, 7, 100, 500]) {
      const tisch = mindestdurchmesser(n, masse, muster);
      assert.ok(plaetze({ ...masse, tisch }, muster).length >= n);
      if (n > 1) assert.ok(plaetze({ ...masse, tisch: tisch - 1 }, muster).length < n);
    }
  });
}

test('zu kleiner Tisch hat keine Plätze', () => assert.deepEqual(plaetze({ ...masse, tisch: 40 }, 'waben'), []));

test('mittlere Farbe erkennt Farbton und Unbuntes', () => {
  const flaeche = (...rgb) => mittlereFarbe(Uint8ClampedArray.from({ length: 4 * 400 }, (_, i) => [...rgb, 255][i % 4]), 20);
  assert.ok(flaeche(200, 200, 200).buntheit < 0.001);
  assert.ok(Math.abs(flaeche(255, 255, 255).helligkeit - 1) < 0.001);
  assert.ok(Math.abs(flaeche(255, 0, 0).farbton - 0.51) < 0.02);
});

test('jede Anordnung verwendet jeden Korken und Platz genau einmal', () => {
  const korken = Array.from({ length: 90 }, (_, id) => ({
    id,
    farbe: { helligkeit: (id * 37 % 90) / 90, buntheit: id % 4 ? 0.1 : 0.01, farbton: id % 7 - 3 },
  }));
  for (const tisch of [250, 820]) {
    const p = plaetze({ ...masse, tisch }, 'waben');
    for (const art of ['regenbogen', 'hell-dunkel', 'farbverlauf', 'gemischt']) {
      const b = anordnen(korken, p, art, 5);
      const n = Math.min(90, p.length);
      assert.equal(new Set(b.map((x) => x.korken.id)).size, n, art);
      assert.equal(new Set(b.map((x) => x.platz)).size, n, art);
      assert.ok(b.every((x) => x.platz && x.korken));
    }
  }
  const hell = anordnen(korken, plaetze(masse, 'waben'), 'hell-dunkel').map((x) => x.korken.farbe.helligkeit);
  assert.deepEqual(hell, [...hell].sort((a, b) => b - a));
});

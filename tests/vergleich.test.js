import assert from 'node:assert/strict';
import test from 'node:test';
import { aehnlichste } from '../public/js/vergleich.js';

const cap = (id, vektor, modell = 'm') => ({ id, vektor, modell });

test('beste Drehung zählt, sortiert und begrenzt', () => {
  const caps = [cap(1, [1, 0]), cap(2, [0, 1]), cap(3, [0.6, 0.8])];
  const treffer = aehnlichste([[1, 0], [0.8, 0.6]], caps, 'm', 2);
  assert.deepEqual(treffer.map((t) => t.cap.id), [1, 3]);
  assert.equal(treffer[0].wert, 1);
  assert.ok(Math.abs(treffer[1].wert - 0.96) < 1e-9);
});

test('Vektoren anderer Modelle werden nicht verglichen', () => {
  assert.deepEqual(aehnlichste([[1, 0]], [cap(1, [1, 0], 'alt')], 'm'), []);
});

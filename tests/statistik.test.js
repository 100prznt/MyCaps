import assert from 'node:assert/strict';
import test from 'node:test';
import { statistik } from '../public/js/statistik.js';

test('zählt je Person, Admin vorn, Freunde ohne Kronkorken inklusive', () => {
  const cap = (erfasst_von, zu_pruefen) => ({ erfasst_von, zu_pruefen });
  const caps = [cap('', false), cap('Max', true), cap('Max', false), cap('Max', true), cap('Weg', false)];
  assert.deepEqual(statistik(caps, ['Kim', 'Max']), [
    { name: '', gescannt: 1, bestaetigt: 1, offen: 0 },
    { name: 'Max', gescannt: 3, bestaetigt: 1, offen: 2 },
    { name: 'Weg', gescannt: 1, bestaetigt: 1, offen: 0 },
    { name: 'Kim', gescannt: 0, bestaetigt: 0, offen: 0 },
  ]);
});

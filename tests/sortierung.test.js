import assert from 'node:assert/strict';
import test from 'node:test';
import { sortieren } from '../public/js/sortierung.js';

const cap = (id, notiz, erstellt_am) => ({ id, notiz, erstellt_am });
const caps = [
  cap(1, 'Zötler', '2026-01-01 10:00:00'),
  cap(2, 'Unbekannt', '2026-01-03 10:00:00'),
  cap(3, 'augustiner', '2026-01-02 10:00:00'),
  cap(4, 'Ägidius', '2026-01-02 10:00:00'),
  cap(5, '', '2026-01-04 10:00:00'),
  cap(6, 'Augustiner', '2026-01-05 10:00:00'),
];
const ids = (...args) => sortieren(caps, ...args).map((c) => c.id);

test('nach Zeitstempel, bei Gleichstand nach Nummer', () => {
  assert.deepEqual(ids('neu'), [6, 5, 2, 4, 3, 1]);
  assert.deepEqual(ids('alt'), [1, 3, 4, 2, 5, 6]);
});

test('nach Brauerei: Umlaute und Groß-/Kleinschreibung egal, ohne Namen am Ende', () =>
  assert.deepEqual(ids('brauerei'), [4, 6, 3, 1, 5, 2]));

test('nach Brauerei: „Uni“ ganz unten, noch nach „Unbekannt“', () => {
  const mitUni = [cap(7, 'Uni', '2026-01-09 10:00:00'), cap(8, 'uni ', '2026-01-10 10:00:00'), cap(9, 'Union', '2026-01-01 09:00:00'), ...caps];
  assert.deepEqual(sortieren(mitUni, 'brauerei').map((c) => c.id), [4, 6, 3, 9, 1, 5, 2, 8, 7]);
});

test('nach Farbe: Unbunte hell nach dunkel, dann ab Rot, ohne Farbe am Ende', () => {
  const farben = {
    1: { helligkeit: 0.5, buntheit: 0.2, farbton: 2.4 },
    2: { helligkeit: 0.1, buntheit: 0, farbton: 0 },
    3: { helligkeit: 0.6, buntheit: 0.2, farbton: 0.5 },
    4: { helligkeit: 0.9, buntheit: 0.01, farbton: 3 },
    6: { helligkeit: 0.4, buntheit: 0.2, farbton: -1.7 },
  };
  assert.deepEqual(ids('farbe', (c) => farben[c.id]), [4, 2, 3, 1, 6, 5]);
});

test('lässt die übergebene Liste unverändert', () => {
  sortieren(caps, 'alt');
  assert.equal(caps[0].id, 1);
});

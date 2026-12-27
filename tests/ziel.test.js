import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { plaetze, VORGABEN } from '../public/js/tisch.js';

const lies = (datei) => readFileSync(new URL(`../${datei}`, import.meta.url), 'utf8');

test('Ziel entspricht den Plätzen bei den Vorgaben im Tischplaner', () => {
  const html = lies('public/index.html');
  const wert = (name) => Number(html.match(new RegExp(`name="${name}" type="number"[^>]* value="([\\d.]+)"`))[1]);
  const masse = { tisch: wert('tisch') * 10, rand: wert('rand'), korken: wert('korken'), abstand: wert('abstand') };
  const muster = html.match(/<option value="(waben|ringe)" selected>/)[1];
  const anordnung = html.match(/<option value="([a-z-]+)" selected>Regenbogen/)[1];
  assert.deepEqual({ ...masse, muster, anordnung }, VORGABEN);
  const ziel = Number(lies('public/api.php').match(/const ZIEL = (\d+);/)[1]);
  assert.equal(plaetze(masse, muster).length, ziel);
  assert.equal(Number(html.match(/id="ziel">(\d+)</)[1]), ziel);
});

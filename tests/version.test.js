import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { changelogLesen } from '../public/js/changelog.js';

const lesen = (pfad) => readFileSync(new URL(`../${pfad}`, import.meta.url), 'utf8');

test('Version ist in package.json, Changelog und Fußzeile gleich', () => {
  const { version } = JSON.parse(lesen('package.json'));
  assert.equal(changelogLesen(lesen('CHANGELOG.md'))[0].version, version);
  assert.equal(lesen('public/index.html').match(/Version (\d+\.\d+\.\d+)/)[1], version);
});

test('jede Version im Changelog ist lesbar und hat Punkte', () => {
  const text = lesen('CHANGELOG.md');
  const versionen = changelogLesen(text);
  assert.equal(versionen.length, text.match(/^## /gm).length);
  assert.ok(versionen.every((v) => v.punkte.length > 0));
});

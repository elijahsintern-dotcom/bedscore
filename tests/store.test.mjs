import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { backup, readBackup } from '../store.js';

const calcs = ['curb-65', 'cha2ds2-va'].map((id) => JSON.parse(readFileSync(new URL(`../calculators/${id}.json`, import.meta.url))));
const data = { notes: { 'curb-65': 'My note' }, edits: { 'curb-65': { age: 70 } }, favourites: ['curb-65'], hidden: [] };

test('a backup loads back unchanged', () => assert.deepEqual(readBackup(backup(data), calcs), data));

test('files that aren’t backups are refused', () => {
  for (const text of ['', '{}', 'null', '{"app":"bedscore","version":1}', '{"app":"other","version":1,"data":{}}']) assert.equal(readBackup(text, calcs), null, text);
});

test('unsafe edits in a backup are dropped', () => {
  const edits = { 'curb-65': { age: 500, urea: '7', made_up: 1 }, 'cha2ds2-va': { age1: 80 } };
  assert.deepEqual(readBackup(backup({ ...data, edits }), calcs).edits, {});
});

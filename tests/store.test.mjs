import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backup, readBackup } from '../store.js';

const data = { notes: { 'curb-65': 'My note' }, favourites: ['curb-65'], hidden: [] };

test('a backup loads back unchanged', () => assert.deepEqual(readBackup(backup(data)), data));

test('files that aren’t backups are refused', () => {
  for (const text of ['', '{}', 'null', '{"app":"bedscore","version":1}', '{"app":"other","version":1,"data":{}}']) assert.equal(readBackup(text), null, text);
});

test('an older backup with edited cut-offs still loads, without the edits', () => {
  assert.deepEqual(readBackup(backup({ ...data, edits: { 'curb-65': { age: 70 } } })), data);
});

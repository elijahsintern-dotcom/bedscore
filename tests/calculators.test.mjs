import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compute, defaultParams, evaluate, isStale, summarise } from '../engine.js';

const read = (id) => JSON.parse(readFileSync(new URL(`../calculators/${id}.json`, import.meta.url)));
const ids = read('index');
const curb = read('curb-65'), qtc = read('qtc'), egfr = read('egfr'), cha = read('cha2ds2-va');
const run = (c, a, edits = {}) => compute(c, a, { ...defaultParams(c), ...edits }, Object.keys(edits));

test('every calculator file is complete', () => {
  for (const id of ids) {
    const c = read(id);
    assert.equal(c.id, id);
    for (const key of ['name', 'subtitle', 'use', 'checked']) assert.ok(c[key], `${id}: ${key}`);
    assert.ok(c.sources.every((s) => s.url.startsWith('https://')), `${id}: sources`);
    if (c.bands) {
      for (let n = 0; n <= c.maxTotal; n++) assert.equal(c.bands.filter((b) => n >= b.from && n <= b.to).length, 1, `${id}: score ${n}`);
      const most = c.inputs.reduce((sum, i) => sum + Math.max(...i.options.map((o) => o.points)), 0);
      assert.equal(most, c.maxTotal);
      assert.ok(c.inputs.every((i) => i.options.find((o) => o.id === i.default).points === 0), `${id}: defaults score nothing`);
    }
  }
});

test('the expression reader handles order, powers and mistakes', () => {
  assert.equal(evaluate('2 + 3 * 4 ^ 2 / 8 - 1', {}), 7);
  assert.equal(evaluate('-2 ^ 2', {}), -4);
  assert.equal(evaluate('4 ^ -0.5', {}), 0.5);
  assert.equal(evaluate('min(a, 1) * max(a, 1)', { a: 3 }), 3);
  for (const bad of ['1 +', 'b', '1 2', '(1', '1 $ 2', 'constructor']) assert.throws(() => evaluate(bad, {}), undefined, bad);
});

test('numbers and sex are needed before a result', () => {
  assert.deepEqual(run(qtc, {}).missing, ['Heart rate', 'QT', 'Sex']);
  for (const hr of ['0', '-60', 'abc', '1e2', '29']) assert.equal(run(qtc, { hr, qt: '400', sex: 'm' }).complete, false, hr);
});

test('creatinine in the wrong unit is stopped or questioned', () => {
  const a = { age: '60', sex: 'm' };
  assert.equal(run(egfr, { ...a, scr: '1.1' }).complete, false);
  assert.equal(run(egfr, { ...a, scr: '90', 'unit:scr': 'mg/dL' }).complete, false);
  assert.match(run(egfr, { ...a, scr: '12' }).warnings[0], /Check the number and the unit/);
  assert.equal(run(egfr, { ...a, scr: '88.4' }).outputs[0].value, run(egfr, { ...a, scr: '1', 'unit:scr': 'mg/dL' }).outputs[0].value);
});

test('QTc never gives a clear answer when the formulas disagree', () => {
  const slow = run(qtc, { hr: '45', qt: '500', sex: 'm' });
  assert.equal(slow.outputs[0].band.label, 'Not prolonged');
  assert.equal(slow.disagree, true);
  assert.match(slow.warnings.join(), /falsely short/);
  assert.match(summarise(qtc, slow, { hr: '45', qt: '500', sex: 'm' }), /Formulas disagree.*falsely short/);
  assert.equal(run(qtc, { hr: '60', qt: '400', sex: 'm' }).disagree, false);
});

test('QTc flags very long, short and impossible values', () => {
  assert.equal(run(qtc, { hr: '60', qt: '500', sex: 'f' }).outputs[0].band.label, 'Prolonged');
  const long = run(qtc, { hr: '60', qt: '501', sex: 'f' });
  assert.equal(long.outputs[0].band.label, 'Very prolonged');
  assert.match(long.advice.action, /torsades/);
  assert.equal(run(qtc, { hr: '60', qt: '390', sex: 'f' }).outputs[0].band.label, 'Short');
  assert.match(run(qtc, { hr: '120', qt: '500', sex: 'f' }).warnings.join(), /Recheck both numbers/);
});

test('an edited cut-off uses real numbers and leaves the published result alone', () => {
  const a = { urea: 'yes', confusion: 'yes' };
  assert.deepEqual(run(curb, a, { age: 70 }).missing, ['Age in years']);
  const withAge = { ...a, ageYears: '68' };
  assert.equal(run(curb, withAge, { age: 70 }).total, 2);
  assert.equal(compute(curb, withAge, defaultParams(curb), ['age']).total, 3);
  assert.equal(run(qtc, { hr: '60', qt: '450', sex: 'm' }, { limitMale: 450.5 }).outputs[0].band.label, 'Not prolonged');
});

test('items left at default are counted and copied', () => {
  const r = run(cha, { age: 'a1' });
  assert.equal(r.atDefault, 5);
  assert.equal(summarise(cha, r, { age: 'a1' }), 'CHA₂DS₂-VA 1/8 (Age 65 to under 75). About 1.1 strokes per 100 patients a year. 5 items left at default.');
});

test('a check goes stale after a year', () => {
  assert.equal(isStale('2026-12-22', new Date('2027-12-21T12:00:00')), false);
  assert.equal(isStale('2026-12-22', new Date('2027-12-22T00:00:00')), true);
});

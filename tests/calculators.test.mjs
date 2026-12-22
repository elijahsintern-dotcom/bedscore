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
    assert.ok(c.actionSource || !(c.bands ?? c.outputBands ?? []).some((x) => x.action), `${id}: advice needs a source`);
    if (c.bands) {
      const most = c.inputs.reduce((sum, i) => sum + Math.max(...(i.steps?.map(([, p]) => p) ?? i.options?.map((o) => o.points) ?? [0])), 0);
      if (c.maxTotal) assert.equal(Number(most.toFixed(2)), c.maxTotal, id);
const step = Number.isInteger(most) ? 1 : 0.05;
      for (let n = 0; n <= (c.maxTotal ?? 400); n = Number((n + step).toFixed(2))) {
        assert.equal(c.bands.filter((b) => n >= (b.from ?? 0) && n > (b.above ?? -1) && n <= (b.to ?? 999) && n < (b.below ?? 999)).length, 1, `${id}: score ${n}`);
      }
      for (const i of c.inputs.filter((x) => x.default)) {
        const points = i.options.map((o) => o.points);
        assert.equal(i.options.find((o) => o.id === i.default).points, c.positive ? Math.max(...points) : Math.min(...points), `${id}: ${i.id} starts at the healthier answer`);
      }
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
  for (const hr of ['0', '-60', 'abc', '1e2', '19']) assert.equal(run(qtc, { hr, qt: '400', sex: 'm' }).complete, false, hr);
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
  assert.equal(run(qtc, { hr: '60', qt: '390', sex: 'f' }).outputs[0].band.label, 'On the short side');
  // Men, 45 a minute, QT 540: Bazett 468 and Hodges 514. The more serious advice wins.
  const mixed = run(qtc, { hr: '45', qt: '540', sex: 'm' });
  assert.deepEqual(mixed.outputs.map((o) => o.value > 500), [false, false, false, true]);
  assert.match(mixed.advice.action, /Get senior help/);
  assert.match(run(qtc, { hr: '60', qt: '470', sex: 'f' }).advice.action, /low potassium/);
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

test('small boxes give the same QTc as milliseconds and beats a minute', () => {
  const boxes = { qt: '11', 'unit:qt': 'small boxes', hr: '20', 'unit:hr': 'small boxes', sex: 'm' };
  const same = { qt: '440', hr: '75', sex: 'm' };
  assert.deepEqual(run(qtc, boxes).outputs.map((o) => o.value), run(qtc, same).outputs.map((o) => o.value));
  assert.match(summarise(qtc, run(qtc, boxes), boxes), /RR interval 20 small boxes, QT 11 small boxes, Male/);
  assert.match(run(qtc, { ...boxes, qt: '440' }).invalid[0].message, /must be 5 to 20 small boxes/);
  assert.match(run(qtc, { ...boxes, hr: '76' }).invalid[0].message, /RR interval: must be 6 to 75 small boxes/);
});

test('GRACE changes points exactly at each cut-off', () => {
  const base = { age: '29', hr: '49', sbp: '200', scr: '35' };
  const total = (a) => run(read('grace'), { ...base, ...a }).total;
  assert.equal(total({}), 1);
  for (const [a, points] of [[{ age: '30' }, 8], [{ age: '90' }, 100], [{ hr: '50' }, 3], [{ hr: '200' }, 46], [{ sbp: '199' }, 10], [{ sbp: '80' }, 53], [{ sbp: '79' }, 58]]) assert.equal(total(a), 1 + points, JSON.stringify(a));
  assert.equal(total({ scr: '2', 'unit:scr': 'mg/dL' }), 21);
  assert.equal(total({ scr: '176' }), 13);
  assert.equal(total({ age: '95', hr: '210', sbp: '70', scr: '400', killip: 'k4', arrest: 'yes', st: 'yes', enzymes: 'yes' }), 372);
});

test('DASI starts at full fitness and marks 34 as poor', () => {
  const d = read('dasi');
  assert.equal(run(d, {}).total, 58.2);
  const off = (ids) => run(d, Object.fromEntries(ids.map((x) => [x, 'no'])));
  assert.equal(off(d.inputs.map((i) => i.id)).total, 0);
  assert.equal(off(['run', 'heavy', 'sport']).band.label, 'Not poor fitness');
  assert.equal(off(['run', 'heavy', 'sport', 'indoors']).total, 32.95);
  assert.equal(off(['run', 'heavy', 'sport', 'indoors']).band.label, 'Poor fitness');
});

test('the right heart catheter page shows only what the numbers allow', () => {
  const c = read('haemodynamics');
  assert.equal(run(c, {}).complete, false);
  assert.deepEqual(run(c, { pas: '40', pad: '20', rap: '10' }).outputs.map((o) => [o.id, o.text]), [['mpap', '26.7'], ['papi', '2.00']]);
  assert.equal(run(c, { pas: '40', pad: '20', rap: '0' }).outputs.length, 1);
  assert.equal(run(c, { pas: '40', pad: '20', rap: 'x' }).complete, false);
});

test('rounding never carries a patient over a cut-off', () => {
  const at = (answers) => run(read('crcl'), { sex: 'm', ...answers });
  // 29.99 and 14.55 mL/min
  const near30 = at({ scr: '88.4', age: '68', weight: '29.99' });
  assert.equal(near30.outputs[0].text, '30.0');
  assert.match(near30.advice.action, /don’t use dabigatran/);
  assert.match(near30.warnings.join(), /right at a dosing cut-off/);
  assert.equal(at({ scr: '88.4', age: '68', weight: '30' }).outputs[0].band.label, '30 to 50');
  assert.equal(at({ scr: '200', age: '80', weight: '46.5', sex: 'f' }).outputs[0].band.label, 'Below 15');
  assert.equal(at({ scr: '88.4', age: '68', weight: '50' }).outputs[0].band.label, '30 to 50');
  assert.equal(at({ scr: '88.4', age: '68', weight: '50.01' }).outputs[0].band.label, 'Above 50');
  assert.deepEqual(at({ scr: '88.4', age: '68', weight: '40' }).warnings, []);
  const rhc = (answers) => Object.fromEntries(run(read('haemodynamics'), answers).outputs.map((o) => [o.id, o.band.label]));
  assert.equal(rhc({ pas: '31', pad: '15' }).mpap, 'Raised');
  assert.match(rhc({ pas: '10', pad: '20', rap: '5' }).papi, /Can’t be right/);
  assert.equal(rhc({ co: '5', pas: '25', pad: '13', pawp: '25' }).pvr, 'Can’t be right, check the wedge');
});

test('a check goes stale after a year', () => {
  assert.equal(isStale('2026-12-22', new Date('2027-12-21T12:00:00')), false);
  assert.equal(isStale('2026-12-22', new Date('2027-12-22T00:00:00')), true);
});

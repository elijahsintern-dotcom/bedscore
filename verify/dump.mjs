// Prints every compared case as the app's engine answers it: one JSON array per line, [name, args, answer].
import { readFileSync } from 'node:fs';
import { compute, defaultParams } from '../engine.js';

const load = (id) => JSON.parse(readFileSync(new URL(`../calculators/${id}.json`, import.meta.url)));
const lines = [];
const put = (...x) => { lines.push(JSON.stringify(x)); if (lines.length > 5000) flush(); };
const flush = () => { if (lines.length) process.stdout.write(`${lines.splice(0).join('\n')}\n`); };
const range = (a, b, step = 1) => Array.from({ length: Math.floor((b - a) / step + 1e-9) + 1 }, (_, i) => Number((a + i * step).toFixed(4)));
const each = (lists, fn, got = []) => (lists.length ? lists[0].forEach((v) => each(lists.slice(1), fn, [...got, v])) : fn(...got));
const YN = [false, true], yn = (b) => (b ? 'yes' : 'no');
const run = (c, a, edited = []) => {
  const r = compute(c, a, defaultParams(c), edited);
  if (!r.complete) throw new Error(`${c.id} incomplete: ${JSON.stringify(a)}`);
  return r;
};

const curb = load('curb-65'), all = Object.keys(curb.params);
const curbOut = (r) => [r.total, r.band.label, r.band.risk];
each([YN, YN, YN, YN, YN], (c, u, r, b, a) => put('curb65', [c, u ? 8 : 5, r ? 32 : 16, b ? 80 : 120, 80, a ? 70 : 40],
  curbOut(run(curb, { confusion: yn(c), urea: yn(u), rr: yn(r), bp: yn(b), age: yn(a) }))));
each([YN, [6.9, 7, 7.1, 20], [12, 29, 30, 31], [80, 89, 90, 91, 140], [50, 59, 60, 61, 80], [18, 64, 65, 66, 90]], (c, u, r, s, d, a) => put('curb65', [c, u, r, s, d, a],
  curbOut(run(curb, { confusion: yn(c), ureaValue: u, rrValue: r, sbpValue: s, dbpValue: d, ageYears: a }, all))));

const cha = load('cha2ds2-va');
const chaOut = (r) => [r.total, r.band.action];
each([YN, YN, [[50, 'a0'], [70, 'a1'], [80, 'a2']], YN, YN, YN], (h, t, a, d, s, v) => put('cha2ds2va', [h, t, a[0], d, s, v],
  chaOut(run(cha, { hf: yn(h), htn: yn(t), age: a[1], dm: yn(d), stroke: yn(s), vasc: yn(v) }))));
each([YN, YN, range(18, 120), YN, YN, YN], (h, t, a, d, s, v) => put('cha2ds2va', [h, t, a, d, s, v],
  chaOut(run(cha, { hf: yn(h), htn: yn(t), ageYears: a, dm: yn(d), stroke: yn(s), vasc: yn(v) }, ['age1']))));

const qtc = load('qtc');
each([range(30, 250), range(200, 800), ['m', 'f']], (hr, qt, sex) => {
  const r = run(qtc, { hr, qt, sex });
  put('qtc', [hr, qt, sex], r.outputs.map((o) => [o.id, o.value, o.band.label]));
});

const egfr = load('egfr');
const e = (unit, list) => each([list, range(18, 120), ['m', 'f']], (scr, age, sex) => {
  const r = run(egfr, { scr, 'unit:scr': unit, age, sex });
  put('egfr', [scr, unit === 'mg/dL' ? 'mg/dL' : 'umol/L', age, sex], [r.outputs[0].value, r.outputs[0].band.label]);
});
e('µmol/L', [...range(9, 400), ...range(410, 3000, 10)]);
e('mg/dL', [...range(0.11, 5, 0.01), ...range(5.1, 33.9, 0.1)]);
flush();

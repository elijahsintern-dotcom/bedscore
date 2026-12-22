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
each([range(20, 250), range(200, 800), ['m', 'f']], (hr, qt, sex) => {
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

// Cardiology calculators. The yes/no items are compared at the values on each side of the cut-off printed on their label.
const many = (id, name, keys, args, out) => {
  const c = load(id);
  each(keys.map(() => YN), (...v) => put(name, args(v), out(run(c, Object.fromEntries(keys.map((k, i) => [k, yn(v[i])]))))));
};
const scored = (r) => [r.total, r.band.label, r.band.risk];
many('rcri', 'rcri', ['surgery', 'ihd', 'hf', 'cva', 'insulin', 'creatinine'], (v) => [...v.slice(0, 5), v[5] ? 178 : 176], scored);
many('dasi', 'dasi', ['care', 'indoors', 'block', 'stairs', 'run', 'light', 'moderate', 'heavy', 'yard', 'sex', 'recreation', 'sport'], (v) => v, scored);
many('has-bled', 'has_bled', ['htn', 'renal', 'liver', 'stroke', 'bleed', 'inr', 'age', 'drugs', 'alcohol'],
  ([h, r, l, s, b, i, a, d, x]) => [h ? 161 : 160, false, r ? 200 : 199, l, s, b, i, a ? 66 : 65, d, x ? 8 : 7], scored);
many('h2fpef', 'h2fpef', ['bmi', 'drugs', 'af', 'pasp', 'age', 'ee'],
  ([b, d, a, p, y, e]) => [b ? 30.1 : 30, d ? 2 : 1, a, p ? 36 : 35, y ? 61 : 60, e ? 9.1 : 9], scored);

const opt = load('optics');
each([range(0, 150, 0.5), YN, YN, YN, YN, YN, YN], (ecg, b, d, a, l, v, la) => put('optics', [b ? 30 : 29.9, d, a, l, v, la, ecg],
  scored(run(opt, { ecg, bmi: yn(b), dm: yn(d), af: yn(a), lipids: yn(l), valve: yn(v), la: yn(la) }))));

const gr = load('grace');
const grace = (age, hr, sbp, scr, k, a, s, e) => put('grace', [age, hr, sbp, scr, k, a, s, e],
  scored(run(gr, { age, hr, sbp, scr, 'unit:scr': 'mg/dL', killip: `k${k}`, arrest: yn(a), st: yn(s), enzymes: yn(e) })));
each([[29, 30, 45, 59, 60, 79, 80, 90], [49, 50, 69, 70, 109, 110, 199, 200], [79, 80, 99, 100, 139, 140, 199, 200], [0.39, 0.4, 0.8, 1.2, 1.59, 1.6, 2, 4], [1, 2, 3, 4], YN, YN, YN], grace);
range(18, 120).forEach((v) => grace(v, 80, 120, 1, 1, false, false, false));
range(10, 300).forEach((v) => grace(60, v, 120, 1, 1, false, false, false));
range(30, 300).forEach((v) => grace(60, 80, v, 1, 1, false, false, false));
range(0.11, 33, 0.01).forEach((v) => grace(60, 80, 120, v, 1, false, false, false));

const cg = load('crcl');
const crOut = (r) => [r.outputs[0].value, r.outputs[0].band.label, r.advice.action];
const clear = (unit, list) => each([list, range(18, 120, 3), [30, 47.5, 61, 80, 120], ['m', 'f']], (scr, age, weight, sex) =>
  put('crcl', [scr, unit === 'mg/dL' ? unit : 'umol/L', age, weight, sex], crOut(run(cg, { scr, 'unit:scr': unit, age, weight, sex }))));
clear('µmol/L', range(30, 1000, 3));
clear('mg/dL', range(0.3, 10, 0.1));
// Age 68 at 1 mg/dL: clearance equals weight, so this walks finely across 30 and 50.
range(25, 60, 0.01).forEach((w) => put('crcl', [1, 'mg/dL', 68, w, 'm'], crOut(run(cg, { scr: 1, 'unit:scr': 'mg/dL', age: 68, weight: w, sex: 'm' }))));

const rhc = load('haemodynamics');
let seed = 1;
const pick = (a, b, step = 1) => { seed = (seed * 48271) % 2147483647; return Number((a + Math.floor((seed / 2147483647) * ((b - a) / step + 1)) * step).toFixed(1)); };
for (let i = 0; i < 100000; i++) {
  const dbp = pick(35, 110), pawp = pick(0, 35), pad = pick(pawp, 60), rap = pick(1, 30);
  const a = { co: pick(1, 12, 0.1), height: pick(140, 200), weight: pick(35, 150), hr: pick(35, 180), sbp: dbp + pick(5, 100), dbp, rap, pas: Math.max(pad, rap) + pick(1, 60), pad: Math.max(pad, rap), pawp };
  put('haemo', Object.values(a), run(rhc, a).outputs.map((o) => [o.id, o.value, o.band.label]));
}

range(6, 75, 0.5).forEach((n) => range(5, 20, 0.5).forEach((q) => {
  const small = run(qtc, { hr: n, 'unit:hr': 'small boxes', qt: q, 'unit:qt': 'small boxes', sex: 'm' });
  put('boxes', [n, q], small.outputs.map((o) => [o.id, o.value]));
}));
flush();

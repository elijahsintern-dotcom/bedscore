// Pure calculation code. No DOM, no storage, so tests can run it directly.

const FUNCS = { min: Math.min, max: Math.max, sqrt: Math.sqrt, cbrt: Math.cbrt };

/** Evaluate an arithmetic expression from a calculator file. Never uses eval. */
export function evaluate(expr, vars) {
  const tokens = expr.match(/\d+\.?\d*|[A-Za-z_]\w*|[-+*/^(),]|\S/g) ?? [];
  let i = 0;
  const fail = (why) => { throw new Error(`${why} in "${expr}"`); };
  const eat = (t) => (tokens[i] === t ? (i++, true) : false);
  const need = (t) => { if (!eat(t)) fail(`expected ${t}`); };
  function sum() {
    let v = product();
    for (;;) {
      if (eat('+')) v += product();
      else if (eat('-')) v -= product();
      else return v;
    }
  }
  function product() {
    let v = unary();
    for (;;) {
      if (eat('*')) v *= unary();
      else if (eat('/')) v /= unary();
      else return v;
    }
  }
  function unary() { return eat('-') ? -unary() : power(); }
  function power() {
    const base = atom();
    return eat('^') ? base ** unary() : base;
  }
  function atom() {
    const t = tokens[i++];
    if (t === undefined) fail('unexpected end');
    if (/^\d/.test(t)) return Number(t);
    if (t === '(') { const v = sum(); need(')'); return v; }
    if (/^[A-Za-z_]/.test(t)) {
      if (Object.hasOwn(FUNCS, t)) {
        need('(');
        const args = [sum()];
        while (eat(',')) args.push(sum());
        need(')');
        return FUNCS[t](...args);
      }
      if (!Object.hasOwn(vars, t)) fail(`unknown name ${t}`);
      return vars[t];
    }
    return fail(`unexpected ${t}`);
  }
  const value = sum();
  if (i !== tokens.length) fail(`unexpected ${tokens[i]}`);
  return value;
}

const OPS = { '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b };

export const defaultParams = (calc) =>
  Object.fromEntries(Object.entries(calc.params ?? {}).map(([k, p]) => [k, p.value]));

/** The parameters whose value the owner changed. */
export const editedParams = (calc, edits = {}) =>
  Object.keys(calc.params ?? {}).filter((k) => k in edits && edits[k] !== calc.params[k].value);

/** Fill {param} placeholders in a label. */
export const fill = (text, params) => text.replace(/\{(\w+)\}/g, (_, k) => params[k]);

/** An item needs real numbers once one of its cut-offs is edited, so both versions stay exact. */
export const isMeasured = (item, edited) =>
  !!item.measure && item.measure.rules.some((r) => r.any.some((c) => edited.includes(c.param)));

export const unitOf = (field, unitName) => field.units?.find((u) => u.name === unitName) ?? field.units?.[0];

/** Read a typed number in its chosen unit. Returns the value in the calculator's own unit. */
export function readNumber(field, raw, unitName) {
  const text = String(raw ?? '').trim();
  if (text === '') return { state: 'missing' };
  const unit = unitOf(field, unitName);
  const bad = (why) => ({ state: 'invalid', message: `${unit?.label ?? field.label}: ${why}` });
  if (!/^\d+(\.\d+)?$/.test(text)) return bad('enter a number');
  // An inverse unit measures time per beat, so more of it means a slower rate.
  const convert = (n) => (unit?.inverse ? unit.inverse / n : n * (unit?.factor ?? 1));
  const value = convert(Number(text));
  if (field.integer && !Number.isInteger(value)) return bad('enter a whole number');
  if (!(value >= field.min && value <= field.max)) {
    const back = (n) => String(Number((unit?.inverse ? unit.inverse / n : n / (unit?.factor ?? 1)).toPrecision(3)));
    const [low, high] = unit?.inverse ? [field.max, field.min] : [field.min, field.max];
    const name = unit?.name ?? field.unit;
    return bad(`must be ${back(low)} to ${back(high)}${name ? ` ${name}` : ''}`);
  }
  const unusual = (field.usualMin !== undefined && value < field.usualMin) || (field.usualMax !== undefined && value > field.usualMax);
  return { state: 'ok', value, unusual };
}

/** Round half up at the given number of decimals, ignoring error far below any real digit. */
const round = (value, decimals = 0) => Math.round(Number((value * 10 ** decimals).toPrecision(12))) / 10 ** decimals;

/** True when every name an expression uses has a value. */
const ready = (expr, vars) => (expr.match(/[A-Za-z_]\w*/g) ?? []).every((n) => Object.hasOwn(FUNCS, n) || Object.hasOwn(vars, n));

const bandFor = (bands, value) => {
  const band = bands.find((b) => value >= (b.from ?? -Infinity) && value > (b.above ?? -Infinity) && value <= (b.to ?? Infinity) && value < (b.below ?? Infinity));
  if (!band) throw new Error(`no band covers ${value}`);
  return band;
};

/**
 * Work out a calculator.
 * answers: { [itemId]: optionId | typed number, ['unit:'+id]: unit name }
 * params:  cut-offs to use; edited: ids of edited cut-offs (decides which items are measured)
 */
export function compute(calc, answers, params = defaultParams(calc), edited = []) {
  const vars = { ...params };
  const missing = [], invalid = [], unusual = [], chosen = [];
  let total = 0, atDefault = 0;

  const number = (field) => {
    const r = readNumber(field, answers[field.id], answers[`unit:${field.id}`]);
    if (r.state === 'missing') missing.push(unitOf(field, answers[`unit:${field.id}`])?.label ?? field.label);
    else if (r.state === 'invalid') invalid.push({ id: field.id, message: r.message });
    else {
      vars[field.id] = r.value;
      if (r.unusual) unusual.push(field.label);
      if (field.steps) total += field.steps.findLast(([from]) => r.value >= from)[1];
      if (field.addsItself) total += r.value;
    }
    return r.state === 'ok';
  };

  for (const item of calc.inputs) {
    if (item.type === 'number') { number(item); continue; }
    let optionId = answers[item.id] ?? item.default;
    if (isMeasured(item, edited)) {
      const allRead = item.measure.fields.map(number).every(Boolean);
      if (!allRead) continue;
      const rule = item.measure.rules.find((r) => r.any.some((c) => OPS[c.op](vars[c.field], params[c.param])));
      optionId = rule ? rule.option : item.default;
    } else if (optionId === undefined) { missing.push(item.label); continue; }
    else if (answers[item.id] === undefined) atDefault++;
    const option = item.options.find((o) => o.id === optionId);
    if (!option) throw new Error(`${calc.id}: ${item.id} has no option ${optionId}`);
    Object.assign(vars, option.vars);
    total += option.points ?? 0;
    if (option.points) chosen.push(item.options.length > 2 ? `${item.label} ${fill(option.label, params)}` : item.label);
  }

  for (const d of calc.derived ?? []) if (ready(d.expr, vars)) vars[d.id] = evaluate(d.expr, vars);
  // A partial calculator shows whichever outputs the numbers entered so far allow.
  const outputs = (calc.outputs ?? []).filter((o) => !calc.partial || (ready(o.expr, vars) && Number.isFinite(evaluate(o.expr, vars))));
  const enough = calc.partial ? outputs.length > 0 : !missing.length;
  const result = { complete: enough && !invalid.length, missing, invalid, unusual, atDefault, chosen };
  if (!result.complete) return result;

  if (calc.bands) {
    result.total = round(total, 2);
    result.band = bandFor(calc.bands, result.total);
  }
  result.outputs = outputs.map((o) => {
    // Bands normally use the rounded number the reader sees, so label and number never disagree.
    // With exactBands they use the exact one, so rounding can't carry a patient over a dosing cut-off.
    const exact = evaluate(o.expr, vars);
    const value = round(exact, o.decimals);
    if (!Number.isFinite(value)) throw new Error(`${calc.id}: ${o.id} is not a number`);
    const bands = (o.bands ?? calc.outputBands).map((b) => ({
      ...b,
      from: b.fromExpr ? evaluate(b.fromExpr, vars) : b.from,
      below: b.belowExpr ? evaluate(b.belowExpr, vars) : b.below,
    }));
    return { id: o.id, label: o.label, unit: o.unit ?? calc.unit, value, text: value.toFixed(o.decimals ?? 0), band: bandFor(bands, calc.exactBands ? round(exact, 9) : value) };
  });
  const limit = calc.chart?.limitExpr;
  if (limit) result.limit = evaluate(limit, vars);
  // One formula saying "prolonged" while another doesn't must never look like a clear answer.
  const alarming = result.outputs.filter((o) => o.band.tone === 'bad').length;
  result.disagree = !!calc.compareOutputs && alarming > 0 && alarming < result.outputs.length;
  // Show advice if any formula calls for it, not only the default one. Bands are listed most serious first.
  result.advice = result.band ?? calc.outputBands?.map((b) => result.outputs.find((o) => o.band.label === b.label)?.band).find((b) => b?.action) ?? null;
  result.warnings = [
    ...(calc.warnings ?? []).filter((w) => ready(w.when, vars) && evaluate(w.when, vars) > 0).map((w) => w.text),
    ...unusual.map((u) => `${u} is unusual. Check the number and the unit.`),
  ];
  return result;
}

export const defaultText = (n) =>
  n === 0 ? '' : n === 1 ? '1 item left at default' : `${n} items left at default`;

/** What was typed or picked, for the summary. Point items that scored are listed with the score instead. */
const entered = (calc, answers) => calc.inputs.filter((i) => answers[i.id] && (i.type === 'number' || !calc.bands)).map((i) => {
  if (i.type !== 'number') return i.options.find((o) => o.id === answers[i.id]).label;
  const unit = unitOf(i, answers[`unit:${i.id}`]);
  const name = unit?.name ?? i.unit;
  return `${unit?.label ?? i.label} ${String(answers[i.id]).trim()}${name ? ` ${name}` : ''}`;
}).join(', ');

/** One line for pasting into notes. */
export function summarise(calc, r, answers) {
  if (!r.complete) return '';
  const parts = [];
  if (calc.bands) {
    const chosen = calc.listItems === false ? [] : r.chosen;
    parts.push(`${calc.name} ${r.total}${calc.maxTotal ? `/${calc.maxTotal}` : ''}${chosen.length ? ` (${chosen.join(', ')})` : ''}`);
    if (r.band.risk || r.band.label !== `Score ${r.total}`) parts.push(r.band.risk ?? r.band.label);
  } else {
    const unit = calc.unit ? ` ${calc.unit}` : '';
    parts.push(`${calc.name} ${r.outputs.map((o) => `${calc.outputs.length > 1 ? `${o.label} ` : ''}${o.text}${!calc.unit && o.unit ? ` ${o.unit}` : ''}`).join(', ')}${unit}`);
    if (r.disagree) parts.push(`Formulas disagree (${r.outputs.map((o) => `${o.label} ${o.band.label.toLowerCase()}`).join(', ')})`);
    else if (calc.compareOutputs) parts.push(`By ${r.outputs[0].label}: ${r.outputs[0].band.label.toLowerCase()}`);
    else if (calc.outputs.length === 1) parts.push(r.outputs[0].band.label);
  }
  const typed = entered(calc, answers);
  if (typed) parts.push(typed);
  if (r.atDefault) parts.push(defaultText(r.atDefault));
  parts.push(...r.warnings.map((w) => w.replace(/\.$/, '')));
  return `${parts.join('. ')}.`;
}

/** True once a year has passed since the last check. */
export function isStale(checked, now = new Date()) {
  const due = new Date(`${checked}T00:00:00`);
  due.setFullYear(due.getFullYear() + 1);
  return now >= due;
}

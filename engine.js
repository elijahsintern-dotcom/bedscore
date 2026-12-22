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

/** Read a typed number in its chosen unit. Returns the value in the calculator's own unit. */
export function readNumber(field, raw, unitName) {
  const text = String(raw ?? '').trim();
  if (text === '') return { state: 'missing' };
  if (!/^\d+(\.\d+)?$/.test(text)) return { state: 'invalid', message: `${field.label}: enter a number` };
  const unit = field.units?.find((u) => u.name === unitName) ?? field.units?.[0];
  const value = Number(text) * (unit?.factor ?? 1);
  if (field.integer && !Number.isInteger(value)) return { state: 'invalid', message: `${field.label}: enter a whole number` };
  if (value < field.min || value > field.max) {
    const f = unit?.factor ?? 1;
    const show = (n) => String(Number((n / f).toPrecision(3)));
    return { state: 'invalid', message: `${field.label}: must be ${show(field.min)} to ${show(field.max)}${unit ? ` ${unit.name}` : field.unit ? ` ${field.unit}` : ''}` };
  }
  const unusual = (field.usualMin !== undefined && value < field.usualMin) || (field.usualMax !== undefined && value > field.usualMax);
  return { state: 'ok', value, unusual };
}

const bandFor = (bands, value) => {
  const band = bands.find((b) => value >= (b.from ?? -Infinity) && value <= (b.to ?? Infinity) && value < (b.below ?? Infinity));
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
    if (r.state === 'missing') missing.push(field.label);
    else if (r.state === 'invalid') invalid.push(r.message);
    else {
      vars[field.id] = r.value;
      if (r.unusual) unusual.push(field.label);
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

  const result = { complete: !missing.length && !invalid.length, missing, invalid, unusual, atDefault, chosen };
  if (!result.complete) return result;

  if (calc.bands) {
    result.total = total;
    result.band = bandFor(calc.bands, total);
    vars.total = total;
  }
  result.outputs = (calc.outputs ?? []).map((o) => {
    // Bands are applied to the rounded number the reader sees, so label and number never disagree.
    const value = Math.round(evaluate(o.expr, vars));
    if (!Number.isFinite(value)) throw new Error(`${calc.id}: ${o.id} is not a number`);
    const bands = (o.bands ?? calc.outputBands).map((b) => ({
      ...b,
      from: b.fromExpr ? evaluate(b.fromExpr, vars) : b.from,
      below: b.belowExpr ? evaluate(b.belowExpr, vars) : undefined,
    }));
    return { id: o.id, label: o.label, value, band: bandFor(bands, value) };
  });
  const limit = calc.chart?.limitExpr;
  if (limit) result.limit = evaluate(limit, vars);
  // One formula saying "prolonged" while another doesn't must never look like a clear answer.
  const alarming = result.outputs.filter((o) => o.band.tone === 'bad').length;
  result.disagree = !!calc.compareOutputs && alarming > 0 && alarming < result.outputs.length;
  // Show advice if any formula calls for it, not only the default one.
  result.advice = result.band ?? result.outputs.find((o) => o.band.action)?.band ?? null;
  result.warnings = [
    ...(calc.warnings ?? []).filter((w) => evaluate(w.when, vars) > 0).map((w) => w.text),
    ...unusual.map((u) => `${u} is unusual. Check the number and the unit.`),
  ];
  return result;
}

export const defaultText = (n) =>
  n === 0 ? '' : n === 1 ? '1 item left at default' : `${n} items left at default`;

/** One line for pasting into notes. */
export function summarise(calc, r, answers) {
  if (!r.complete) return '';
  const parts = [];
  if (calc.bands) {
    parts.push(`${calc.name} ${r.total}/${calc.maxTotal}${r.chosen.length ? ` (${r.chosen.join(', ')})` : ''}`);
    if (r.band.risk) parts.push(r.band.risk);
  } else {
    parts.push(`${calc.name} ${r.outputs.map((o) => `${calc.outputs.length > 1 ? `${o.label} ` : ''}${o.value}`).join(', ')} ${calc.unit}`);
    parts.push(r.disagree
      ? `Formulas disagree (${r.outputs.map((o) => `${o.label} ${o.band.label.toLowerCase()}`).join(', ')})`
      : calc.compareOutputs ? `By ${r.outputs[0].label}: ${r.outputs[0].band.label.toLowerCase()}` : r.outputs[0].band.label);
    parts.push(calc.inputs.map((i) => i.type === 'number'
      ? `${i.label} ${answers[i.id]}${i.units ? ` ${answers[`unit:${i.id}`] ?? i.units[0].name}` : i.unit ? ` ${i.unit}` : ''}`
      : i.options.find((o) => o.id === answers[i.id]).label).join(', '));
  }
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

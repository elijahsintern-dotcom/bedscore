// Everything the owner writes lives here, on this device only. Patient inputs are never saved.
const KEY = 'bedscore:v1';
const EMPTY = { notes: {}, edits: {}, favourites: ['cha2ds2-va', 'curb-65', 'qtc', 'egfr'], hidden: [] };

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const strings = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Accept only the shape this app writes, so a damaged file can't change a calculator. */
export function clean(data, calcs) {
  if (!isMap(data) || !isMap(data.notes) || !isMap(data.edits) || !strings(data.favourites) || !strings(data.hidden)) return null;
  const notes = {}, edits = {};
  for (const [id, text] of Object.entries(data.notes)) if (typeof text === 'string') notes[id] = text;
  for (const calc of calcs) {
    if (!isMap(data.edits[calc.id])) continue;
    for (const [name, p] of Object.entries(calc.params ?? {})) {
      const v = data.edits[calc.id][name];
      if (typeof v === 'number' && v >= p.min && v <= p.max && v !== p.value) (edits[calc.id] ??= {})[name] = v;
    }
    if (edits[calc.id] && !inOrder(calc, edits[calc.id])) delete edits[calc.id];
  }
  return { notes, edits, favourites: [...new Set(data.favourites)], hidden: [...new Set(data.hidden)] };
}

/** Some cut-offs must stay in order, such as 65 before 75. */
export function inOrder(calc, edits) {
  const v = (k) => edits[k] ?? calc.params[k].value;
  return (calc.ordered ?? []).every(([low, high]) => v(low) < v(high));
}

export function load(calcs) {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY)), calcs) ?? structuredClone(EMPTY);
  } catch {
    return structuredClone(EMPTY);
  }
}

export function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }
}

export const backup = (data) => JSON.stringify({ app: 'bedscore', version: 1, saved: new Date().toISOString(), data }, null, 2);

export function readBackup(text, calcs) {
  try {
    const file = JSON.parse(text);
    return file?.app === 'bedscore' && file.version === 1 ? clean(file.data, calcs) : null;
  } catch {
    return null;
  }
}

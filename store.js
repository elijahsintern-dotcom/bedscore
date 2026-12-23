// Everything the owner writes lives here, on this device only. Patient inputs are never saved.
const KEY = 'bedscore:v1';
const EMPTY = { notes: {}, favourites: ['cha2ds2-va', 'curb-65', 'qtc', 'egfr'], hidden: [] };

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const strings = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Accept only the shape this app writes. Older files may also hold edited cut-offs, which are dropped. */
export function clean(data) {
  if (!isMap(data) || !isMap(data.notes) || !strings(data.favourites) || !strings(data.hidden)) return null;
  const notes = {};
  for (const [id, text] of Object.entries(data.notes)) if (typeof text === 'string') notes[id] = text;
  return { notes, favourites: [...new Set(data.favourites)], hidden: [...new Set(data.hidden)] };
}

export function load() {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY))) ?? structuredClone(EMPTY);
  } catch {
    return structuredClone(EMPTY);
  }
}

export function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }
}

export const backup = (data) => JSON.stringify({ app: 'bedscore', version: 1, saved: new Date().toISOString(), data }, null, 2);

export function readBackup(text) {
  try {
    const file = JSON.parse(text);
    return file?.app === 'bedscore' && file.version === 1 ? clean(file.data) : null;
  } catch {
    return null;
  }
}

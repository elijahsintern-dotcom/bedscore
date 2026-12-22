import { compute, defaultParams, defaultText, editedParams, fill, isMeasured, isStale, summarise } from './engine.js';
import { backup, inOrder, load, readBackup, save } from './store.js';

const app = document.getElementById('app');
const toastBox = document.getElementById('toast');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  star: svg('<path d="M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
};

let calcs = [], data, answers = {}, editingNote = false;

const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' });
let toastTimer;
function toast(text) {
  toastBox.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBox.textContent = ''; }, 3500);
}
function keep() {
  if (!save(data)) toast('This browser didn’t save your change. Download a backup now.');
}

// ---------- Home ----------
const plain = (s) => s.replace(/₂/g, '2').toLowerCase();
const listRow = (c) => `<a class="row" href="#${c.id}"><span class="grow"><b>${esc(c.name)}</b><span class="soft">${esc(c.subtitle)}</span></span></a>`;

function results(query) {
  const shown = calcs.filter((c) => !data.hidden.includes(c.id));
  const q = plain(query.trim());
  if (q) {
    const hits = shown.filter((c) => q.split(/\s+/).every((w) => plain(`${c.name} ${c.subtitle} ${c.keywords}`).includes(w)));
    return hits.length ? `<div class="card flush">${hits.map(listRow).join('')}</div>` : '<p class="pad">No calculator matches.</p>';
  }
  const favourites = data.favourites.map((id) => shown.find((c) => c.id === id)).filter(Boolean);
  const rest = shown.filter((c) => !favourites.includes(c));
  const block = (title, list) => (list.length ? `<h2 class="head">${title}</h2><div class="card flush">${list.map(listRow).join('')}</div>` : '');
  return block('Favourites', favourites) + block('All calculators', rest) || '<p class="pad">Every calculator is hidden. Bring them back in Settings.</p>';
}

function home() {
  document.title = 'Bedscore';
  app.innerHTML = `<header class="bar"><h1>Bedscore</h1><a class="icon" href="#preferences" aria-label="Settings">${ICON.menu}</a></header>
<div class="search"><input id="q" type="search" aria-label="Search calculators" placeholder="Search calculators" autocomplete="off"></div>
<main class="stack" id="list">${results('')}</main>`;
  const q = document.getElementById('q');
  q.addEventListener('input', () => { document.getElementById('list').innerHTML = results(q.value); });
}

// ---------- Calculator ----------
function state(calc) {
  const edits = data.edits[calc.id] ?? {};
  const edited = editedParams(calc, edits);
  const original = compute(calc, answers, defaultParams(calc), edited);
  const yours = edited.length ? compute(calc, answers, { ...defaultParams(calc), ...edits }, edited) : null;
  return { edited, params: { ...defaultParams(calc), ...edits }, original, yours };
}

const headline = (calc, r) => (calc.bands
  ? { num: r.total, unit: `of ${calc.maxTotal}`, lead: r.band.label, sub: r.band.risk ?? '', tone: r.band.tone }
  : { num: r.outputs[0].value, unit: calc.unit, lead: r.disagree ? 'Formulas disagree' : r.outputs[0].band.label, sub: calc.compareOutputs ? `By ${r.outputs[0].label}` : '', tone: r.disagree ? 'mid' : r.outputs[0].band.tone });

function resultHtml(calc, s) {
  const r = s.original;
  if (!r.complete) {
    const text = r.missing.length ? `Enter ${r.missing.map((m) => m.toLowerCase().replace(/^qt$/, 'QT')).join(', ')}` : 'Check the numbers below';
    return `<div class="one"><p class="lead">${esc(text)}</p></div>`;
  }
  const h = headline(calc, r);
  const left = [defaultText(r.atDefault), r.warnings.length ? 'See the warning below' : ''].filter(Boolean).join('. ');
  if (!s.yours) {
    return `<div class="one"><div class="num ${h.tone}">${h.num}<small>${esc(h.unit)}</small></div><div><p class="lead">${esc(h.lead)}</p>${h.sub ? `<p>${esc(h.sub)}</p>` : ''}${left ? `<p class="soft">${left}</p>` : ''}</div></div>`;
  }
  const y = headline(calc, s.yours);
  return `<div class="two"><div><h2>Published</h2><div class="num">${h.num}</div><p>${esc(h.lead)}</p>${h.sub ? `<p class="soft">${esc(h.sub)}</p>` : ''}</div><div><h2>Your cut-offs</h2><div class="num">${y.num}</div><p>${calc.bands ? 'Risk not known for your cut-offs' : esc(y.lead)}</p></div></div>${left ? `<p class="soft pad">${left}</p>` : ''}`;
}

function chartHtml(calc, r) {
  if (!calc.chart || !r.complete) return '';
  const { min, max } = calc.chart;
  const x = (v) => Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100));
  const rows = r.outputs.map((o) => `<div class="out"><div class="top">${calc.outputs.length > 1 ? `<b>${esc(o.label)}</b><span class="soft">${esc(o.band.label)}</span>` : `<b>${esc(o.band.label)}</b>`}<span class="v">${o.value}</span></div>
<svg viewBox="0 0 100 18" preserveAspectRatio="none" aria-hidden="true"><rect class="track" y="3" width="100" height="12"/><rect class="f${o.band.tone}" y="3" width="${x(o.value)}" height="12"/><rect class="mark" x="${x(r.limit) - 0.4}" width="0.8" height="18"/></svg></div>`).join('');
  return `<section class="card"><h2>${calc.outputs.length > 1 ? 'All formulas' : 'Where it sits'}</h2>${rows}<p class="soft">${esc(fill(calc.chart.limitLabel, { limit: r.limit }))}</p></section>`;
}

function afterHtml(calc, s) {
  const r = s.original;
  if (!r.complete) return '';
  const charts = s.yours && calc.chart ? chartHtml(calc, r) + chartHtml(calc, s.yours).replace('<h2>', '<h2>With your cut-offs: ') : chartHtml(calc, r);
  const todo = r.advice ? `<section class="card"><h2>What to do</h2><p>${esc(r.advice.action)}</p>${(calc.also ?? []).map((t) => `<p>${esc(t)}</p>`).join('')}<p class="soft">${esc(calc.actionSource)}${s.yours ? '. For the published cut-offs only' : ''}</p></section>` : '';
  return r.warnings.map((w) => `<p class="warn">${esc(w)}</p>`).join('') + charts + todo;
}

const numberField = (f) => {
  const unit = answers[`unit:${f.id}`] ?? f.units?.[0].name;
  return `<div class="field"><label for="${f.id}">${esc(f.label)}</label><div class="entry"><input id="${f.id}" data-number="${f.id}" inputmode="${f.integer ? 'numeric' : 'decimal'}" autocomplete="off" value="${esc(answers[f.id] ?? '')}">${f.units
    ? `<div class="seg dark" role="radiogroup" aria-label="${esc(f.label)} unit">${f.units.map((u) => `<button type="button" role="radio" data-unit="${f.id}" data-value="${esc(u.name)}" aria-checked="${u.name === unit}">${esc(u.name)}</button>`).join('')}</div>`
    : f.unit ? `<span class="soft">${esc(f.unit)}</span>` : ''}</div><p class="err" id="err-${f.id}" hidden></p></div>`;
};

function inputHtml(item, s) {
  if (item.type === 'number') return numberField(item);
  if (isMeasured(item, s.edited)) return item.measure.fields.map(numberField).join('');
  const now = answers[item.id] ?? item.default;
  const yesNo = item.options.length === 2 && item.default === 'no';
  if (yesNo) {
    const on = now === 'yes';
    return `<button type="button" class="row" role="switch" aria-checked="${on}" data-toggle="${item.id}"><span class="grow"><b>${esc(item.label)}</b><span class="soft">${esc(fill(item.hint, s.params))}</span></span><span class="yn" aria-hidden="true">${on ? 'Yes' : 'No'}</span></button>`;
  }
  return `<div class="field"><span class="label">${esc(item.label)}</span><div class="seg" role="radiogroup" aria-label="${esc(item.label)}">${item.options.map((o) => `<button type="button" role="radio" data-pick="${item.id}" data-value="${o.id}" aria-checked="${now === o.id}">${esc(fill(o.label, s.params))}</button>`).join('')}</div></div>`;
}

const linked = (text) => esc(text).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);

function noteHtml(calc) {
  const text = data.notes[calc.id] ?? '';
  if (editingNote) {
    return `<h2><label for="note">Your note</label></h2><textarea id="note" placeholder="Your own pearls or links. No patient details.">${esc(text)}</textarea><button type="button" class="plain" data-do="save-note">Save note</button>`;
  }
  return `<h2>Your note</h2>${text ? `<p class="note">${linked(text)}</p>` : '<p class="soft">Nothing yet. Notes stay on this device.</p>'}<button type="button" class="plain" data-do="edit-note">${text ? 'Edit note' : 'Add a note'}</button>`;
}

function editHtml(calc, s) {
  const names = Object.keys(calc.params ?? {});
  if (!names.length) return '';
  return `<details class="card" id="edit"${s.edited.length ? ' open' : ''}><summary>Edit cut-offs</summary><p class="soft">Changes stay on this device. The published result always shows beside yours.</p>${names.map((k) => {
    const p = calc.params[k];
    return `<div class="step"><label class="grow" for="p-${k}">${esc(p.label)}<span class="soft"> (published ${p.value})</span></label><input id="p-${k}" data-param="${k}" inputmode="decimal" class="${s.edited.includes(k) ? 'changed' : ''}" value="${s.params[k]}"><span class="soft">${esc(p.unit)}</span></div>`;
  }).join('')}${s.edited.length ? '<button type="button" class="plain" data-do="restore">Restore published cut-offs</button>' : ''}</details>`;
}

function calculator(calc) {
  document.title = `${calc.name}, Bedscore`;
  const s = state(calc);
  const fav = data.favourites.includes(calc.id);
  app.innerHTML = `<header class="bar"><a class="icon" href="#home" aria-label="Back to all calculators">${ICON.back}</a><h1>${esc(calc.name)}</h1><button type="button" class="icon star ${fav ? 'on' : ''}" data-do="favourite" aria-pressed="${fav}" aria-label="Favourite">${ICON.star}</button></header>
${calc.approved ? '' : '<p class="notice"><b>Not approved yet.</b> Don’t use this for patients.</p>'}${isStale(calc.checked) ? `<p class="notice">Last checked ${shortDate(calc.checked)}, over a year ago. The guideline may have changed.</p>` : ''}
<section class="result" id="result" aria-live="polite">${resultHtml(calc, s)}</section>
<main class="stack"><p class="soft head">${esc(calc.use)}</p>
<section class="card flush" id="inputs">${calc.inputs.map((i) => inputHtml(i, s)).join('')}</section>
<div id="after" class="stack flush">${afterHtml(calc, s)}</div>
<button type="button" class="primary" id="copy" data-do="copy">Copy summary</button>
<button type="button" class="plain" data-do="reset">Clear answers</button>
<section class="card" id="notes">${noteHtml(calc)}</section>
${editHtml(calc, s)}
<details class="card"><summary>Sources</summary>${calc.sources.map((x) => `<p><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.label)}</a></p>`).join('')}<p class="soft">Last checked ${shortDate(calc.checked)}</p></details>
<button type="button" class="plain" data-do="hide">Remove from my list</button></main>`;
  refresh(calc);
}

/** Update results without rebuilding the inputs, so typing keeps its place. */
function refresh(calc) {
  const s = state(calc);
  document.getElementById('result').innerHTML = resultHtml(calc, s);
  document.getElementById('after').innerHTML = afterHtml(calc, s);
  document.getElementById('copy').disabled = !s.original.complete;
  for (const box of document.querySelectorAll('[data-number]')) {
    const f = calc.inputs.flatMap((i) => [i, ...(i.measure?.fields ?? [])]).find((x) => x.id === box.dataset.number);
    const message = s.original.invalid.find((m) => m.startsWith(`${f.label}:`));
    const err = document.getElementById(`err-${f.id}`);
    err.hidden = !message;
    err.textContent = message ?? '';
    box.setAttribute('aria-invalid', String(!!message));
  }
}

function redrawInputs(calc, selector) {
  const s = state(calc);
  document.getElementById('inputs').innerHTML = calc.inputs.map((i) => inputHtml(i, s)).join('');
  refresh(calc);
  document.querySelector(selector)?.focus();
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Summary copied'); } catch { toast(`Couldn’t copy. ${text}`); }
}

function summaryText(calc) {
  const s = state(calc);
  const text = summarise(calc, s.original, answers);
  if (!s.yours) return text;
  const h = headline(calc, s.yours);
  const cuts = s.edited.map((k) => `${calc.params[k].label.toLowerCase()} ${s.params[k]} ${calc.params[k].unit}`).join(', ');
  return `${text} With my own cut-offs (${cuts}): ${h.num}${calc.bands ? '' : `, ${h.lead.toLowerCase()}`}.`;
}

const actions = {
  favourite(calc) {
    const on = data.favourites.includes(calc.id);
    data.favourites = on ? data.favourites.filter((x) => x !== calc.id) : [...data.favourites, calc.id];
    keep(); calculator(calc);
    app.querySelector('[data-do=favourite]').focus();
  },
  copy: (calc) => copyText(summaryText(calc)),
  reset(calc) { answers = {}; calculator(calc); scrollTo(0, 0); },
  'edit-note'(calc) { editingNote = true; document.getElementById('notes').innerHTML = noteHtml(calc); document.getElementById('note').focus(); },
  'save-note'(calc) {
    const text = document.getElementById('note').value.trim();
    if (text) data.notes[calc.id] = text; else delete data.notes[calc.id];
    editingNote = false; keep();
    document.getElementById('notes').innerHTML = noteHtml(calc);
    app.querySelector('[data-do=edit-note]').focus();
  },
  restore(calc) { delete data.edits[calc.id]; answers = {}; keep(); calculator(calc); scrollTo(0, 0); toast('Published cut-offs restored and answers cleared'); },
  hide(calc) {
    data.hidden = [...data.hidden.filter((x) => x !== calc.id), calc.id];
    keep(); history.replaceState(null, '', '#home'); route(); toast(`${calc.name} removed. Bring it back in Settings.`);
  },
};

function editParam(calc, box) {
  const name = box.dataset.param, p = calc.params[name];
  const v = Number(box.value);
  const next = { ...data.edits[calc.id], [name]: v };
  if (!/^\d+(\.\d+)?$/.test(box.value.trim()) || v < p.min || v > p.max) toast(`${p.label}: enter ${p.min} to ${p.max}`);
  else if (!inOrder(calc, next)) toast('The second age must be higher than the first');
  else {
    if (v === p.value) delete next[name];
    if (Object.keys(next).length) data.edits[calc.id] = next; else delete data.edits[calc.id];
    keep();
  }
  calculator(calc);
  const edit = document.getElementById('edit');
  edit.open = true;
}

// ---------- Settings ----------
function settings() {
  document.title = 'Settings, Bedscore';
  const hidden = calcs.filter((c) => data.hidden.includes(c.id));
  app.innerHTML = `<header class="bar"><a class="icon" href="#home" aria-label="Back to all calculators">${ICON.back}</a><h1>Settings</h1></header><main class="stack">
<section class="card"><h2>Backup</h2><p>Your notes, edits and favourites live only on this device. Save a file, then load it on your other device.</p><p class="soft">Clearing this browser’s data deletes them.</p></section>
<button type="button" class="primary" data-set="save">Save a backup file</button>
<label class="plain file">Load a backup file<input type="file" id="load" accept=".json,application/json"></label>
<section class="card flush">${hidden.length ? hidden.map((c) => `<button type="button" class="row" data-show="${c.id}"><span class="grow"><b>${esc(c.name)}</b><span class="soft">Removed from your list</span></span><span>Bring back</span></button>`).join('') : '<p class="pad soft">No calculators are removed.</p>'}</section>
<section class="card"><h2>About</h2><p>A personal tool by a doctor, not a medical device and not for others’ clinical use yet. There’s no login or tracking, and patient answers are never saved.</p></section></main>`;
}

function saveBackup() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([backup(data)], { type: 'application/json' }));
  a.download = `bedscore-backup-${new Date().toLocaleDateString('en-CA')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function loadBackup(file) {
  const next = readBackup(await file.text(), calcs);
  if (!next) return toast('That isn’t a Bedscore backup, so nothing changed.');
  const size = Object.keys(next.notes).length;
  if (!confirm(`Replace the notes, edits and favourites on this device with this backup (${size} ${size === 1 ? 'note' : 'notes'})?`)) return;
  data = next; keep(); settings(); toast('Backup loaded');
}

// ---------- Events and routing ----------
const current = () => calcs.find((c) => location.hash === `#${c.id}`);

app.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const calc = current(), d = b.dataset;
  if (d.set === 'save') return saveBackup();
  if (d.show) { data.hidden = data.hidden.filter((x) => x !== d.show); keep(); return settings(); }
  if (!calc) return;
  if (d.toggle) { answers[d.toggle] = b.getAttribute('aria-checked') === 'true' ? 'no' : 'yes'; return redrawInputs(calc, `[data-toggle="${d.toggle}"]`); }
  if (d.pick) { answers[d.pick] = d.value; return redrawInputs(calc, `[data-pick="${d.pick}"][data-value="${d.value}"]`); }
  if (d.unit) { answers[`unit:${d.unit}`] = d.value; return redrawInputs(calc, `[data-unit="${d.unit}"][data-value="${d.value}"]`); }
  if (d.do) actions[d.do](calc);
});
app.addEventListener('input', (e) => {
  const id = e.target.dataset.number;
  if (id) { answers[id] = e.target.value; refresh(current()); }
});
app.addEventListener('change', (e) => {
  if (e.target.dataset.param) editParam(current(), e.target);
  if (e.target.id === 'load' && e.target.files[0]) loadBackup(e.target.files[0]);
});

function route() {
  answers = {}; editingNote = false; toastBox.textContent = '';
  const calc = current();
  if (calc) calculator(calc);
  else if (location.hash === '#preferences') settings();
  else home();
  scrollTo(0, 0);
}

async function start() {
  const get = async (name) => {
    const r = await fetch(`calculators/${name}.json`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r.json();
  };
  try {
    calcs = await Promise.all((await get('index')).map(get));
  } catch (e) {
    app.innerHTML = '<p class="pad">The calculators didn’t load. Check your connection, then reload the page.</p>';
    throw e;
  }
  data = load(calcs);
  addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
start();

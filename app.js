import { compute, defaultText, isStale, readNumber, summarise, unitOf } from './engine.js';
import { backup, load, readBackup, save } from './store.js';

const app = document.getElementById('app');
const toastBox = document.getElementById('toast');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  star: svg('<path d="M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
};

// A patient in bed holding up a score card, like a judge.
const HERO = `<svg class="hero" viewBox="0 0 240 104" aria-hidden="true"><path class="line" d="M28 40v56M212 70v26M28 84h184"/><rect class="pillow" x="36" y="58" width="44" height="18" rx="9"/><circle class="skin" cx="64" cy="49" r="15"/><path class="face" d="M56 47q2.500 2.500 5 0M67 47q2.500 2.500 5 0M59 54q5 4.500 10 0"/><path class="line arm" d="M96 68L116 40"/><path class="cover" d="M80 84V74q0-12 13-12h62q9 0 14-6t13-6q18 0 20 20v14z"/><rect class="sign" x="103" y="6" width="38" height="32" rx="7"/><text x="122" y="29" text-anchor="middle">10</text></svg>`;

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
  document.title = 'BedScore';
  app.innerHTML = `<header class="bar"><h1>BedScore</h1><a class="icon" href="#preferences" aria-label="Settings">${ICON.menu}</a></header>
${HERO}
<div class="search"><input id="q" type="search" aria-label="Search calculators" placeholder="Search calculators" autocomplete="off"></div>
<main class="stack" id="list">${results('')}</main>`;
  const q = document.getElementById('q');
  q.addEventListener('input', () => { document.getElementById('list').innerHTML = results(q.value); });
}

// ---------- Calculator ----------
/** No verdict until something is answered, so an untouched page never looks like a result. */
const untouched = () => !Object.keys(answers).length;
function state(calc) {
  const r = compute(calc, answers);
  return r.complete && untouched() ? { complete: false, untouched: true, missing: [], invalid: [] } : r;
}

const lower = (label) => (/^[A-Z][A-Z0-9]/.test(label) ? label : label[0].toLowerCase() + label.slice(1));

const headline = (calc, r) => (calc.bands
  ? { num: r.total, unit: calc.maxTotal ? `of ${calc.maxTotal}` : 'points', lead: r.band.label, sub: r.band.risk ?? '', tone: r.band.tone }
  : { num: r.outputs[0].text, unit: r.outputs[0].unit ?? '', lead: r.disagree ? 'Formulas disagree' : r.outputs[0].band.label, sub: calc.compareOutputs ? `By ${r.outputs[0].label}` : calc.partial ? r.outputs[0].label : '', tone: r.disagree ? 'mid' : r.outputs[0].band.tone });

function resultHtml(calc, r) {
  if (r.untouched) {
    return `<div class="one"><p class="lead grow">${esc(calc.prompt ?? 'Tap what applies')}</p><button type="button" class="plain slim" data-do="none">${esc(calc.none ?? 'None apply')}</button></div>`;
  }
  if (!r.complete) {
    const text = r.invalid.length ? 'Check the numbers below' : calc.prompt ?? `Enter ${r.missing.map(lower).join(', ')}`;
    return `<div class="one"><p class="lead">${esc(text)}</p></div>`;
  }
  const h = headline(calc, r);
  const left = [defaultText(r.atDefault), r.warnings.length ? 'See the warning below' : ''].filter(Boolean).join('. ');
  return `<div class="one"><div class="num ${h.tone}">${h.num}<small>${esc(h.unit)}</small></div><div><p class="lead">${esc(h.lead)}</p>${h.sub ? `<p>${esc(h.sub)}</p>` : ''}${left ? `<p class="soft">${left}</p>` : ''}</div></div>`;
}

let openNotes = new Set();
/** The name of one output. When there is a note on it, tapping the name opens the note. */
const outTop = (o, about, name, band, value) => {
  const row = `<b>${esc(name)}${about ? '<span class="i" aria-hidden="true">i</span>' : ''}</b><span class="soft">${esc(band)}</span>${value ? `<span class="v">${value}</span>` : ''}`;
  if (!about) return `<div class="top">${row}</div>`;
  return `<details data-note="${o.id}"${openNotes.has(o.id) ? ' open' : ''}><summary class="top">${row}</summary><p class="about">${esc(about)}</p></details>`;
};

function chartHtml(calc, r) {
  const about = Object.fromEntries((calc.outputs ?? []).map((o) => [o.id, o]));
  const many = calc.outputs?.length > 1;
  if (!r.complete) {
    if (!calc.outputs?.some((o) => o.about)) return '';
    return `<section class="card"><h2>${esc(calc.outputsTitle)}</h2><p class="soft">Tap a name to see what it’s for.</p>${calc.outputs.map((o) => `<div class="out">${outTop(o, o.about, o.label, '', '')}</div>`).join('')}</section>`;
  }
  const rows = r.outputs.map((o) => {
    const chart = about[o.id].chart ?? calc.chart;
    if (!chart) return '';
    const x = (v) => Math.max(0, Math.min(100, ((v - chart.min) / (chart.max - chart.min)) * 100));
    const marks = chart.marks ?? [r.limit];
    const value = many && about[o.id].unit ? `${o.text}<small>${esc(about[o.id].unit)}</small>` : o.text;
    return `<div class="out">${outTop(o, about[o.id].about, many ? o.label : o.band.label, many ? o.band.label : '', value)}
<svg viewBox="0 0 100 18" preserveAspectRatio="none" aria-hidden="true"><rect class="track" y="3" width="100" height="12"/><rect class="f${o.band.tone}" y="3" width="${x(o.value)}" height="12"/>${marks.map((m) => `<rect class="mark" x="${x(m) - 0.4}" width="0.8" height="18"/>`).join('')}</svg>${chart.caption ? `<p class="soft">${esc(chart.caption)}</p>` : ''}</div>`;
  }).join('');
  if (!rows) return '';
  return `<section class="card"><h2>${esc(many ? calc.outputsTitle : 'Where it sits')}</h2>${rows}${calc.chart ? `<p class="soft">${esc(calc.chart.limitLabel.replace('{limit}', r.limit))}</p>` : ''}</section>`;
}

let moreOpen = false;
const paragraphs = (list) => list.map((x) => `<p>${esc(x)}</p>`).join('');

/** Warnings, charts, then what to do: the action and anything unsafe to miss stay in view, the rest folds away. */
function afterHtml(calc, r) {
  const charts = chartHtml(calc, r);
  if (!r.complete) return charts;
  const shown = [...(r.advice?.action.split('\n') ?? []), ...(calc.also ?? [])];
  const more = calc.more ? `<details id="more"${moreOpen ? ' open' : ''}><summary>More detail</summary>${paragraphs(calc.more)}</details>` : '';
  const todo = shown.length || more ? `<section class="card"><h2>What to do</h2>${paragraphs(shown)}${more}<p class="soft">${esc(calc.actionSource)}</p></section>` : '';
  return r.warnings.map((w) => `<p class="warn">${esc(w)}</p>`).join('') + charts + todo;
}

/** Shows a small-box count as the number the formula uses, so a slip is easy to see. */
function converted(f) {
  const unit = unitOf(f, answers[`unit:${f.id}`]);
  const r = readNumber(f, answers[f.id], unit?.name);
  if (!unit?.hint) return '';
  return r.state === 'ok' ? `${unit.hint} That is ${Number(r.value.toFixed(1))} ${f.units[0].name}.` : unit.hint;
}

const numberField = (f) => {
  const unit = unitOf(f, answers[`unit:${f.id}`]);
  return `<div class="field"><label for="${f.id}">${esc(unit?.label ?? f.label)}</label><div class="entry"><input id="${f.id}" data-number="${f.id}" inputmode="${f.integer ? 'numeric' : 'decimal'}" autocomplete="off" value="${esc(answers[f.id] ?? '')}">${f.units
    ? `<div class="seg dark" role="radiogroup" aria-label="${esc(f.label)} unit">${f.units.map((u) => `<button type="button" role="radio" data-unit="${f.id}" data-value="${esc(u.name)}" aria-checked="${u.name === unit.name}">${esc(u.name)}</button>`).join('')}</div>`
    : f.unit ? `<span class="soft">${esc(f.unit)}</span>` : ''}</div>${f.hint ? `<p class="soft">${esc(f.hint)}</p>` : ''}<p class="soft" id="as-${f.id}">${esc(converted(f))}</p><p class="err" id="err-${f.id}" hidden></p></div>`;
};

function inputHtml(item) {
  if (item.type === 'number') return numberField(item);
  const now = answers[item.id] ?? item.default;
  const yesNo = item.options.length === 2 && item.options[1].id === 'yes';
  if (yesNo) {
    const on = now === 'yes';
    return `<button type="button" class="row" role="switch" aria-checked="${on}" data-toggle="${item.id}"><span class="grow"><b>${esc(item.label)}</b><span class="soft">${esc(item.hint)}</span></span><span class="yn" aria-hidden="true">${on ? 'Yes' : 'No'}</span></button>`;
  }
  return `<div class="field"><span class="label">${esc(item.label)}</span>${item.hint ? `<p class="soft gap">${esc(item.hint)}</p>` : ''}<div class="seg" role="radiogroup" aria-label="${esc(item.label)}">${item.options.map((o) => `<button type="button" role="radio" data-pick="${item.id}" data-value="${o.id}" aria-checked="${now === o.id}">${esc(o.label)}</button>`).join('')}</div></div>`;
}

const linked = (text) => esc(text).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);

function noteHtml(calc) {
  const text = data.notes[calc.id] ?? '';
  if (editingNote) {
    return `<div class="card"><h2><label for="note">Your note</label></h2><textarea id="note" placeholder="Your own pearls or links. No patient details.">${esc(text)}</textarea><button type="button" class="plain" data-do="save-note">Save note</button></div>`;
  }
  if (!text) return '<button type="button" class="quiet" data-do="edit-note">Add your own note</button>';
  return `<div class="card"><div class="top"><h2 class="grow">Your note</h2><button type="button" class="quiet" data-do="edit-note">Edit note</button></div><p class="note">${linked(text)}</p></div>`;
}

function calculator(calc) {
  document.title = `${calc.name}, BedScore`;
  const r = state(calc);
  const fav = data.favourites.includes(calc.id);
  app.innerHTML = `<header class="bar"><a class="icon" href="#home" aria-label="Back to all calculators">${ICON.back}</a><h1>${esc(calc.name)}</h1><button type="button" class="icon star ${fav ? 'on' : ''}" data-do="favourite" aria-pressed="${fav}" aria-label="Favourite">${ICON.star}</button></header>
${calc.approved ? '' : '<p class="notice"><b>Not approved yet.</b> Don’t use this for patients.</p>'}${isStale(calc.checked) ? `<p class="notice">Last checked ${shortDate(calc.checked)}, over a year ago. The guideline may have changed.</p>` : ''}
<section class="result" id="result" aria-live="polite">${resultHtml(calc, r)}</section>
<main class="stack"><section id="notes">${noteHtml(calc)}</section>
<p class="soft head">${esc(calc.use)}</p>
<section class="card flush${calc.positive ? ' positive' : ''}" id="inputs">${calc.inputs.map(inputHtml).join('')}</section>
${calc.guide ? `<details class="card" id="guide"><summary>${esc(calc.guide.title)}</summary><ol>${calc.guide.steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol><p class="soft">${esc(calc.guide.source)}</p></details>` : ''}
<div id="after" class="stack flush">${afterHtml(calc, r)}</div>
<button type="button" class="primary" id="copy" data-do="copy">Copy summary</button>
<button type="button" class="plain" data-do="reset">Clear answers</button>
<details class="card"><summary>Sources</summary>${calc.sources.map((x) => `<p><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.label)}</a></p>`).join('')}<p class="soft">Last checked ${shortDate(calc.checked)}</p></details>
<button type="button" class="plain" data-do="hide">Remove from my list</button></main>`;
  refresh(calc);
}

/** Update results without rebuilding the inputs, so typing keeps its place. */
function refresh(calc) {
  const r = state(calc);
  document.getElementById('result').innerHTML = resultHtml(calc, r);
  document.getElementById('after').innerHTML = afterHtml(calc, r);
  document.getElementById('copy').disabled = !r.complete;
  for (const box of document.querySelectorAll('[data-number]')) {
    const f = calc.inputs.find((x) => x.id === box.dataset.number);
    const message = r.invalid.find((m) => m.id === f.id)?.message;
    document.getElementById(`as-${f.id}`).textContent = converted(f);
    const err = document.getElementById(`err-${f.id}`);
    err.hidden = !message;
    err.textContent = message ?? '';
    box.setAttribute('aria-invalid', String(!!message));
  }
}

function redrawInputs(calc, selector) {
  document.getElementById('inputs').innerHTML = calc.inputs.map(inputHtml).join('');
  refresh(calc);
  document.querySelector(selector)?.focus();
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Summary copied'); } catch { toast(`Couldn’t copy. ${text}`); }
}

const actions = {
  favourite(calc) {
    const on = data.favourites.includes(calc.id);
    data.favourites = on ? data.favourites.filter((x) => x !== calc.id) : [...data.favourites, calc.id];
    keep(); calculator(calc);
    app.querySelector('[data-do=favourite]').focus();
  },
  copy: (calc) => copyText(summarise(calc, state(calc), answers)),
  none(calc) {
    for (const i of calc.inputs) if (i.default) answers[i.id] = i.default;
    redrawInputs(calc, '#inputs button');
  },
  reset(calc) { answers = {}; calculator(calc); scrollTo(0, 0); },
  'edit-note'(calc) { editingNote = true; document.getElementById('notes').innerHTML = noteHtml(calc); document.getElementById('note').focus(); },
  'save-note'(calc) {
    const text = document.getElementById('note').value.trim();
    if (text) data.notes[calc.id] = text; else delete data.notes[calc.id];
    editingNote = false; keep();
    document.getElementById('notes').innerHTML = noteHtml(calc);
    app.querySelector('[data-do=edit-note]').focus();
  },
  hide(calc) {
    data.hidden = [...data.hidden.filter((x) => x !== calc.id), calc.id];
    keep(); history.replaceState(null, '', '#home'); route(); toast(`${calc.name} removed. Bring it back in Settings.`);
  },
};

// ---------- Settings ----------
function settings() {
  document.title = 'Settings, BedScore';
  const hidden = calcs.filter((c) => data.hidden.includes(c.id));
  app.innerHTML = `<header class="bar"><a class="icon" href="#home" aria-label="Back to all calculators">${ICON.back}</a><h1>Settings</h1></header><main class="stack">
<section class="card"><h2>Backup</h2><p>Your notes and favourites live only on this device. Save a file, then load it on your other device.</p><p class="soft">Clearing this browser’s data deletes them.</p></section>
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
  const next = readBackup(await file.text());
  if (!next) return toast('That isn’t a BedScore backup, so nothing changed.');
  const size = Object.keys(next.notes).length;
  if (!confirm(`Replace the notes and favourites on this device with this backup (${size} ${size === 1 ? 'note' : 'notes'})?`)) return;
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
  if (d.unit) {
    // Rate and RR are different measurements, so a number typed for one must not carry over to the other.
    const f = calc.inputs.find((i) => i.id === d.unit);
    if (f?.units.some((u) => u.inverse) && unitOf(f, answers[`unit:${d.unit}`]).name !== d.value) delete answers[d.unit];
    answers[`unit:${d.unit}`] = d.value;
    return redrawInputs(calc, `[data-unit="${d.unit}"][data-value="${d.value}"]`);
  }
  if (d.do) actions[d.do](calc);
});
app.addEventListener('toggle', (e) => {
  if (e.target.id === 'more' && e.target.isConnected) moreOpen = e.target.open;
  const id = e.target.dataset?.note;
  if (id && e.target.isConnected) openNotes[e.target.open ? 'add' : 'delete'](id);
}, true);
app.addEventListener('input', (e) => {
  const id = e.target.dataset.number;
  if (id) { answers[id] = e.target.value; refresh(current()); }
});
app.addEventListener('change', (e) => {
  if (e.target.id === 'load' && e.target.files[0]) loadBackup(e.target.files[0]);
});

function route() {
  answers = {}; editingNote = false; openNotes = new Set(); moreOpen = false; toastBox.textContent = '';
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
  data = load();
  addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
start();

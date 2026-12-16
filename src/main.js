import { createClient } from '@supabase/supabase-js';
import * as pdfjs from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;
const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
const $ = s => document.querySelector(s), app = $('#app'), views = {};
let S = { folders: [], cards: [], cur: '', tab: 'library', deck: null };
document.head.append(Object.assign(document.createElement('style'), { textContent: `#pad.full{position:fixed;inset:0;z-index:50;background:var(--bg);padding:12px;display:flex;flex-direction:column;gap:6px}#pad.full canvas{flex:1;min-height:0;height:auto}#pad.full #fb{max-height:30vh;overflow:auto;margin:0}.unit{display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;background:var(--card);color:var(--ink);border:1px solid var(--line);font-weight:400;box-shadow:var(--sh);border-radius:12px;padding:14px;margin:8px 0}.unit b{font:500 17px var(--serif)}.unit:hover{border-color:var(--acc)}button.danger{color:var(--again)}` }));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const path = f => f ? (f.parent_id ? path(S.folders.find(x => x.id == f.parent_id)) + ' / ' : '') + f.name : '';
const opts = sel => S.folders.map(f => `<option value="${f.id}" ${f.id == sel ? 'selected' : ''}>${e(path(f))}</option>`).join('');
const kids = id => [id, ...S.folders.filter(f => f.parent_id == id).flatMap(f => kids(f.id))];
const shuf = a => a.sort(() => Math.random() - .5);
const b64 = f => new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(',')[1]); x.readAsDataURL(f) });
async function pdfText(f) { const p = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise; let t = ''; for (let i = 1; i <= p.numPages; i++) t += (await (await p.getPage(i)).getTextContent()).items.map(x => x.str).join(' ') + '\n'; return t }
async function shrink(f) { const im = await createImageBitmap(f), k = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return { inline_data: { mime_type: 'image/jpeg', data: c.toDataURL('image/jpeg', .7).split(',')[1] } } }
const filePart = async f => f.type == 'application/pdf' ? { text: `--- ${f.name} ---\n` + await pdfText(f) } : f.type.startsWith('image/') ? shrink(f) : { text: await f.text() };
async function ai(prompt, parts = [], json, think) {
  const res = await fetch('/api/gemini', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, parts, json, think }) }), raw = await res.text();
  let r; try { r = JSON.parse(raw) } catch { throw Error(`Server error ${res.status}: ${raw.slice(0, 120)}`) }
  if (r.error) throw Error(r.error);
  if (!json) return r.text;
  const t = r.text.replace(/^```json|```$/g, '').trim();
  try { return JSON.parse(t) } catch { return JSON.parse(t.replace(/\\(?!["\\/bfnrtu])/g, '\\\\')) }
}

async function load() {
  const [a, b] = await Promise.all([sb.from('folders').select('*').order('name'), sb.from('cards').select('*')]);
  if (a.error || b.error) alert('Could not load your data: ' + (a.error || b.error).message);
  S.folders = a.data || []; S.cards = b.data || []; S.loaded = true; render();
}
const IC = { library: '<path d="M5 4h5v16H5zM14 4h5v16h-5z"/>', study: '<rect x="3" y="6" width="18" height="12" rx="3"/>', exam: '<path d="M6 3h9l3 3v15H6z"/><path d="M9 12h6M9 16h6"/>', math: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>', heatmap: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>' };
const TT = { library: 'Decks', study: 'Study', exam: 'Exam', math: 'Math', heatmap: 'Insights' };
function render() {
  const due = live().filter(c => new Date(c.due) <= new Date()).length;
  app.innerHTML = `<header><h1>${TT[S.tab]}</h1><span class="mono meta">${due} due</span></header><main id="v"></main><nav>${Object.keys(TT).map(t => `<button class="${S.tab == t ? 'on' : ''}" data-t="${t}"><svg viewBox="0 0 24 24" width="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${IC[t]}</svg>${TT[t]}</button>`).join('')}</nav>`;
  app.querySelectorAll('nav button').forEach(b => b.onclick = () => { S.tab = b.dataset.t; S.deck = null; render() });
  views[S.tab]($('#v'));
}

const mkDeck = (q, mode, style, dir = 'fwd') => { if (dir == 'mix') q.forEach(c => c._r = Math.random() < .5); return { q, mode, style, dir, flip: false, o: null, chk: null, total: q.length, done: 0 } };
const side = (D, c) => { const r = D.dir == 'rev' || (D.dir == 'mix' && c._r); return r ? [c.back, c.front, true] : [c.front, c.back, false] };
const speak = t => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = S.lang || 'en-US'; speechSynthesis.speak(u) } catch { } };
const FMT = d => d < 1 ? '10m' : d < 30 ? d + 'd' : Math.round(d / 30) + 'mo';
const RT = [['Again', 'again'], ['Hard', 'hard'], ['Good', 'good'], ['Easy', 'easy']];
function sched(c, g) {
  const { reps, interval: i, ease } = c;
  if (g == 1) return { reps: 0, interval: 0, ease: Math.max(1.3, ease - .2) };
  if (g == 2) return { reps, interval: Math.max(1, Math.round((i || 1) * 1.2)), ease: Math.max(1.3, ease - .15) };
  const n = reps + 1, base = n == 1 ? 1 : n == 2 ? 3 : Math.round(i * ease);
  return { reps: n, interval: g == 4 ? Math.max(2, Math.round(base * 1.3)) : base, ease: g == 4 ? ease + .15 : ease };
}
async function pdfPages(f, max = 8) {
  const p = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise, out = [];
  for (let i = 1; i <= Math.min(p.numPages, max); i++) { const pg = await p.getPage(i), vp = pg.getViewport({ scale: 1.5 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; out.push({ inline_data: { mime_type: 'image/jpeg', data: c.toDataURL('image/jpeg', .7).split(',')[1] } }) }
  return out;
}
const top = id => { let f = S.folders.find(x => x.id == id); while (f?.parent_id) f = S.folders.find(x => x.id == f.parent_id); return f };
const live = () => S.cards.filter(c => top(c.folder_id)?.active !== false);
const cardRow = c => S.edit == c.id ? `<div class="card"><input id="ef" value="${e(c.front)}"><input id="eb" value="${e(c.back)}"><input id="es" value="${e(c.source || '')}" placeholder="Source"><div class="row"><button data-sv="${c.id}">Save</button><button class="ghost" data-cx>Cancel</button></div></div>`
  : `<div class="card">${S.selMode ? `<input type="checkbox" data-c="${c.id}" ${S.sel.has(c.id) ? 'checked' : ''} style="width:auto;margin-right:8px">` : ''}<b>${e(c.front)}</b><div>${e(c.back)}</div><small>${e(c.source || '')}</small><div class="row"><button class="ghost" data-s="${c.id}">${c.starred ? '★' : '☆'}</button><button class="ghost" data-e="${c.id}">Edit</button><button class="ghost" data-d="${c.id}">Delete</button></div></div>`;
views.library = v => S.cur ? deckView(v) : home(v);
async function home(v) {
  v.textContent = '';
  const now = new Date(), due = live().filter(c => new Date(c.due) <= now);
  const { data: rv } = await sb.from('reviews').select('folder_id,at').order('at', { ascending: false }).limit(1000);
  const last = {}; (rv || []).forEach(r => { if (r.folder_id && !last[r.folder_id]) last[r.folder_id] = r.at });
  const ago = t => { if (!t) return 'never'; const d = Math.floor((now - new Date(t)) / 864e5); return d < 1 ? 'today' : d + 'd ago' };
  const decks = S.folders.filter(f => !f.parent_id).map(f => { const ids = kids(f.id), cs = S.cards.filter(c => ids.includes(c.folder_id)); return { f, n: cs.length, d: cs.filter(c => new Date(c.due) <= now).length, m: cs.length ? Math.round(100 * cs.filter(c => c.reps >= 3).length / cs.length) : 0, l: ids.map(i => last[i]).filter(Boolean).sort().pop() } });
  const dk = d => `<button class="deck" style="${d.f.active === false ? 'opacity:.55' : ''}" data-d="${d.f.id}"><b>${e(d.f.name)}</b><span class="mono meta">${d.d} due · ${d.n} cards</span><div class="bar"><i style="width:${d.m}%"></i></div><small class="meta">${d.m}% mastered · studied ${ago(d.l)}</small></button>`, paused = decks.filter(d => d.f.active === false);
  if (S.tab != 'library' || S.cur) return;
  v.innerHTML = `<div class="home"><section class="due">${due.length ? `<small class="meta">Due today</small><div class="count mono">${due.length}</div><p class="meta">cards waiting across ${decks.filter(d => d.d && d.f.active !== false).length} decks</p><button id="sd">Start review</button>` : `<h2>All caught up for today!</h2><p class="meta">Nothing is due. Try cram mode, or add new cards.</p>`}</section>
  <section><input id="q" type="search" placeholder="Search all cards…"><div id="qr"></div><h3>Decks</h3><p class="meta">Tap a deck to add or import cards.</p>${decks.filter(d => d.f.active !== false).map(dk).join('') || '<p class="meta">No decks yet. Create your first class below.</p>'}${paused.length ? `<h3>Paused</h3>${paused.map(dk).join('')}` : ''}
  <div class="row"><input id="fn" placeholder="New class name"><button id="fa">Add</button></div></section></div>`;
  v.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { S.cur = b.dataset.d; render() });
  $('#q').oninput = () => {
    const t = $('#q').value.trim().toLowerCase();
    $('#qr').innerHTML = t.length < 2 ? '' : S.cards.filter(c => (c.front + ' ' + c.back + ' ' + (c.source || '')).toLowerCase().includes(t)).slice(0, 25).map(c => `<div class="card prob" data-f="${c.folder_id}"><b>${e(c.front)}</b><div>${e(c.back)}</div><small class="meta">${e(path(S.folders.find(f => f.id == c.folder_id)))}</small></div>`).join('') || '<p class="meta">No matches.</p>';
    $('#qr').querySelectorAll('[data-f]').forEach(d => d.onclick = () => { S.cur = d.dataset.f; render() });
  };
  if ($('#sd')) $('#sd').onclick = () => { S.deck = mkDeck(shuf(due.slice()), 'sr', 'flash'); S.tab = 'study'; render() };
  $('#fa').onclick = async () => { const name = $('#fn').value.trim(); if (!name) return; const { data, error } = await sb.from('folders').insert({ name }).select().single(); if (error) return alert('Could not add class: ' + error.message); S.folders.push(data); S.cur = data.id; render() };
}
function deckView(v) {
  const f = S.folders.find(x => x.id == S.cur);
  if (!f) { S.cur = ''; return render() }
  if (S.selFor != S.cur) { S.sel = new Set(); S.selMode = false; S.selFor = S.cur }
  const subs = S.folders.filter(x => x.parent_id == S.cur), cs = S.cards.filter(c => c.folder_id == S.cur), msg = t => $('#msg').textContent = t;
  v.innerHTML = `<button class="ghost" id="bk">← ${f.parent_id ? 'Back' : 'All decks'}</button><h2 style="margin-top:14px">${e(path(f))}</h2>${f.parent_id ? '' : `<button class="ghost" id="pz">${f.active === false ? 'Resume studying this deck' : 'Pause deck (hide from due)'}</button>`}
  <h3>${f.parent_id ? 'Sub-topics' : 'Units / topics'}</h3>${subs.map(x => { const ids = kids(x.id), n = S.cards.filter(c => ids.includes(c.folder_id)); return `<button class="unit" data-go="${x.id}"><b>${e(x.name)}</b><span class="mono meta">${n.filter(c => new Date(c.due) <= new Date()).length} due · ${n.length} cards</span></button>` }).join('') || '<p class="meta">No units yet. Add one (e.g. "Unit 1: Cells"), open it, and put your flashcards inside.</p>'}
  <div class="row"><input id="fn" placeholder="New unit / topic name"><button id="fa">Add unit</button></div>
  <h3>Add cards to “${e(f.name)}”</h3>
  <div class="card"><b>Manual</b><input id="cf" placeholder="Front (term or question)"><input id="cb" placeholder="Back (definition or answer)"><input id="cs" placeholder="Source tag (optional)"><button id="ca">Add card</button></div>
  <div class="card"><b>From text, photos or PDFs</b><textarea id="tx" rows="4" placeholder="Paste notes or a term: definition list…"></textarea><input type="file" id="fl" accept="application/pdf,image/*,text/plain" multiple><div class="row"><input id="nc" type="number" placeholder="Count: Auto" min="1" max="100" style="width:140px"><button id="ag">Generate cards</button></div></div>
  <p id="msg" class="meta"></p><h3>${cs.length} cards in this folder</h3><div class="row" style="flex-wrap:wrap"><button class="ghost" id="sm">${S.selMode ? 'Done selecting' : 'Select cards'}</button>${S.selMode ? '<button class="ghost" id="sa">Select all</button>' : ''}</div>${S.selMode ? `<div class="card"><b id="sc">${S.sel.size} selected</b><select id="mt2"><option value="">Move to…</option>${opts()}</select><div class="row"><button id="mvc">Move</button><button class="ghost danger" id="dc">Delete</button></div></div>` : ''}${cs.map(cardRow).join('')}<h3>Move</h3><select id="mv"><option value="">Top level (make it a class)</option>${S.folders.filter(x => !kids(f.id).includes(x.id)).map(x => `<option value="${x.id}" ${x.id == f.parent_id ? 'selected' : ''}>${e(path(x))}</option>`).join('')}</select><button class="ghost" id="mvb">Move here</button><h3>Danger zone</h3><button class="ghost danger" id="dl">Delete this ${f.parent_id ? 'unit' : 'class'}</button>`;
  $('#bk').onclick = () => { S.cur = f.parent_id || ''; render() };
  if ($('#pz')) $('#pz').onclick = async () => { const { error } = await sb.from('folders').update({ active: f.active === false }).eq('id', f.id); if (error) return alert('Could not update: ' + error.message + ' (run the SQL step to add the active column)'); load() };
  v.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { S.cur = b.dataset.go; render() });
  $('#sm').onclick = () => { S.selMode = !S.selMode; S.sel = new Set(); render() };
  if (S.selMode) {
    v.querySelectorAll('[data-c]').forEach(b => b.onchange = () => { b.checked ? S.sel.add(b.dataset.c) : S.sel.delete(b.dataset.c); $('#sc').textContent = S.sel.size + ' selected' });
    $('#sa').onclick = () => { cs.forEach(c => S.sel.add(c.id)); render() };
    $('#mvc').onclick = async () => { const dest = $('#mt2').value; if (!S.sel.size || !dest) return msg('Select cards and a destination.'); const { error } = await sb.from('cards').update({ folder_id: dest }).in('id', [...S.sel]); if (error) return msg(error.message); S.sel = new Set(); S.selMode = false; load() };
    $('#dc').onclick = async () => { if (!S.sel.size || !confirm(`Delete ${S.sel.size} cards?`)) return; const { error } = await sb.from('cards').delete().in('id', [...S.sel]); if (error) return msg(error.message); S.sel = new Set(); S.selMode = false; load() };
  }
  $('#mvb').onclick = async () => {
    const np = $('#mv').value || null;
    if (np == (f.parent_id || null)) return msg('Already there. Pick a different spot.');
    const { error } = await sb.from('folders').update({ parent_id: np }).eq('id', f.id);
    if (error) return msg(error.message); load();
  };
  $('#dl').onclick = async () => {
    const ids = kids(f.id), n = S.cards.filter(c => ids.includes(c.folder_id)).length;
    if (!confirm(`Delete "${f.name}", its ${ids.length - 1} units and ${n} cards? This can't be undone.`)) return;
    const { error } = await sb.from('folders').delete().eq('id', f.id); if (error) return msg(error.message);
    S.cur = f.parent_id || ''; load();
  };
  $('#fa').onclick = async () => { const name = $('#fn').value.trim(); if (!name) return; const { error } = await sb.from('folders').insert({ name, parent_id: S.cur }); if (error) return msg(error.message); load() };
  $('#ca').onclick = async () => { if (!$('#cf').value.trim() || !$('#cb').value.trim()) return msg('Fill in both the front and the back.'); const { error } = await sb.from('cards').insert({ folder_id: S.cur, front: $('#cf').value, back: $('#cb').value, source: $('#cs').value }); if (error) return msg(error.message); load() };
  v.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => { const c = S.cards.find(x => x.id == b.dataset.s); await sb.from('cards').update({ starred: !c.starred }).eq('id', c.id); load() });
  v.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { await sb.from('cards').delete().eq('id', b.dataset.d); load() });
  v.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { S.edit = b.dataset.e; render() });
  v.querySelectorAll('[data-cx]').forEach(b => b.onclick = () => { S.edit = null; render() });
  v.querySelectorAll('[data-sv]').forEach(b => b.onclick = async () => { await sb.from('cards').update({ front: $('#ef').value, back: $('#eb').value, source: $('#es').value }).eq('id', b.dataset.sv); S.edit = null; load() });
  $('#ag').onclick = async () => {
    const fs = [...$('#fl').files], tx = $('#tx').value.trim();
    if (!fs.length && !tx) return msg('Paste some text or choose files first.');
    msg('Reading and generating…');
    try {
      const parts = await Promise.all(fs.map(filePart)); if (tx) parts.unshift({ text: tx });
      if (parts.every(p => p.text !== undefined) && parts.map(p => p.text).join('').length < 40) throw Error('No readable text found. For scanned PDFs, upload page photos instead.');
      const n = +$('#nc').value;
      const out = await ai(`You are making flashcards from the materials below. ${n ? `Make about ${n} cards.` : 'Choose the number of cards yourself based on the content.'}
Rules: (1) If the text is already a list of terms and definitions (e.g. "term: definition", "term - definition", tables, glossaries), make exactly one card per pair, keeping the wording faithful. (2) Otherwise pick out the key points, definitions, formulas and facts, one idea per card, scaling the count to how much real content there is. (3) No duplicates, no filler. Keep answers concise.
Return ONE JSON array only: [{"front":"","back":""}].`, parts, true);
      const src = $('#cs').value || fs.map(z => z.name).join(', ') || 'Pasted text';
      const { error } = await sb.from('cards').insert(out.map(c => ({ front: c.front, back: c.back, folder_id: S.cur, source: src })));
      if (error) throw error; load();
    } catch (er) { msg(er.message) }
  };
}

views.study = v => {
  if (S.deck) return run(v);
  v.innerHTML = `<select id="sf"><option value="">All active decks</option>${opts(S.cur)}</select>
  <select id="sm"><option value="sr">Spaced repetition (due cards)</option><option value="cram">Cram / full deck</option></select>
  <select id="st"><option value="flash">Flashcards</option><option value="learn">Learn (multiple choice)</option><option value="write">Write</option></select>
  <select id="dr"><option value="fwd">Front → Back</option><option value="rev">Back → Front</option><option value="mix">Mixed directions</option></select>
  <select id="lg">${[['en-US', 'English'], ['es-ES', 'Spanish'], ['fr-FR', 'French'], ['de-DE', 'German'], ['it-IT', 'Italian'], ['pt-BR', 'Portuguese'], ['ja-JP', 'Japanese'], ['zh-CN', 'Chinese'], ['ko-KR', 'Korean']].map(([c, n]) => `<option value="${c}" ${c == (S.lang || 'en-US') ? 'selected' : ''}>Voice: ${n}</option>`).join('')}</select>
  <label><input type="checkbox" id="ar"> Read aloud</label> <label><input type="checkbox" id="sh"> Shuffle</label> <label><input type="checkbox" id="so"> Starred only</label><br><button id="go">Start</button><p id="msg"></p>`;
  $('#go').onclick = () => {
    const sel = $('#sf').value, ids = sel && kids(sel), mode = $('#sm').value;
    let d = S.cards.filter(c => ids ? ids.includes(c.folder_id) : top(c.folder_id)?.active !== false);
    if ($('#so').checked) d = d.filter(c => c.starred);
    if (mode == 'sr') d = d.filter(c => new Date(c.due) <= new Date());
    if ($('#sh').checked) shuf(d);
    if (!d.length) return $('#msg').textContent = 'No cards match.';
    S.lang = $('#lg').value; S.auto = $('#ar').checked; S.deck = mkDeck(d, mode, $('#st').value, $('#dr').value); render();
  };
};
function flip() { const D = S.deck; D.flip = !D.flip; $('#fc').classList.toggle('flipped', D.flip); document.querySelector('.rate').classList.toggle('on', D.flip); if (S.auto) speak(side(D, D.q[0])[D.flip ? 1 : 0]) }
function run(v) {
  const D = S.deck, c = D.q[0];
  if (!c) { v.innerHTML = `<div class="empty"><h2>Session complete</h2><p class="meta">${D.total} cards reviewed.</p>${D.last ? '<button class="ghost" id="undo">↶ Undo last</button> ' : ''}<button id="x">Back to decks</button></div>`; $('#x').onclick = () => { S.deck = null; S.tab = 'library'; render() }; if ($('#undo')) $('#undo').onclick = undo; return }
  const [Q, A, rev] = side(D, c);
  const bar = `<div class="bar"><i style="width:${100 * D.done / D.total}%"></i></div><p class="meta"><span class="mono">${D.done}/${D.total}</span> · ${D.mode == 'sr' ? 'spaced repetition' : 'cram'}${D.last ? ' <button class="ghost" id="undo" style="float:right;padding:3px 10px">↶ Undo <kbd>U</kbd></button>' : ''}</p>`;
  if (D.style == 'flash') {
    v.innerHTML = bar + `<div class="stage"><div class="flip enter" id="fc" tabindex="0" role="button" aria-label="Flip card"><div class="face front"><button class="ghost" data-say="q" style="position:absolute;top:10px;right:10px;padding:4px 10px">Listen</button><p class="prompt">${e(Q)}</p><span class="hint">tap to flip <kbd>Space</kbd></span></div><div class="face back"><button class="ghost" data-say="a" style="position:absolute;top:10px;right:10px;padding:4px 10px">Listen</button><p class="prompt">${e(A)}</p><small class="meta">${e(c.source || '')}</small></div></div></div>
    <div class="rate">${RT.map(([n, k], i) => `<button class="r-${k}" data-g="${i + 1}"><b>${n}</b><span class="mono">${D.mode == 'sr' ? FMT(sched(c, i + 1).interval) : '&nbsp;'}</span><kbd>${i + 1}</kbd></button>`).join('')}</div>
    <button class="ghost" id="star">${c.starred ? '★ Starred' : '☆ Star'} <kbd>S</kbd></button>`;
    $('#fc').onclick = flip; $('#fc').onkeydown = k => { if (k.key == 'Enter') flip() };
    v.querySelectorAll('[data-g]').forEach(b => b.onclick = () => grade(+b.dataset.g));
  } else if (D.style == 'learn') {
    D.o ??= shuf([A, ...shuf(S.cards.filter(x => x.id != c.id && (rev ? x.front : x.back) != A).map(x => rev ? x.front : x.back)).slice(0, 3)]);
    v.innerHTML = bar + `<div class="stage"><div class="solo enter"><button class="ghost" data-say="q" style="position:absolute;top:10px;right:10px;padding:4px 10px">Listen</button><p class="prompt">${e(Q)}</p></div></div>` + D.o.map((o, i) => `<button class="opt" data-i="${i}"><kbd>${i + 1}</kbd> ${e(o)}</button>`).join('');
    v.querySelectorAll('[data-i]').forEach(b => b.onclick = () => grade(D.o[b.dataset.i] == A ? 3 : 1));
  } else {
    v.innerHTML = bar + `<div class="stage"><div class="solo enter"><button class="ghost" data-say="q" style="position:absolute;top:10px;right:10px;padding:4px 10px">Listen</button><p class="prompt">${e(Q)}</p></div></div><input id="ans" placeholder="Type your answer, Enter to check"><p id="res"></p><button class="ghost" id="ov" hidden>I was right</button>`;
    const a = $('#ans'); a.focus();
    a.onkeydown = k => { if (k.key != 'Enter') return;
      if (!D.chk) { D.chk = { ok: a.value.trim().toLowerCase() == A.trim().toLowerCase() }; $('#res').innerHTML = (D.chk.ok ? '✓ ' : '✗ ') + 'Answer: ' + e(A); $('#ov').hidden = D.chk.ok }
      else grade(D.chk.ok ? 3 : 1) };
    $('#ov').onclick = () => grade(3);
  }
  v.querySelectorAll('[data-say]').forEach(b => b.onclick = ev => { ev.stopPropagation(); speak(b.dataset.say == 'q' ? Q : A) });
  if ($('#undo')) $('#undo').onclick = undo;
  if (S.auto) speak(Q);
  const st = $('#star'); if (st) st.onclick = () => toggleStar(c);
}
async function toggleStar(c) { c.starred = !c.starred; await sb.from('cards').update({ starred: c.starred }).eq('id', c.id); const b = $('#star'); if (b) b.innerHTML = c.starred ? '★ Starred <kbd>S</kbd>' : '☆ Star <kbd>S</kbd>' }
function grade(g) {
  const D = S.deck, c = D.q.shift(), ok = g > 1, before = { reps: c.reps, interval: c.interval, ease: c.ease, due: c.due };
  D.o = null; D.chk = null; D.flip = false;
  if (D.mode == 'sr') { const z = sched(c, g); Object.assign(c, z); c.due = new Date(Date.now() + (z.interval ? z.interval * 864e5 : 6e5)).toISOString(); sb.from('cards').update({ ease: c.ease, interval: c.interval, reps: c.reps, due: c.due }).eq('id', c.id).then(() => {}) }
  if (ok) D.done++; else D.q.push(c);
  D.last = { c, ok, before, p: Promise.resolve(sb.from('reviews').insert({ card_id: c.id, folder_id: c.folder_id, correct: ok }).select('id').single()) };
  render();
}
function undo() {
  const D = S.deck, L = D.last; if (!L) return; D.last = null;
  if (L.ok) D.done--; else D.q.pop();
  Object.assign(L.c, L.before); D.q.unshift(L.c); D.flip = false; D.o = null; D.chk = null;
  if (D.mode == 'sr') sb.from('cards').update(L.before).eq('id', L.c.id).then(() => {});
  L.p.then(r => r?.data && sb.from('reviews').delete().eq('id', r.data.id).then(() => {}));
  render();
}
addEventListener('keydown', k => {
  const D = S.deck; if (S.tab != 'study' || !D || k.target.tagName == 'INPUT') return;
  if (k.key.toLowerCase() == 'u' && D.last) return undo();
  if (!D.q[0]) return;
  if (D.style == 'flash') { if (k.key == ' ') { k.preventDefault(); flip() } else if (/^[1-4]$/.test(k.key) && D.flip) grade(+k.key); else if (k.key.toLowerCase() == 's') toggleStar(D.q[0]) }
  else if (D.style == 'learn' && /^[1-4]$/.test(k.key) && D.o?.[k.key - 1] !== undefined) grade(D.o[k.key - 1] == side(D, D.q[0])[1] ? 3 : 1);
});

views.math = v => {
  document.body.style.overflow = '';
  v.innerHTML = `<h3>Problem</h3><textarea id="mp" rows="3" placeholder="Type a problem, e.g. Solve 2x^2 - 5x + 3 = 0"></textarea>
  <div class="keys">${['²', '³', '√', '÷', '×', 'π', 'θ', '∞', '∫', '∑', '≤', '≥', '≠', 'sin(', 'cos(', 'tan(', 'd/dx', 'lim'].map(k => `<button class="ghost" data-k="${k}">${k}</button>`).join('')}</div>
  <h3>Or upload a PDF / photo of problems</h3><input type="file" id="mu" accept="application/pdf,image/*"><div id="pl"></div>
  <select id="mf"><option value="">Topic folder (for Insights)</option>${opts(S.cur)}</select>
  <h3>Variations</h3><div class="row"><select id="mt"><option>different numbers</option><option>edge cases</option><option>slightly harder steps</option></select><button id="gv">Generate 5</button></div><pre id="vo"></pre>
  <h3>Scratchpad</h3><div id="pad"><div class="row" style="flex-wrap:wrap"><button class="ghost" id="fs">⛶ Fullscreen</button><button class="ghost" id="cl">Clear</button><button id="ck">Check my work</button><button class="ghost" id="ht">💡 Hint</button><button class="ghost" id="nx">Next problem</button></div><div id="ptxt" class="meta"></div><canvas id="cv" height="300"></canvas><label class="meta"><input type="checkbox" id="sv"> Save a copy to Photos first</label><pre id="fb"></pre></div>
  <p class="meta">Your drawing stays until you tap Next problem, then it's erased. It's never stored.</p>`;
  const mp = $('#mp');
  v.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { mp.setRangeText(b.dataset.k, mp.selectionStart, mp.selectionEnd, 'end'); mp.focus() });
  $('#mu').onchange = async ev => {
    const f = ev.target.files[0]; if (!f) return; $('#pl').textContent = 'Reading problems…';
    try {
      const parts = f.type == 'application/pdf' ? await pdfPages(f) : [await shrink(f)];
      const ps = await ai('Transcribe every distinct math problem on these pages, one string each, in plain text (use ^ for powers, sqrt(x), fractions as (a)/(b); no LaTeX). Return ONE JSON array of strings.', parts, true);
      $('#pl').innerHTML = '<p class="meta">Tap a problem to load it.</p>' + ps.map((p, i) => `<div class="card prob" data-p="${i}">${e(p)}</div>`).join('');
      $('#pl').querySelectorAll('[data-p]').forEach(d => d.onclick = () => { mp.value = ps[d.dataset.p]; scrollTo({ top: 0, behavior: 'smooth' }) });
    } catch (er) { $('#pl').textContent = er.message }
  };
  $('#gv').onclick = async () => {
    if (!mp.value.trim()) return $('#vo').textContent = 'Type or load a problem first.';
    $('#vo').textContent = 'Thinking…';
    try { $('#vo').textContent = await ai(`Generate 5 new problems based on this sample, varying by: ${$('#mt').value}. Plain text only (no LaTeX). Problems first, then an answer key.\n\nSample problem: ${mp.value}`, [], false, true) } catch (er) { $('#vo').textContent = er.message }
  };
  const cv = $('#cv'), x = cv.getContext('2d'), pad = $('#pad');
  let hints = 0;
  const ink = () => { x.lineWidth = 3; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#1C1B22'; x.fillStyle = '#fff' };
  const fit = (w, h) => { const t = document.createElement('canvas'); t.width = cv.width; t.height = cv.height; t.getContext('2d').drawImage(cv, 0, 0); cv.width = w; cv.height = h; ink(); x.fillRect(0, 0, w, h); x.drawImage(t, 0, 0) };
  cv.width = cv.clientWidth; ink(); x.fillRect(0, 0, cv.width, cv.height);
  const full = on => { pad.classList.toggle('full', on); document.body.style.overflow = on ? 'hidden' : ''; $('#fs').textContent = on ? '✕ Exit fullscreen' : '⛶ Fullscreen'; $('#ptxt').textContent = on ? mp.value : ''; requestAnimationFrame(() => fit(cv.clientWidth, on ? cv.clientHeight : 300)) };
  $('#fs').onclick = () => full(!pad.classList.contains('full'));
  let d = false; const pos = p => { const r = cv.getBoundingClientRect(); return [p.clientX - r.left, p.clientY - r.top] };
  cv.onpointerdown = p => { d = true; x.beginPath(); x.moveTo(...pos(p)) };
  cv.onpointermove = p => { if (d) { x.lineWidth = p.pressure ? 1 + p.pressure * 5 : 3; x.lineTo(...pos(p)); x.stroke() } };
  cv.onpointerup = cv.onpointerleave = () => d = false;
  $('#cl').onclick = () => x.fillRect(0, 0, cv.width, cv.height);
  $('#nx').onclick = () => { x.fillRect(0, 0, cv.width, cv.height); $('#fb').textContent = ''; $('#ptxt').textContent = ''; mp.value = ''; $('#vo').textContent = ''; hints = 0 };
  $('#ht').onclick = async () => {
    $('#fb').textContent = 'Thinking of a hint…'; hints++;
    try {
      const img = { inline_data: { mime_type: 'image/png', data: cv.toDataURL('image/png').split(',')[1] } }, prob = mp.value.trim();
      const t = await ai(`You are a math tutor giving HINT number ${hints} only. ${prob ? `Problem: ${prob}` : 'No problem was typed: read it from the image if written there.'} The image is the student's work so far (it may be blank). Give ONE short hint pointing to the next step or concept. Do NOT solve the problem, do NOT state the final answer or the next full line of work. If their last step has an error, say where to look without giving the correction. Later hints may be slightly more specific than earlier ones but must never reveal the answer. Plain text, no LaTeX.`, [img], false, true);
      $('#fb').textContent = '💡 ' + t;
    } catch (er) { $('#fb').textContent = er.message }
  };
  $('#ck').onclick = async () => {
    $('#fb').textContent = 'Checking…';
    let url = cv.toDataURL('image/png'); const prob = mp.value.trim();
    try {
      if ($('#sv').checked) await savePng(await (await fetch(url)).blob());
      const img = { inline_data: { mime_type: 'image/png', data: url.split(',')[1] } };
      const r = await ai(`The image is a student's handwritten solution. ${prob ? `The problem is: ${prob}` : 'No problem was typed: read it from the image if written there, otherwise say you cannot tell.'}\nCheck each step. Plain text only, no LaTeX. Return JSON {"correct":boolean,"feedback":"step-by-step feedback pointing out the first error and how to fix it"}.`, [img], true, true);
      $('#fb').textContent = (r.correct ? '✓ ' : '✗ ') + r.feedback;
      sb.from('reviews').insert({ folder_id: $('#mf').value || null, correct: r.correct }).then(() => {});
    } catch (er) { $('#fb').textContent = er.message }
    finally { url = null }
  };
};
async function savePng(blob) {
  const f = new File([blob], 'work.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return } catch { } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = 'work.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

views.heatmap = async v => {
  v.textContent = 'Loading…';
  const { data: r } = await sb.from('reviews').select('folder_id,correct').gte('at', new Date(Date.now() - 30 * 864e5).toISOString());
  const st = {}; (r || []).forEach(z => { const s = st[z.folder_id] ??= { n: 0, ok: 0 }; s.n++; s.ok += +z.correct });
  const rows = S.folders.map(f => ({ name: path(f), n: st[f.id]?.n || 0, acc: st[f.id] ? st[f.id].ok / st[f.id].n : null }));
  const weak = rows.filter(z => z.n >= 3).sort((a, b) => a.acc - b.acc).slice(0, 5);
  v.innerHTML = `<h3>Mastery (last 30 days)</h3><div class="grid">${rows.map(z => `<div class="cell" style="background:${z.acc == null ? 'var(--line);color:var(--ink)' : `hsl(${z.acc * 120},32%,38%)`}">${e(z.name)}<br><b>${z.acc == null ? '–' : Math.round(z.acc * 100) + '%'}</b> (${z.n})</div>`).join('')}</div>
  <h3>Weakest topics</h3>${weak.map(z => `<div class="card">${e(z.name)} — ${Math.round(z.acc * 100)}%</div>`).join('') || '<p>Need ≥3 reviews per topic.</p>'}
  <button id="an">AI analysis</button><pre id="ao"></pre>`;
  $('#an').onclick = async () => { $('#ao').textContent = 'Thinking…'; try { $('#ao').textContent = await ai(`Student accuracy by topic (last 30 days): ${JSON.stringify(rows.filter(z => z.n))}. Diagnose weak areas and give a concise 1-week study plan.`) } catch (er) { $('#ao').textContent = er.message } };
};

views.exam = v => {
  if (S.ex) return exam(v);
  v.innerHTML = `<h3>Content to cover</h3>${S.folders.map(f => `<label class="card row"><input type="checkbox" data-f="${f.id}" ${S.cur && kids(S.cur).includes(f.id) ? 'checked' : ''}> ${e(path(f))}</label>`).join('') || '<p class="muted">Add folders and cards first.</p>'}
  <h3>Focus (optional)</h3><textarea id="xp" rows="2" placeholder="Subject, key topics or concepts, e.g. 'cell respiration, enzyme kinetics'"></textarea>
  <div class="row"><input id="xn" type="number" min="1" max="100" placeholder="Count: Auto"><select id="xd"><option>mixed difficulty</option><option>easier</option><option>harder</option></select></div>
  <div class="row"><label><input type="checkbox" id="xt"> Timed</label><input id="xm" type="number" value="30" style="width:80px"><small class="muted">minutes</small></div>
  <div class="row"><button id="xg">Mock final exam</button><button class="ghost" id="xq">Practice questions</button></div><p id="msg"></p>`;
  const make = async mode => {
    const ids = [...v.querySelectorAll('[data-f]:checked')].map(b => b.dataset.f), fo = $('#xp').value.trim();
    const src = S.cards.filter(c => ids.includes(c.folder_id)).map(c => `[${path(S.folders.find(f => f.id == c.folder_id))}] ${c.front} — ${c.back}`).join('\n').slice(0, 30000);
    if (!src && !fo) return $('#msg').textContent = 'Pick folders with cards, or type a subject/topics.';
    const n = +$('#xn').value; $('#msg').textContent = 'Writing questions…';
    try {
      const qs = await ai(`Write ${mode == 'mock' ? 'a mock final exam covering all the content evenly' : 'practice questions'} (${$('#xd').value}). ${n ? `Exactly ${n} questions.` : 'Choose the count from the amount of content.'} ${fo ? `Focus on: ${fo}.` : ''} ${src ? `Base questions on this course content:\n${src}` : 'Use your own knowledge of the subject.'}
Mix multiple choice (4 options) and short answer. Return ONE JSON array: [{"type":"mc" or "short","q":"","options":["","","",""],"answer":<0-3 index for mc, model answer text for short>,"explanation":"","topic":"<the folder path in brackets if given, else a topic name>"}]`, [], true);
      S.ex = { qs, a: [], res: null, end: $('#xt').checked ? Date.now() + 6e4 * (+$('#xm').value || 30) : 0 }; render();
    } catch (er) { $('#msg').textContent = er.message }
  };
  $('#xg').onclick = () => make('mock'); $('#xq').onclick = () => make('practice');
};
function exam(v) {
  const X = S.ex; clearInterval(X.tm);
  const body = X.qs.map((q, i) => `<div class="card"><b>${i + 1}. ${e(q.q)}</b>${q.type == 'mc' ? q.options.map((o, j) => `<label style="display:block;margin:6px 0"><input type="radio" name="q${i}" value="${j}" ${X.a[i] == j ? 'checked' : ''} ${X.res ? 'disabled' : ''}> ${e(o)}</label>`).join('') : `<textarea data-q="${i}" rows="2" ${X.res ? 'disabled' : ''}>${e(X.a[i] || '')}</textarea>`}${X.res ? `<p>${X.res[i].ok ? '✅' : '❌'} ${e(X.res[i].fb)}</p>` : ''}</div>`).join('');
  let top = '';
  if (X.res) {
    const sc = X.res.filter(r => r.ok).length, by = {};
    X.qs.forEach((q, i) => { const b = by[q.topic || 'General'] ??= [0, 0]; b[1]++; b[0] += +X.res[i].ok });
    top = `<div class="big">${sc}/${X.qs.length}<small>${Math.round(100 * sc / X.qs.length)}%</small></div><h3>By topic</h3>${Object.entries(by).map(([t, [a, b]]) => `<div class="card">${e(t)} — ${a}/${b}</div>`).join('')}`;
  } else if (X.end) top = '<p class="muted">Time left: <b id="tm"></b></p>';
  v.innerHTML = top + body + (X.res ? '<button id="nx">New exam</button>' : '<button id="sb">Submit</button>');
  v.oninput = ev => { const t = ev.target; if (t.name?.startsWith('q')) X.a[+t.name.slice(1)] = t.value; else if (t.dataset.q) X.a[+t.dataset.q] = t.value };
  if (X.res) return $('#nx').onclick = () => { S.ex = null; render() };
  $('#sb').onclick = () => submitExam(v);
  if (X.end) X.tm = setInterval(() => { const t = $('#tm'); if (!t) return clearInterval(X.tm); const sec = Math.max(0, Math.round((X.end - Date.now()) / 1e3)); t.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; if (!sec) submitExam(v) }, 1000);
}
async function submitExam(v) {
  const X = S.ex; clearInterval(X.tm); $('#sb').textContent = 'Grading…';
  const res = X.qs.map((q, i) => q.type == 'mc' ? { ok: X.a[i] == q.answer, fb: `Answer: ${q.options[q.answer]}. ${q.explanation || ''}` } : null);
  const sh = X.qs.map((q, i) => q.type == 'mc' ? null : { i, q: q.q, model: q.answer, student: X.a[i] || '' }).filter(Boolean);
  if (sh.length) try {
    const g = await ai(`Grade each student answer against the model answer. Accept equivalent wording; mark correct only if essentially right. Return a JSON array in the same order: [{"correct":boolean,"feedback":"1-2 sentences"}].\n${JSON.stringify(sh)}`, [], true);
    sh.forEach((z, k) => res[z.i] = { ok: !!g[k]?.correct, fb: `${g[k]?.feedback || ''} Model answer: ${X.qs[z.i].answer}` });
  } catch { sh.forEach(z => res[z.i] = { ok: false, fb: 'Could not auto-grade. Model answer: ' + X.qs[z.i].answer }) }
  X.res = res;
  sb.from('reviews').insert(X.qs.map((q, i) => ({ folder_id: S.folders.find(f => path(f) == q.topic)?.id || null, correct: res[i].ok }))).then(() => {});
  render();
}

function login() {
  app.innerHTML = `<main><h2 style="font:500 30px var(--serif);margin-top:64px">Welcome back</h2><input id="em" type="email" placeholder="Email" autocomplete="email"><input id="pw" type="password" placeholder="Password" autocomplete="current-password"><div class="row"><button id="si">Sign in</button><button class="ghost" id="su">Create account</button></div><p id="msg" class="meta"></p></main>`;
  const go = async up => {
    const c = { email: $('#em').value.trim(), password: $('#pw').value };
    const { error } = up ? await sb.auth.signUp(c) : await sb.auth.signInWithPassword(c);
    if (error) $('#msg').textContent = error.message;
  };
  $('#si').onclick = () => go(false); $('#su').onclick = () => go(true);
  $('#pw').onkeydown = k => { if (k.key == 'Enter') go(false) };
}
sb.auth.onAuthStateChange((_, s) => { S.in = !!s; if (!s) login(); else if (!S.loaded) load() });
addEventListener('visibilitychange', () => { if (!document.hidden && S.in && S.tab == 'library' && !S.edit) load() });

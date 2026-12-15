import { createClient } from '@supabase/supabase-js';
import * as pdfjs from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;
const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
const $ = s => document.querySelector(s), app = $('#app'), views = {};
let S = { folders: [], cards: [], cur: '', tab: 'library', deck: null };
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
async function ai(prompt, parts = [], json) {
  const r = await fetch('/api/gemini', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, parts, json }) }).then(r => r.json());
  if (r.error) throw Error(r.error);
  return json ? JSON.parse(r.text) : r.text;
}

async function load() {
  const [{ data: f }, { data: c }] = await Promise.all([sb.from('folders').select('*').order('name'), sb.from('cards').select('*')]);
  S.folders = f || []; S.cards = c || []; render();
}
const IC = { library: '<path d="M5 4h5v16H5zM14 4h5v16h-5z"/>', study: '<rect x="3" y="6" width="18" height="12" rx="3"/>', exam: '<path d="M6 3h9l3 3v15H6z"/><path d="M9 12h6M9 16h6"/>', math: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>', heatmap: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>' };
const TT = { library: 'Library', study: 'Study', exam: 'Exam', math: 'Math', heatmap: 'Insights' };
function render() {
  const due = S.cards.filter(c => new Date(c.due) <= new Date()).length;
  app.innerHTML = `<header><small>${due} cards due today</small><h1>${TT[S.tab]}</h1></header><main id="v"></main><nav>${Object.keys(TT).map(t => `<button class="${S.tab == t ? 'on' : ''}" data-t="${t}"><svg viewBox="0 0 24 24" width="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">${IC[t]}</svg>${TT[t]}</button>`).join('')}</nav>`;
  app.querySelectorAll('nav button').forEach(b => b.onclick = () => { S.tab = b.dataset.t; S.deck = null; render() });
  views[S.tab]($('#v'));
}

const cardRow = c => S.edit == c.id ? `<div class="card"><input id="ef" value="${e(c.front)}"><input id="eb" value="${e(c.back)}"><input id="es" value="${e(c.source || '')}" placeholder="Source"><div class="row"><button data-sv="${c.id}">Save</button><button class="ghost" data-cx>Cancel</button></div></div>`
  : `<div class="card"><b>${e(c.front)}</b><div>${e(c.back)}</div><small>${e(c.source || '')}</small><div class="row"><button class="ghost" data-s="${c.id}">${c.starred ? '★' : '☆'}</button><button class="ghost" data-e="${c.id}">Edit</button><button class="ghost" data-d="${c.id}">Delete</button></div></div>`;
views.library = v => {
  const cs = S.cards.filter(c => c.folder_id == S.cur);
  v.innerHTML = `<h3>Folders</h3><div class="row"><input id="fn" placeholder="Class or topic name"><select id="fp"><option value="">(top-level class)</option>${opts()}</select><button id="fa">Add</button></div>
  <select id="fs"><option value="">Select folder…</option>${opts(S.cur)}</select>
  ${S.cur ? `<h3>Add card</h3><input id="cf" placeholder="Front"><input id="cb" placeholder="Back"><input id="cs" placeholder="Source tag (e.g. Lecture 4, Ch.3)"><button id="ca">Add card</button>
  <h3>AI import (PDF / image / text)</h3><input type="file" id="fl" accept="application/pdf,image/*,text/plain" multiple><div class="row"><input id="nc" type="number" placeholder="Auto" min="1" max="100" style="width:90px"><button id="ag">Generate cards</button></div><p id="msg"></p>
  <h3>${cs.length} cards</h3>${cs.map(cardRow).join('')}` : ''}`;
  $('#fs').onchange = x => { S.cur = x.target.value; render() };
  $('#fa').onclick = async () => { const name = $('#fn').value.trim(); if (!name) return; await sb.from('folders').insert({ name, parent_id: $('#fp').value || null }); load() };
  if (!S.cur) return;
  $('#ca').onclick = async () => { await sb.from('cards').insert({ folder_id: S.cur, front: $('#cf').value, back: $('#cb').value, source: $('#cs').value }); load() };
  v.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => { const c = S.cards.find(x => x.id == b.dataset.s); await sb.from('cards').update({ starred: !c.starred }).eq('id', c.id); load() });
  v.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { await sb.from('cards').delete().eq('id', b.dataset.d); load() });
  v.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { S.edit = b.dataset.e; render() });
  v.querySelectorAll('[data-cx]').forEach(b => b.onclick = () => { S.edit = null; render() });
  v.querySelectorAll('[data-sv]').forEach(b => b.onclick = async () => { await sb.from('cards').update({ front: $('#ef').value, back: $('#eb').value, source: $('#es').value }).eq('id', b.dataset.sv); S.edit = null; load() });
  $('#ag').onclick = async () => {
    const fs = [...$('#fl').files]; if (!fs.length) return;
    $('#msg').textContent = 'Generating…';
    try {
      const parts = await Promise.all(fs.map(filePart));
      if (parts.every(p => p.text !== undefined) && parts.map(p => p.text).join('').length < 80) throw Error('No text found. For scanned PDFs, upload page photos instead.');
      const n = +$('#nc').value;
      const out = await ai(`You are making flashcards from the materials below. ${n ? `Make about ${n} cards.` : 'Choose the number of cards yourself based on the content.'}
Rules: (1) If the text is already a list of terms and definitions (e.g. "term: definition", "term - definition", tables, glossaries), make exactly one card per pair, keeping the wording faithful. (2) Otherwise pick out the key points, definitions, formulas and facts, one idea per card, scaling the count to how much real content there is (a short page gets few cards, a long chapter gets many). (3) No duplicates, no filler. Keep answers concise.
Return ONE JSON array only: [{"front":"","back":""}].`, parts, true);
      const src = $('#cs').value || fs.map(f => f.name).join(', ');
      await sb.from('cards').insert(out.map(c => ({ ...c, folder_id: S.cur, source: src }))); load();
    } catch (err) { $('#msg').textContent = err.message }
  };
};

views.study = v => {
  if (S.deck) return run(v);
  v.innerHTML = `<select id="sf">${opts(S.cur)}</select>
  <select id="sm"><option value="sr">Spaced repetition (due cards)</option><option value="cram">Cram / full deck</option></select>
  <select id="st"><option value="flash">Flashcards</option><option value="learn">Learn (multiple choice)</option><option value="write">Write</option></select>
  <label><input type="checkbox" id="sh"> Shuffle</label> <label><input type="checkbox" id="so"> Starred only</label><br><button id="go">Start</button><p id="msg"></p>`;
  $('#go').onclick = () => {
    const ids = kids($('#sf').value), mode = $('#sm').value;
    let d = S.cards.filter(c => ids.includes(c.folder_id));
    if ($('#so').checked) d = d.filter(c => c.starred);
    if (mode == 'sr') d = d.filter(c => new Date(c.due) <= new Date());
    if ($('#sh').checked) shuf(d);
    if (!d.length) return $('#msg').textContent = 'No cards match.';
    S.deck = { q: d, mode, style: $('#st').value, flip: false, o: null, chk: null }; render();
  };
};
function run(v) {
  const D = S.deck, c = D.q[0];
  if (!c) { v.innerHTML = '<h3>Done 🎉</h3><button id="x">Back</button>'; $('#x').onclick = () => { S.deck = null; render() }; return }
  const head = `<small>${D.q.length} left · ${D.mode}${D.style == 'flash' ? ' · Space flip, 1 missed, 2 got it, S star' : ''}</small>`;
  if (D.style == 'flash') {
    v.innerHTML = head + `<div class="big" id="fc">${e(D.flip ? c.back : c.front)}<small>${e(c.source || '')}</small></div><button id="star">${c.starred ? '★' : '☆'}</button> <button id="m">Missed (1)</button> <button id="g">Got it (2)</button>`;
    $('#fc').onclick = () => { D.flip = !D.flip; render() };
    $('#m').onclick = () => answer(false); $('#g').onclick = () => answer(true);
  } else if (D.style == 'learn') {
    D.o ??= shuf([c.back, ...shuf(S.cards.filter(x => x.id != c.id && x.back != c.back).map(x => x.back)).slice(0, 3)]);
    v.innerHTML = head + `<div class="big">${e(c.front)}</div>` + D.o.map((o, i) => `<button class="ghost" style="width:100%;text-align:left" data-i="${i}">${i + 1}. ${e(o)}</button>`).join('');
    v.querySelectorAll('[data-i]').forEach(b => b.onclick = () => answer(D.o[b.dataset.i] == c.back));
  } else {
    v.innerHTML = head + `<div class="big">${e(c.front)}</div><input id="ans" placeholder="Type answer, Enter to check"><p id="res"></p><button id="ov" hidden>I was right</button>`;
    const a = $('#ans'); a.focus();
    a.onkeydown = k => { if (k.key != 'Enter') return;
      if (!D.chk) { D.chk = { ok: a.value.trim().toLowerCase() == c.back.trim().toLowerCase() }; $('#res').innerHTML = (D.chk.ok ? '✅ ' : '❌ ') + 'Answer: ' + e(c.back); $('#ov').hidden = D.chk.ok; }
      else answer(D.chk.ok) };
    $('#ov').onclick = () => answer(true);
  }
  const st = $('#star'); if (st) st.onclick = () => toggleStar(c);
}
async function toggleStar(c) { c.starred = !c.starred; await sb.from('cards').update({ starred: c.starred }).eq('id', c.id); render() }
function answer(ok) {
  const D = S.deck, c = D.q.shift(); D.flip = false; D.o = null; D.chk = null;
  if (D.mode == 'sr') {
    if (ok) { c.reps++; c.interval = c.reps == 1 ? 1 : c.reps == 2 ? 3 : Math.round(c.interval * c.ease); c.ease += .05 }
    else { c.reps = 0; c.interval = 0; c.ease = Math.max(1.3, c.ease - .2) }
    c.due = new Date(Date.now() + (c.interval ? c.interval * 864e5 : 6e5)).toISOString();
    sb.from('cards').update({ ease: c.ease, interval: c.interval, reps: c.reps, due: c.due }).eq('id', c.id).then(() => {});
  }
  if (!ok) D.q.push(c);
  sb.from('reviews').insert({ card_id: c.id, folder_id: c.folder_id, correct: ok }).then(() => {});
  render();
}
addEventListener('keydown', k => {
  const D = S.deck; if (S.tab != 'study' || !D || k.target.tagName == 'INPUT') return;
  if (D.style == 'flash') {
    if (k.key == ' ') { k.preventDefault(); D.flip = !D.flip; render() }
    else if (k.key == '1') answer(false); else if (k.key == '2') answer(true);
    else if (k.key.toLowerCase() == 's') toggleStar(D.q[0]);
  } else if (D.style == 'learn' && /^[1-4]$/.test(k.key) && D.o?.[k.key - 1] !== undefined) answer(D.o[k.key - 1] == D.q[0].back);
});

views.math = v => {
  v.innerHTML = `<select id="mf"><option value="">Topic folder (for heatmap)</option>${opts(S.cur)}</select>
  <textarea id="mp" rows="3" placeholder="Paste a sample problem"></textarea>
  <select id="mt"><option>different numbers</option><option>edge cases</option><option>slightly harder steps</option></select>
  <button id="gv">Generate 5 variations</button><pre id="vo"></pre>
  <h3>Scratchpad</h3><canvas id="cv" height="300"></canvas><div class="row"><button id="cl">Clear</button><button id="ck">Check my work</button></div><label class="muted"><input type="checkbox" id="sv"> Save a copy to Photos first</label><p class="muted">Your drawing is erased right after grading and never stored.</p><pre id="fb"></pre>`;
  const cv = $('#cv'); cv.width = cv.clientWidth; const x = cv.getContext('2d'); x.lineWidth = 3; x.lineCap = 'round'; x.strokeStyle = '#000'; x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, 300);
  let d = false; const pos = p => { const r = cv.getBoundingClientRect(); return [p.clientX - r.left, p.clientY - r.top] };
  cv.onpointerdown = p => { d = true; x.beginPath(); x.moveTo(...pos(p)) };
  cv.onpointermove = p => { if (d) { x.lineWidth = p.pressure ? 1 + p.pressure * 5 : 3; x.lineTo(...pos(p)); x.stroke() } };
  cv.onpointerup = cv.onpointerleave = () => d = false;
  $('#cl').onclick = () => { x.fillRect(0, 0, cv.width, 300) };
  $('#gv').onclick = async () => { $('#vo').textContent = 'Thinking…'; try { $('#vo').textContent = await ai(`Generate 5 new problems based on this sample, varying by: ${$('#mt').value}. Give problems only, then an answer key at the end.\n\n${$('#mp').value}`) } catch (er) { $('#vo').textContent = er.message } };
  $('#ck').onclick = async () => {
    $('#fb').textContent = 'Checking…';
    let url = cv.toDataURL('image/png');
    try {
      if ($('#sv').checked) await savePng(await (await fetch(url)).blob());
      const img = { inline_data: { mime_type: 'image/png', data: url.split(',')[1] } };
      const r = await ai(`The image is a student's handwritten solution to: "${$('#mp').value}". Check each step. Return JSON {"correct":boolean,"feedback":"step-by-step feedback pointing out the first error and how to fix it"}.`, [img], true);
      $('#fb').textContent = (r.correct ? '✅ ' : '❌ ') + r.feedback;
      sb.from('reviews').insert({ folder_id: $('#mf').value || null, correct: r.correct }).then(() => {});
    } catch (er) { $('#fb').textContent = er.message }
    finally { url = null; x.fillRect(0, 0, cv.width, 300) }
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
  v.innerHTML = `<h3>Mastery (last 30 days)</h3><div class="grid">${rows.map(z => `<div class="cell" style="background:${z.acc == null ? '#d9d3ec' : `hsl(${z.acc * 120},65%,35%)`}">${e(z.name)}<br><b>${z.acc == null ? '–' : Math.round(z.acc * 100) + '%'}</b> (${z.n})</div>`).join('')}</div>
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
  app.innerHTML = '<main><h3>Sign in</h3><input id="em" type="email" placeholder="Email"><button id="ml">Send magic link</button><p id="msg"></p></main>';
  $('#ml').onclick = async () => { const { error } = await sb.auth.signInWithOtp({ email: $('#em').value, options: { emailRedirectTo: location.origin } }); $('#msg').textContent = error ? error.message : 'Check your email.' };
}
sb.auth.onAuthStateChange((_, s) => s ? load() : login());

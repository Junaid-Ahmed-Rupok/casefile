// CASEFILE — Evidence Laboratory: cards, filters, search, detail view, zoom and compare.
import { esc, icon, rich, plain, catChip, tagChip, tagger, bindTaggers, CATEGORIES, openModal, announce, $$ } from './navigation.js';
import { formatElapsed } from './game-engine.js';

const FILTERS = [['all', 'All'], ...Object.entries(CATEGORIES).map(([k, v]) => [k, v.label]), ['statements', 'Statements']];
let view = { filter: 'all', query: '', sort: 'id' };

export function renderTranscript(engine, ev) {
  const d = engine.run.difficulty;
  let html = `<div class="transcript">${rich(engine.t(ev.transcript), d)}</div>`;
  if (ev.rows) {
    const rows = engine.visibleRows(ev);
    const code = v => (d === 'hard' && ev.codes && ev.codes[v]) ? ev.codes[v] : v;
    html += `<div class="table-wrap" style="margin-top:.75rem"><table class="rec"><thead><tr>${ev.columns.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r => `<tr class="${r.level === 'key' ? 'key' : 'routine'}"><td>${esc(r.t)}</td><td>${esc(code(r.point))}</td><td>${esc(r.cred)}</td><td>${esc(r.who)}</td><td>${esc(code(r.ev))}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted" style="font-size:.8rem;margin-top:.4rem">${rows.length} rows shown.</p>`;
  }
  return html;
}

function attachZoom(box) {
  const img = box.querySelector('img');
  let s = 1, x = 0, y = 0, drag = null;
  const pts = new Map();
  let pinch = null;
  const apply = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${s})`; };
  const clamp = () => { const w = box.clientWidth, h = box.clientHeight; x = Math.min(0, Math.max(w - w * s, x)); y = Math.min(0, Math.max(h - h * s, y)); };
  const zoomAt = (ns, cx, cy) => { ns = Math.max(1, Math.min(4, ns)); x = cx - (cx - x) * (ns / s); y = cy - (cy - y) * (ns / s); s = ns; clamp(); apply(); };
  box.addEventListener('wheel', e => { e.preventDefault(); const r = box.getBoundingClientRect(); zoomAt(s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  box.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    try { box.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s }; } else drag = { px: e.clientX, py: e.clientY, x, y };
  });
  box.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; const r = box.getBoundingClientRect(); zoomAt(pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); }
    else if (drag) { x = drag.x + e.clientX - drag.px; y = drag.y + e.clientY - drag.py; clamp(); apply(); }
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) drag = null; };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.querySelector('[data-z="in"]').addEventListener('click', () => zoomAt(s * 1.4, box.clientWidth / 2, box.clientHeight / 2));
  box.querySelector('[data-z="out"]').addEventListener('click', () => zoomAt(s / 1.4, box.clientWidth / 2, box.clientHeight / 2));
  box.querySelector('[data-z="reset"]').addEventListener('click', () => { s = 1; x = 0; y = 0; apply(); });
  box.addEventListener('keydown', e => {
    if (e.key === '+' || e.key === '=') zoomAt(s * 1.25, box.clientWidth / 2, box.clientHeight / 2);
    else if (e.key === '-') zoomAt(s / 1.25, box.clientWidth / 2, box.clientHeight / 2);
    else if (e.key.startsWith('Arrow') && s > 1) { e.preventDefault(); const d = 40; if (e.key === 'ArrowLeft') x += d; if (e.key === 'ArrowRight') x -= d; if (e.key === 'ArrowUp') y += d; if (e.key === 'ArrowDown') y -= d; clamp(); apply(); }
  });
}

function itemCard(engine, id) {
  const isSt = engine.isStatement(id);
  if (isSt) {
    const st = engine.data.statements[id];
    const p = engine.data.people[st.subject];
    return `<button type="button" class="ev-card" data-open-stmt="${id}" data-key="card-${id}" aria-label="Statement by ${esc(p.name)}: ${esc(engine.t(st.summary || st.text))}">
      <div class="ev-body"><div class="ev-id"><span>${esc(p.name)}</span>${st.revised ? '<span class="chip red">Revised</span>' : ''}</div>
      <div class="ev-title" style="font-family:var(--font-display);font-size:1.15rem;font-style:italic">“${esc(engine.t(st.text))}”</div>
      <div class="ev-meta">${catChip('testimonial')}${tagChip(engine.run.tags[id])}</div></div></button>`;
  }
  const ev = engine.data.evidence[id];
  const isNew = !engine.run.seen[id];
  return `<button type="button" class="ev-card ${isNew ? 'is-new' : ''}" data-id="${id}" data-key="card-${id}" aria-label="${id}, ${esc(ev.title)}${isNew ? ', new' : ''}">
    <div class="ev-thumb"><img src="${esc(ev.visual)}" alt="" loading="lazy"></div>
    <div class="ev-body"><div class="ev-id"><span>${id}</span>${isNew ? '<span class="chip doubtful">New</span>' : ''}</div><div class="ev-title">${esc(ev.title)}</div>
    <div class="ev-meta">${catChip(ev.category)}${tagChip(engine.run.tags[id])}</div></div></button>`;
}

export const evidence = {
  live: ['discover', 'tag', 'statement', 'examine'],
  init(app) {},
  render(el, app) {
    const e = app.engine;
    const open = e.run.ui.evidenceOpen;
    if (open && e.run.discovered[open]) return this.renderDetail(el, app, open);
    const known = e.knownEvidence();
    const q = view.query.trim().toLowerCase();
    let items;
    if (view.filter === 'statements') items = e.knownStatements();
    else items = known.filter(id => view.filter === 'all' || e.data.evidence[id].category === view.filter);
    if (q) items = items.filter(id => {
      const ev = e.data.evidence[id];
      const txt = ev ? `${id} ${ev.title} ${ev.summary} ${plain(e.t(ev.transcript))}` : `${e.t(e.data.statements[id].text)} ${e.data.people[e.data.statements[id].subject].name}`;
      return txt.toLowerCase().includes(q);
    });
    if (view.sort === 'time') items.sort((a, b) => ((e.run.discovered[a] || e.run.statements[a]).at - (e.run.discovered[b] || e.run.statements[b]).at));
    const total = Object.keys(e.data.evidence).length;
    el.innerHTML = `<div class="sec-head"><div><span class="eyebrow">${known.length} of ${total} items found</span><h2>Evidence Laboratory</h2></div>
        <button type="button" class="btn" data-act="compare" data-key="compare">${icon('compare')}Compare two items</button></div>
      <div class="ev-toolbar">
        <label class="sr-only" for="ev-search">Search evidence</label><input id="ev-search" type="search" placeholder="Search evidence and statements" value="${esc(view.query)}" data-key="search">
        <label class="sr-only" for="ev-sort">Sort</label><select id="ev-sort" data-key="sort"><option value="id" ${view.sort === 'id' ? 'selected' : ''}>Sort by ID</option><option value="time" ${view.sort === 'time' ? 'selected' : ''}>Sort by time found</option></select>
      </div>
      <div class="ev-filters" role="group" aria-label="Filter by category" style="margin-bottom:1rem">${FILTERS.map(([k, l]) => `<button type="button" data-filter="${k}" data-key="f-${k}" aria-pressed="${view.filter === k}">${l}</button>`).join('')}</div>
      ${items.length ? `<div class="ev-grid">${items.map(id => itemCard(e, id)).join('')}</div>` : `<p class="empty">${view.filter === 'statements' ? 'No statements yet. Question people in the Interrogation Room.' : 'Nothing matches. Search the scene in the Case Overview and examine items to find more.'}</p>`}`;
    const search = el.querySelector('#ev-search');
    search.addEventListener('input', () => { view.query = search.value; const pos = search.selectionStart; this.render(el, app); const s2 = el.querySelector('#ev-search'); s2.focus(); s2.setSelectionRange(pos, pos); });
    el.querySelector('#ev-sort').addEventListener('change', ev => { view.sort = ev.target.value; this.render(el, app); el.querySelector('#ev-sort').focus(); });
    el.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { view.filter = b.dataset.filter; this.render(el, app); el.querySelector(`[data-filter="${view.filter}"]`).focus(); }));
    el.querySelectorAll('.ev-card[data-id]').forEach(b => b.addEventListener('click', () => { app.audio.play('select'); app.openEvidence(b.dataset.id); }));
    el.querySelectorAll('[data-open-stmt]').forEach(b => b.addEventListener('click', () => openStatement(app, b.dataset.openStmt)));
    el.querySelector('[data-act="compare"]').addEventListener('click', () => openCompare(app));
  },

  renderDetail(el, app, id) {
    const e = app.engine, ev = e.data.evidence[id];
    e.markSeen(id);
    const disc = e.run.discovered[id];
    const ex = e.availableExamines(id);
    const people = (ev.people || []).filter(p => e.data.people[p]);
    el.innerHTML = `<button type="button" class="btn ghost small back-btn" data-act="back" data-key="back">${icon('left')}Back to the lab</button>
      <div class="sec-head"><div><span class="eyebrow">${id} · ${esc(CATEGORIES[ev.category].label)}</span><h2>${esc(ev.title)}</h2></div>
        <div class="btn-row"><button type="button" class="btn" data-act="board" data-key="to-board">${icon('board')}Send to board</button><button type="button" class="btn" data-act="compare" data-key="cmp">${icon('compare')}Compare</button></div></div>
      <div class="ev-detail">
        <div>
          <div class="zoom-box" tabindex="0" aria-label="Zoomable image of ${esc(ev.title)}. Use plus and minus to zoom, arrow keys to pan.">
            <img src="${esc(ev.visual)}" alt="${esc(ev.title)}" draggable="false">
            <div class="zoom-controls"><button type="button" class="icon-btn" data-z="out" aria-label="Zoom out">${icon('zoom-out')}</button><button type="button" class="icon-btn" data-z="reset" aria-label="Reset zoom">${icon('fit')}</button><button type="button" class="icon-btn" data-z="in" aria-label="Zoom in">${icon('zoom-in')}</button></div>
          </div>
          <h3 class="ev-section-title">Record</h3>${renderTranscript(e, ev)}
        </div>
        <div>
          <div class="panel">
            <p style="margin-bottom:.6rem">${esc(ev.summary)}</p>
            <dl class="kv"><dt>Category</dt><dd>${catChip(ev.category)}</dd><dt>Found at</dt><dd>${esc(ev.location)}</dd><dt>Source</dt><dd>${esc(ev.foundAt || '')}</dd><dt>Discovered</dt><dd class="mono">${esc(disc.via)} · ${formatElapsed(disc.at)}</dd></dl>
            <h3 class="ev-section-title">Your reliability tag</h3>${tagger(e, id)}
            ${ex.length ? `<h3 class="ev-section-title">Examine</h3><div class="btn-row">${ex.map(x => `<button type="button" class="btn examine-btn" data-examine="${x.id}" data-key="ex-${x.id}">${icon('search')}${esc(x.label)}${e.run.examined[x.id] ? ' ✓' : ''}</button>`).join('')}</div>` : ''}
            ${people.length ? `<h3 class="ev-section-title">People</h3><div class="related">${people.map(p => `<button type="button" class="btn small" data-person="${p}" data-key="p-${p}">${icon('user')}${esc(e.data.people[p].name)}</button>`).join('')}</div>` : ''}
            ${(ev.related || []).length ? `<h3 class="ev-section-title">Related evidence</h3><div class="related">${ev.related.map(r => e.run.discovered[r] ? `<button type="button" class="btn small" data-rel="${r}" data-key="r-${r}">${r} ${esc(e.data.evidence[r].title)}</button>` : `<span class="chip locked">${icon('lock')}${r} not found yet</span>`).join('')}</div>` : ''}
            <h3 class="ev-section-title"><label for="note-${id}">Notes</label></h3>
            <textarea id="note-${id}" data-key="note" placeholder="Your private notes on this item">${esc(e.run.notes[id] || '')}</textarea>
          </div>
        </div>
      </div>`;
    attachZoom(el.querySelector('.zoom-box'));
    bindTaggers(el, e);
    el.querySelector('[data-act="back"]').addEventListener('click', () => { e.run.ui.evidenceOpen = null; e.save(); this.render(el, app); el.querySelector(`[data-key="card-${id}"]`)?.focus(); });
    el.querySelector('[data-act="board"]').addEventListener('click', () => app.sendToBoard(id, 'evidence'));
    el.querySelector('[data-act="compare"]').addEventListener('click', () => openCompare(app, id));
    el.querySelectorAll('[data-examine]').forEach(b => b.addEventListener('click', () => {
      const r = e.examine(id, b.dataset.examine);
      app.audio.play('paper');
      if (r) openModal({ title: b.textContent.replace(' ✓', '').trim(), body: `<p>${esc(r.text)}</p>${r.found.length ? `<p class="eyebrow">New evidence</p>${r.found.map(f => `<p><b class="mono" style="color:var(--amber)">${f}</b> ${esc(e.data.evidence[f].title)}</p>`).join('')}` : '<p class="muted">Nothing new.</p>'}`,
        actions: r.found.length ? [{ label: 'Close' }, { label: `Open ${r.found[0]}`, primary: true, onClick: () => app.openEvidence(r.found[0]) }] : [{ label: 'Close', primary: true }] });
    }));
    el.querySelectorAll('[data-rel]').forEach(b => b.addEventListener('click', () => app.openEvidence(b.dataset.rel)));
    el.querySelectorAll('[data-person]').forEach(b => b.addEventListener('click', () => app.openProfile(b.dataset.person)));
    let t;
    el.querySelector('textarea').addEventListener('input', ev => { clearTimeout(t); const v = ev.target.value; t = setTimeout(() => e.setNote(id, v), 300); });
  },
};

export function openStatement(app, id) {
  const e = app.engine, st = e.data.statements[id], p = e.data.people[st.subject];
  const m = openModal({ title: `Statement · ${p.name}`, body: `<blockquote style="font-family:var(--font-display);font-size:1.4rem;margin:0 0 1rem">“${esc(e.t(st.text))}”</blockquote>${st.revised ? '<p class="chip red">Revised after a challenge</p>' : ''}<h3 class="ev-section-title">Your reliability tag</h3>${tagger(e, id)}`,
    actions: [{ label: 'Close' }, { label: 'Send to board', onClick: () => app.sendToBoard(id, 'statement') }, { label: `Question ${p.short || p.name}`, primary: true, onClick: () => app.openInterrogation(st.subject) }] });
  bindTaggers(m.el, e);
  e.addEventListener('tag', function re() { if (!m.el.isConnected) return e.removeEventListener('tag', re); m.el.querySelectorAll('.tagger button').forEach(b => b.setAttribute('aria-pressed', e.run.tags[id] === b.dataset.tag)); });
}

// Compare any two known items side by side and test them for a contradiction.
export function openCompare(app, first = null) {
  const e = app.engine;
  const items = [...e.knownEvidence(), ...e.knownStatements()];
  const sel = [first, null];
  const optionList = side => `<div class="pick-list" role="listbox" aria-label="Choose item ${side + 1}">${items.map(id => `<button type="button" class="pick-item" role="option" data-side="${side}" data-pick="${id}" aria-selected="${sel[side] === id}"><span class="pid">${e.isStatement(id) ? 'STMT' : id}</span><span>${esc(e.isStatement(id) ? e.label(id) : e.data.evidence[id].title)}</span></button>`).join('')}</div>`;
  const colBody = id => {
    if (!id) return '<p class="empty">Choose an item.</p>';
    if (e.isStatement(id)) return `<h3>${esc(e.data.people[e.data.statements[id].subject].name)}</h3><p style="font-family:var(--font-display);font-size:1.2rem">“${esc(e.t(e.data.statements[id].text))}”</p>`;
    return `<h3>${id} · ${esc(e.data.evidence[id].title)}</h3>${renderTranscript(e, e.data.evidence[id])}`;
  };
  const body = document.createElement('div');
  const draw = () => {
    body.innerHTML = `<div class="compare-grid">
      <div class="compare-col"><p class="eyebrow">Item one</p>${colBody(sel[0])}<details ${sel[0] ? '' : 'open'}><summary class="link-btn" style="margin:.5rem 0">Choose item one</summary>${optionList(0)}</details></div>
      <div class="compare-col"><p class="eyebrow">Item two</p>${colBody(sel[1])}<details ${sel[1] ? '' : 'open'}><summary class="link-btn" style="margin:.5rem 0">Choose item two</summary>${optionList(1)}</details></div></div>
      <div class="btn-row" style="margin-top:1rem"><button type="button" class="btn primary" data-test ${sel[0] && sel[1] ? '' : 'disabled'}>${icon('contra')}Test for contradiction</button></div><div class="test-result" aria-live="polite"></div>`;
  };
  draw();
  body.addEventListener('click', ev => {
    const p = ev.target.closest('[data-pick]');
    if (p) { sel[+p.dataset.side] = p.dataset.pick; draw(); body.querySelector(`[data-side="${p.dataset.side}"][data-pick="${p.dataset.pick}"]`)?.focus(); return; }
    if (ev.target.closest('[data-test]')) {
      const r = e.testPair(sel[0], sel[1], 'compare');
      const out = body.querySelector('.test-result');
      if (r.contradiction) { out.innerHTML = `<div class="feedback good"><b>${r.isNew ? 'Contradiction logged' : 'Already logged'}: ${r.contradiction.id} · ${esc(r.contradiction.title)}</b><br>${esc(r.contradiction.conclusion)}</div>`; }
      else { out.innerHTML = `<div class="feedback">These two items do not contradict each other.</div>`; app.audio.play('button'); }
    }
  });
  openModal({ title: 'Compare', body, wide: true, actions: [{ label: 'Done', primary: true }] });
}

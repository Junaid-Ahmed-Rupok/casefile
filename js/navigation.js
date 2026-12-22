// CASEFILE — screens, workstation frame, overview, notebook, hints UI and shared DOM helpers.
import { formatElapsed, DIFFICULTY } from './game-engine.js';
import { LEVEL_NAMES } from './hints.js';
import { conflictTypeLabel } from './contradictions.js';

// ---------- DOM helpers ----------
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
export function icon(name, cls = '') { return `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="assets/icons/icons.svg#${name}"></use></svg>`; }
// Renders {{highlighted}} markup: highlighted on Easy, plain otherwise.
export function rich(text, difficulty) {
  const e = esc(text);
  return e.replace(/\{\{(.+?)\}\}/gs, (_, x) => (difficulty === 'easy' ? `<mark class="hl">${x}</mark>` : x));
}
export function plain(text) { return String(text ?? '').replace(/\{\{(.+?)\}\}/gs, '$1'); }

export const CATEGORIES = {
  physical: { label: 'Physical', icon: 'physical' }, digital: { label: 'Digital', icon: 'digital' }, financial: { label: 'Financial', icon: 'financial' },
  testimonial: { label: 'Testimonial', icon: 'testimonial' }, forensic: { label: 'Forensic', icon: 'forensic' }, environmental: { label: 'Environmental', icon: 'environmental' },
};
export const TAGS = {
  trusted: { label: 'Trusted', icon: 'check', cls: 'trusted' },
  doubtful: { label: 'Doubtful', icon: 'question', cls: 'doubtful' },
  false: { label: 'False', icon: 'cross', cls: 'false' },
};
export function tagChip(value) {
  if (!value) return `<span class="chip untagged">${icon('question')}Untagged</span>`;
  const t = TAGS[value];
  return `<span class="chip ${t.cls}">${icon(t.icon)}${t.label}</span>`;
}
export function catChip(cat) {
  const c = CATEGORIES[cat] || { label: cat, icon: 'evidence' };
  return `<span class="cat-icon ${cat === 'digital' ? 'digital' : ''}">${icon(c.icon)}${c.label}</span>`;
}
export function tagger(engine, id) {
  const cur = engine.run.tags[id];
  return `<div class="tagger" role="group" aria-label="Reliability tag">${Object.entries(TAGS).map(([k, t]) =>
    `<button type="button" class="t-${k}" data-tag="${k}" data-tag-id="${esc(id)}" data-key="tag-${esc(id)}-${k}" aria-pressed="${cur === k}">${icon(t.icon)}${t.label}</button>`).join('')}</div>`;
}
export function bindTaggers(root, engine) {
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-tag]');
    if (!b || !root.contains(b)) return;
    engine.setTag(b.dataset.tagId, b.dataset.tag);
    announce(`${b.dataset.tagId} tagged ${engine.run.tags[b.dataset.tagId] ? TAGS[engine.run.tags[b.dataset.tagId]].label : 'as untagged'}`);
  });
}

// ---------- Screens ----------
let screenHooks = {};
export function onScreen(id, fn) { screenHooks[id] = fn; }
export function showScreen(id) {
  for (const s of $$('.screen')) {
    if (s.id === 'screen-transition') continue;
    const on = s.id === 'screen-' + id;
    s.classList.toggle('is-active', on);
    s.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (on) s.removeAttribute('inert'); else s.setAttribute('inert', '');
  }
  document.body.dataset.screen = id;
  document.body.classList.toggle('ws-mobile', id === 'workstation' && window.matchMedia('(max-width: 899px)').matches);
  if (screenHooks[id]) screenHooks[id]();
  window.scrollTo(0, 0);
}
export function focusFirst(root) {
  const h = root.querySelector('h1, h2, [data-autofocus]');
  if (h) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
}

export function announce(msg) {
  const a = $('#sr-announcer');
  if (!a) return;
  a.textContent = '';
  setTimeout(() => { a.textContent = msg; }, 30);
}

// Re-render a container while keeping keyboard focus on the same logical control.
export function preserveFocus(container, fn) {
  const act = document.activeElement;
  const key = act && container.contains(act) ? act.dataset.key : null;
  const scroll = container.scrollTop;
  fn();
  container.scrollTop = scroll;
  if (key) { const el = container.querySelector(`[data-key="${CSS.escape(key)}"]`); if (el) el.focus({ preventScroll: true }); }
}

// ---------- Modals ----------
const modalStack = [];
export function openModal({ title, body, actions = [], wide = false, onClose, closable = true, className = '' }) {
  const root = $('#modal-root');
  const prevFocus = document.activeElement;
  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  const id = 'm' + Math.random().toString(36).slice(2, 8);
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${className}" role="dialog" aria-modal="true" aria-labelledby="${id}">
    <div class="row" style="justify-content:space-between;align-items:flex-start"><h2 id="${id}">${esc(title)}</h2>${closable ? `<button type="button" class="icon-btn" data-close aria-label="Close">${icon('close')}</button>` : ''}</div>
    <div class="modal-body"></div>
    ${actions.length ? `<div class="modal-actions">${actions.map((a, i) => `<button type="button" class="btn ${a.primary ? 'primary' : ''} ${a.danger ? 'danger' : ''}" data-act="${i}" ${a.id ? `id="${a.id}"` : ''}>${esc(a.label)}</button>`).join('')}</div>` : ''}
  </div>`;
  const bodyEl = back.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.append(body);
  root.append(back);
  const handle = { el: back.querySelector('.modal'), body: bodyEl, close };
  modalStack.push(handle);
  $('#main-content').setAttribute('inert', '');
  function close(result) {
    if (!back.isConnected) return;
    back.remove();
    modalStack.splice(modalStack.indexOf(handle), 1);
    if (!modalStack.length) $('#main-content').removeAttribute('inert');
    if (onClose) onClose(result);
    if (prevFocus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
  }
  back.addEventListener('click', e => {
    if (e.target === back && closable) close();
    const c = e.target.closest('[data-close]'); if (c && back.contains(c)) close();
    const a = e.target.closest('[data-act]');
    if (a && back.contains(a) && a.closest('.modal-actions')) { const act = actions[+a.dataset.act]; if (act.onClick) { const keep = act.onClick(handle); if (keep !== true) close(act.value); } else close(act.value); }
  });
  handle.closable = closable;
  requestAnimationFrame(() => { const f = handle.el.querySelector('[data-autofocus]') || handle.el.querySelector('.modal-actions .primary') || handle.el.querySelector('button, [href], input, select, textarea'); if (f) f.focus(); });
  return handle;
}
// One document-level handler so Escape and Tab work even when focus has left the dialog.
document.addEventListener('keydown', e => {
  const top = modalStack[modalStack.length - 1];
  if (!top) return;
  if (e.key === 'Escape' && top.closable) { e.preventDefault(); e.stopPropagation(); top.close(); }
  else if (e.key === 'Tab') { if (!top.el.contains(document.activeElement)) { e.preventDefault(); const f = top.el.querySelector('button, [href], input, select, textarea'); if (f) f.focus(); } else trapFocus(e, top.el); }
}, true);
export function trapFocus(e, root) {
  const f = $$('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])', root).filter(x => x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
export function topModal() { return modalStack[modalStack.length - 1]; }
export function confirmModal(title, text, confirmLabel = 'Confirm', danger = false) {
  return new Promise(res => {
    openModal({ title, body: `<p>${esc(text)}</p>`, onClose: v => res(!!v), actions: [{ label: 'Cancel', value: false }, { label: confirmLabel, primary: true, danger, value: true }] });
  });
}

// ---------- Workstation ----------
export const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: 'overview' },
  { id: 'evidence', label: 'Evidence', icon: 'evidence' },
  { id: 'suspects', label: 'Suspects', icon: 'suspects' },
  { id: 'interrogation', label: 'Interrogation', icon: 'interrogation' },
  { id: 'board', label: 'Board', icon: 'board' },
  { id: 'timeline', label: 'Timeline', icon: 'timeline' },
  { id: 'report', label: 'Report', icon: 'report' },
];

export class Workstation {
  constructor(app, modules) {
    this.app = app;
    this.modules = modules; // { overview: {render}, evidence: {...}, ... }
    this.el = $('#screen-workstation');
    this.pending = null;
  }
  get engine() { return this.app.engine; }

  mount() {
    const e = this.engine, m = e.data.meta;
    this.el.innerHTML = `
      <header class="ws-header">
        <span class="case-id">CASE ${esc(m.number)}</span>
        <span class="case-title">${esc(m.title)}</span>
        <div class="ws-stats" aria-label="Case progress">
          <span class="ws-stat" title="Elapsed time">${icon('clock')}<span class="lbl sr-only">Elapsed</span><b data-stat="time">00:00</b></span>
          <span class="ws-stat" title="Evidence found">${icon('evidence')}<span class="lbl">Evidence</span><b data-stat="evidence">0</b></span>
          <span class="ws-stat contra" title="Contradictions found">${icon('contra')}<span class="lbl">Contradictions</span><b data-stat="contra">0</b></span>
          <span class="ws-stat" title="Hints remaining">${icon('hint')}<span class="lbl">Hints</span><b data-stat="hints">0</b></span>
        </div>
        <div class="ws-actions">
          <button type="button" class="icon-btn" data-ws="hint" aria-label="Get a hint" title="Hint">${icon('hint')}</button>
          <button type="button" class="icon-btn" data-ws="notebook" aria-label="Open notebook" title="Notebook">${icon('notebook')}</button>
          <button type="button" class="icon-btn" data-ws="menu" aria-label="Case menu" title="Case menu">${icon('menu')}</button>
        </div>
      </header>
      <nav class="ws-rail" aria-label="Investigation sections">
        ${SECTIONS.map(s => `<button type="button" data-section="${s.id}" aria-label="${s.label}">${icon(s.icon)}<span class="rl">${s.label}</span></button>`).join('')}
      </nav>
      <div class="ws-main">${SECTIONS.map(s => `<section class="ws-section ${['interrogation', 'board'].includes(s.id) ? 'full' : ''}" id="sec-${s.id}" data-sec="${s.id}" aria-label="${s.label}"></section>`).join('')}</div>`;
    this.el.querySelector('.ws-rail').addEventListener('click', ev => { const b = ev.target.closest('[data-section]'); if (b) this.go(b.dataset.section); });
    this.el.querySelector('.ws-rail').addEventListener('keydown', ev => {
      if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
      const btns = $$('[data-section]', ev.currentTarget); const i = btns.indexOf(document.activeElement); if (i < 0) return;
      ev.preventDefault(); const n = btns[(i + (['ArrowDown', 'ArrowRight'].includes(ev.key) ? 1 : btns.length - 1)) % btns.length]; n.focus();
    });
    this.el.querySelector('.ws-actions').addEventListener('click', ev => {
      const b = ev.target.closest('[data-ws]'); if (!b) return;
      if (b.dataset.ws === 'hint') this.openHints();
      if (b.dataset.ws === 'notebook') this.openNotebook();
      if (b.dataset.ws === 'menu') this.app.openCaseMenu();
    });
    this.onChange = ev => this.handleChange(ev.detail);
    e.addEventListener('change', this.onChange);
    for (const mod of Object.values(this.modules)) if (mod.init) mod.init(this.app);
    this.updateHeader();
    this.go(e.run.ui.section || 'overview', { initial: true });
  }
  unmount() { if (this.engine && this.onChange) this.engine.removeEventListener('change', this.onChange); this.el.innerHTML = ''; }

  handleChange(d) {
    if (d.type === 'tick') { this.updateTime(); return; }
    this.updateHeader();
    const mod = this.modules[this.current];
    if (mod && mod.live && mod.live.includes(d.type)) this.scheduleRender();
  }
  scheduleRender() {
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => { this.pending = null; this.renderCurrent(true); });
  }
  renderCurrent(keepFocus) {
    const el = $('#sec-' + this.current);
    const mod = this.modules[this.current];
    if (!el || !mod) return;
    if (keepFocus) preserveFocus(el, () => mod.render(el, this.app)); else mod.render(el, this.app);
  }
  go(section, opts = {}) {
    if (!SECTIONS.some(s => s.id === section)) section = 'overview';
    const prev = this.current;
    if (prev && this.modules[prev] && this.modules[prev].leave) this.modules[prev].leave(this.app);
    this.current = section;
    this.engine.run.ui.section = section;
    for (const b of $$('[data-section]', this.el)) b.setAttribute('aria-current', b.dataset.section === section ? 'page' : 'false');
    for (const s of $$('.ws-section', this.el)) s.classList.toggle('is-active', s.dataset.sec === section);
    this.renderCurrent(false);
    if (!opts.initial) {
      this.engine.save();
      this.engine.emit('section', { section });
      const head = $('#sec-' + section + ' h2'); if (head && !opts.noFocus) { head.setAttribute('tabindex', '-1'); head.focus({ preventScroll: true }); }
      window.scrollTo(0, 0);
      this.app.audio.play('paper');
    }
    this.app.audio.setScene(section === 'interrogation' && this.engine.run.ui.subject ? 'interrogation' : 'case');
  }
  updateTime() { const t = this.el.querySelector('[data-stat="time"]'); if (t) t.textContent = formatElapsed(this.engine.run.elapsedMs); }
  updateHeader() {
    const e = this.engine;
    const q = s => this.el.querySelector(`[data-stat="${s}"]`);
    if (!q('evidence')) return;
    q('evidence').textContent = `${e.knownEvidence().length}/${Object.keys(e.data.evidence).length}`;
    q('contra').textContent = `${e.foundContradictions().length}/${Object.keys(e.data.contradictions).length}`;
    q('hints').textContent = String(e.run.hints.remaining);
    this.updateTime();
  }

  // ---------- Hints ----------
  openHints() {
    const e = this.engine;
    const s = e.hintState();
    const used = e.run.hints.used;
    const body = `<p class="muted">Hints point at your next missing step. Each one costs points on the final report${e.run.difficulty === 'easy' ? ' (halved on Easy)' : ''}.</p>
      ${s.done ? `<div class="hint-card">${esc(s.text)}</div>` : s.exhausted ? `<p>You have used every hint for this step. The answer is in your notebook.</p>` :
      `<div class="card"><p class="eyebrow">Next hint · Level ${s.level}: ${LEVEL_NAMES[s.level]}</p><p>Cost: <b>${s.cost} points</b>. Hints remaining: <b>${s.remaining}</b>.</p>${s.remaining <= 0 ? '<p class="redline">No hints remain for this case.</p>' : ''}</div>`}
      ${used.length ? `<h3 class="ev-section-title">Hints used</h3>${used.map(u => `<div class="hint-card"><span class="eyebrow">Level ${u.level} · −${u.cost}</span><br>${esc(u.text)}</div>`).join('')}` : ''}`;
    openModal({ title: 'Hints', body, actions: s.available ? [{ label: 'Not now' }, { label: `Use level ${s.level} hint (−${s.cost})`, primary: true, id: 'use-hint', onClick: () => { const h = e.useHint(); if (h) { this.app.audio.play('select'); setTimeout(() => this.openHints(), 0); } } }] : [{ label: 'Close', primary: true }] });
  }

  // ---------- Notebook ----------
  openNotebook() {
    const e = this.engine;
    const prev = document.activeElement;
    const d = document.createElement('aside');
    d.className = 'drawer';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'nb-title');
    const found = e.foundContradictions();
    const total = Object.keys(e.data.contradictions).length;
    d.innerHTML = `<div class="drawer-head"><h2 id="nb-title">Notebook</h2><button type="button" class="icon-btn" data-close aria-label="Close notebook">${icon('close')}</button></div>
      <div class="drawer-body">
        <p class="eyebrow">Contradictions · ${found.length} of ${total}</p>
        ${found.length ? found.map(cid => { const c = e.data.contradictions[cid]; return `<div class="contra-card"><div class="cid">${c.id} · ${esc(conflictTypeLabel(c.type))}</div><div style="font-weight:600">${esc(c.title)}</div><div class="claim">${esc(c.claim)}</div><div class="concl">${esc(c.conclusion)}</div></div>`; }).join('') : '<p class="empty">No contradictions logged yet. Challenge statements, compare items, connect a "contradicts" thread on the board, or test two timeline entries.</p>'}
        <p class="eyebrow" style="margin-top:1.2rem">Hints used</p>
        ${e.run.hints.used.length ? e.run.hints.used.map(u => `<div class="hint-card"><span class="eyebrow">Level ${u.level}</span><br>${esc(u.text)}</div>`).join('') : '<p class="empty">None.</p>'}
        <p class="eyebrow" style="margin-top:1.2rem">Your tags</p>
        ${Object.keys(e.run.tags).length ? `<ul>${Object.entries(e.run.tags).map(([id, v]) => `<li>${esc(e.label(id))} · ${TAGS[v].label}</li>`).join('')}</ul>` : '<p class="empty">Nothing tagged yet.</p>'}
      </div>`;
    document.body.append(d);
    $('#main-content').setAttribute('inert', '');
    const close = () => { d.remove(); $('#main-content').removeAttribute('inert'); if (prev) prev.focus(); };
    d.addEventListener('click', ev => { if (ev.target.closest('[data-close]')) close(); });
    d.addEventListener('keydown', ev => { if (ev.key === 'Escape') close(); if (ev.key === 'Tab') trapFocus(ev, d); });
    d.querySelector('[data-close]').focus();
    this.app.audio.play('paper');
  }
}

// ---------- Overview section ----------
export const overview = {
  live: ['hotspot', 'discover', 'contradiction'],
  render(el, app) {
    const e = app.engine, m = e.data.meta, v = m.victim, diff = DIFFICULTY[e.run.difficulty];
    const hs = m.scene.hotspots;
    el.innerHTML = `
      <div class="sec-head"><div><span class="eyebrow">Case ${esc(m.number)} · ${esc(m.category)}</span><h2>${esc(m.title)}</h2></div>
        <div class="row"><span class="chip ${e.run.status === 'solved' ? 'found' : 'red'}">${icon(e.run.status === 'solved' ? 'check' : 'folder')}${e.run.status === 'solved' ? 'Solved' : 'Open'}</span><span class="chip untagged">${esc(diff.label)}</span></div></div>
      <div class="overview-grid">
        <div>
          <div class="scene" role="group" aria-label="Crime scene. ${hs.length} places to examine.">
            <img src="${esc(m.scene.image)}" alt="${esc(m.scene.alt)}">
            ${hs.map(h => `<button type="button" class="hotspot ${e.run.hotspots[h.id] ? 'done' : ''}" data-id="${h.id}" data-key="hs-${h.id}" style="left:${h.x}%;top:${h.y}%;width:${h.w}%;height:${h.h}%" aria-label="Examine ${esc(h.label)}${e.run.hotspots[h.id] ? ' (searched)' : ''}"><span class="hs-label">${esc(h.label)}</span></button>`).join('')}
          </div>
          <p class="muted" style="margin-top:.6rem;font-size:.9rem">${icon('search', 'inline')} Select the glowing points to examine the scene. Searched: ${hs.filter(h => e.run.hotspots[h.id]).length} of ${hs.length}.</p>
          <div class="panel" style="margin-top:1rem"><p class="desc-text">${esc(m.description)}</p>${m.premise ? `<p class="muted"><b>Working assumption:</b> ${esc(m.premise)}</p>` : ''}</div>
        </div>
        <div class="case-facts">
          <div class="panel"><h3>Case file</h3><dl class="kv">
            <dt>Case number</dt><dd class="mono">${esc(m.number)}</dd><dt>Crime</dt><dd>${esc(m.category)}</dd><dt>Location</dt><dd>${esc(m.location)}</dd>
            <dt>Date</dt><dd>${esc(m.date)}</dd><dt>Status</dt><dd>${e.run.status === 'solved' ? 'Solved' : 'Open'}</dd><dt>Difficulty</dt><dd>${esc(diff.label)}</dd>
            <dt>Evidence</dt><dd>${e.knownEvidence().length} of ${Object.keys(e.data.evidence).length} found</dd><dt>Contradictions</dt><dd>${e.foundContradictions().length} of ${Object.keys(e.data.contradictions).length} logged</dd></dl></div>
          <div class="panel"><h3>Victim</h3><div class="victim-card"><img src="${esc(v.portrait)}" alt="Portrait of ${esc(v.name)}"><div>
            <p style="margin:0;font-weight:600">${esc(v.name)}${v.age ? `, ${v.age}` : ''}</p><p class="muted" style="font-size:.9rem">${esc(v.role)}</p><p style="font-size:.95rem">${esc(v.profile)}</p></div></div>
            <dl class="kv" style="margin-top:.6rem">${v.tod ? `<dt>Time of death</dt><dd>${esc(v.tod)}</dd>` : ''}<dt>Found</dt><dd>${esc(v.found)}</dd>${v.cause ? `<dt>Cause</dt><dd>${esc(v.cause)}</dd>` : ''}</dl></div>
          ${e.run.difficulty === 'hard' && m.codeReference ? `<div class="panel"><h3>Code reference</h3><ul class="code-ref">${m.codeReference.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
        </div>
      </div>`;
    el.querySelectorAll('.hotspot').forEach(b => b.addEventListener('click', () => {
      const r = e.searchHotspot(b.dataset.id);
      app.audio.play('select');
      const found = r.found;
      openModal({ title: r.hotspot.label, body: `<p>${esc(r.text)}</p>${found.length ? `<p class="eyebrow">New evidence</p>${found.map(id => `<p><b class="mono" style="color:var(--amber)">${id}</b> ${esc(e.data.evidence[id].title)}</p>`).join('')}` : '<p class="muted">Nothing new here. You have already logged what this place holds.</p>'}`,
        actions: found.length ? [{ label: 'Close' }, { label: 'Open in the lab', primary: true, onClick: () => { app.openEvidence(found[0]); } }] : [{ label: 'Close', primary: true }] });
    }));
  },
};

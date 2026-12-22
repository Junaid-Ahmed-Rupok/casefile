// CASEFILE — Investigation Board: drag cards, draw labelled threads, zoom and pan.
// Mouse, touch and pen through Pointer Events; full keyboard control.
import { esc, icon, openModal, announce, $$ } from './navigation.js';

const LABELS = ['supports', 'contradicts', 'knows', 'was at'];
const W = { evidence: 190, statement: 190, suspect: 150, note: 180 };
const PLANE_W = 4000, PLANE_H = 3000;
let undoStack = [], redoStack = [];
let selected = null; // { type: 'item'|'thread', id }

function ensureState(b) { b.zoom = b.zoom || 1; b.panX = b.panX ?? 0; b.panY = b.panY ?? 0; }

export const board = {
  live: ['board'],
  init() { undoStack = []; redoStack = []; selected = null; },
  render(el, app) {
    this.el = el; this.app = app;
    const e = app.engine, b = e.run.board;
    ensureState(b);
    el.innerHTML = `<div class="board-wrap">
      <div class="board-tools" role="toolbar" aria-label="Board tools">
        <button type="button" class="btn small" data-b="add" data-key="b-add">${icon('plus')}Add item</button>
        <button type="button" class="btn small" data-b="note" data-key="b-note">${icon('note')}Add note</button>
        <button type="button" class="btn small" data-b="connect" data-key="b-connect" ${selected && selected.type === 'item' ? '' : 'disabled'}>${icon('link')}Connect to…</button>
        <button type="button" class="btn small" data-b="delete" data-key="b-delete" ${selected ? '' : 'disabled'}>${icon('trash')}Delete</button>
        <span class="spacer"></span>
        <button type="button" class="icon-btn" data-b="undo" data-key="b-undo" aria-label="Undo" ${undoStack.length ? '' : 'disabled'}>${icon('undo')}</button>
        <button type="button" class="icon-btn" data-b="redo" data-key="b-redo" aria-label="Redo" ${redoStack.length ? '' : 'disabled'}>${icon('redo')}</button>
        <button type="button" class="icon-btn" data-b="arrange" data-key="b-arrange" aria-label="Auto-arrange">${icon('arrange')}</button>
        <button type="button" class="icon-btn" data-b="fit" data-key="b-fit" aria-label="Fit to screen">${icon('fit')}</button>
        <button type="button" class="icon-btn" data-b="zout" data-key="b-zout" aria-label="Zoom out">${icon('zoom-out')}</button>
        <span class="zoom-val" aria-live="polite">${Math.round(b.zoom * 100)}%</span>
        <button type="button" class="icon-btn" data-b="zin" data-key="b-zin" aria-label="Zoom in">${icon('zoom-in')}</button>
      </div>
      <div class="board-viewport" aria-label="Investigation board. ${b.items.length} items, ${b.threads.length} threads." role="application">
        <div class="board-plane" style="transform:translate(${b.panX}px,${b.panY}px) scale(${b.zoom})">
          <svg class="board-threads" viewBox="0 0 ${PLANE_W} ${PLANE_H}" aria-hidden="true"></svg>
          <div class="board-items"></div><div class="board-labels"></div>
        </div>
        ${b.items.length ? '' : `<div class="board-hint" style="top:40%;bottom:auto;left:50%;transform:translateX(-50%);text-align:center;max-width:420px;font-size:.9rem">The board is empty. Use <b>Add item</b>, or <b>Send to board</b> from any evidence, statement or profile.</div>`}
        <div class="board-hint">Drag cards to move. Drag from a red pin to another card to draw a thread. Keyboard: Tab to a card, arrows move it, C connects, Delete removes.</div>
        <div class="board-side hidden" aria-live="polite"></div>
      </div></div>`;
    this.vp = el.querySelector('.board-viewport');
    this.plane = el.querySelector('.board-plane');
    this.draw();
    this.bindTools();
    this.bindViewport();
    this.renderSide();
  },

  // ---------- Drawing ----------
  itemHTML(it) {
    const e = this.app.engine;
    let inner = '', label = '';
    if (it.kind === 'evidence') { const ev = e.data.evidence[it.ref]; inner = `<div class="bi-id">${it.ref}</div><div class="bi-title">${esc(ev.title)}</div><img src="${esc(ev.visual)}" alt="" draggable="false">`; label = `Evidence ${it.ref}, ${ev.title}`; }
    else if (it.kind === 'statement') { const s = e.data.statements[it.ref]; const p = e.data.people[s.subject]; inner = `<div class="bi-id">${esc(p.name)}</div><div class="bi-title">“${esc(e.t(s.summary || s.text))}”</div>`; label = `Statement by ${p.name}: ${e.t(s.summary || s.text)}`; }
    else if (it.kind === 'suspect') { const p = e.data.people[it.ref]; inner = `<img src="${esc(p.portraits.neutral)}" alt="" draggable="false"><div class="bi-title">${esc(p.name)}</div><div class="bi-id">${esc(p.role)}</div>`; label = `Person: ${p.name}`; }
    else { inner = `<div class="bi-id">NOTE</div><div class="note-text">${esc(it.text || 'Empty note. Press Enter to edit.')}</div>`; label = `Note: ${it.text || 'empty'}`; }
    const sel = selected && selected.type === 'item' && selected.id === it.id;
    return `<div class="b-item k-${it.kind} ${sel ? 'selected' : ''} ${this.connectFrom === it.id ? 'connect-src' : ''}" data-bid="${it.id}" data-key="bi-${it.id}" tabindex="0" role="button" aria-pressed="${sel}" aria-label="${esc(label)}. Position ${Math.round(it.x)}, ${Math.round(it.y)}." style="left:${it.x}px;top:${it.y}px;--rot:${it.rot || 0}deg"><span class="pin" data-pin="${it.id}" aria-hidden="true"></span>${inner}</div>`;
  },
  draw() {
    const b = this.app.engine.run.board;
    this.el.querySelector('.board-items').innerHTML = b.items.map(it => this.itemHTML(it)).join('');
    this.drawThreads();
    this.bindItems();
  },
  pinPos(it) { return [it.x + (W[it.kind] || 190) / 2, it.y]; },
  geom(t) {
    const b = this.app.engine.run.board;
    const A = b.items.find(i => i.id === t.a), B = b.items.find(i => i.id === t.b);
    if (!A || !B) return null;
    const [x1, y1] = this.pinPos(A), [x2, y2] = this.pinPos(B);
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + Math.min(80, Math.hypot(x2 - x1, y2 - y1) * .12);
    return { d: `M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`, mx: (x1 + 2 * cx + x2) / 4, my: (y1 + 2 * cy + y2) / 4, len: Math.hypot(x2 - x1, y2 - y1) * 1.1 };
  },
  drawThreads(animateId) {
    const b = this.app.engine.run.board;
    const svgEl = this.el.querySelector('.board-threads');
    const labels = this.el.querySelector('.board-labels');
    let paths = '', lbls = '';
    for (const t of b.threads) {
      const g = this.geom(t); if (!g) continue;
      const sel = selected && selected.type === 'thread' && selected.id === t.id;
      const kind = (t.label || '').replace(/\s+/g, '-');
      paths += `<path class="thread kind-${esc(kind)} ${sel ? 'sel' : ''} ${animateId === t.id ? 'draw' : ''}" data-tid="${t.id}" d="${g.d}" style="--len:${Math.round(g.len)}"/>`;
      lbls += `<button type="button" class="thread-label k-${esc(kind)}" data-tid="${t.id}" data-key="tl-${t.id}" style="left:${g.mx}px;top:${g.my}px" aria-label="Thread: ${esc(this.app.engine.shortLabel(this.refOf(t.a)))} ${esc(t.label)} ${esc(this.app.engine.shortLabel(this.refOf(t.b)))}. Edit.">${esc(t.label)}</button>`;
    }
    if (this.ghost) paths += `<path class="ghost" d="${this.ghost}"/>`;
    svgEl.innerHTML = paths;
    labels.innerHTML = lbls;
    labels.querySelectorAll('[data-tid]').forEach(x => x.addEventListener('click', ev => { ev.stopPropagation(); this.select({ type: 'thread', id: x.dataset.tid }); }));
    svgEl.querySelectorAll('[data-tid]').forEach(x => x.addEventListener('pointerdown', ev => { ev.stopPropagation(); this.select({ type: 'thread', id: x.dataset.tid }); }));
  },
  refOf(bid) { const it = this.app.engine.run.board.items.find(i => i.id === bid); return it ? (it.ref || it.id) : bid; },
  labelOf(bid) { const it = this.app.engine.run.board.items.find(i => i.id === bid); if (!it) return bid; return it.kind === 'note' ? `Note “${(it.text || '').slice(0, 30)}”` : this.app.engine.shortLabel(it.ref); },
  applyTransform() {
    const b = this.app.engine.run.board;
    this.plane.style.transform = `translate(${b.panX}px,${b.panY}px) scale(${b.zoom})`;
    const z = this.el.querySelector('.zoom-val'); if (z) z.textContent = Math.round(b.zoom * 100) + '%';
  },

  // ---------- State changes ----------
  snapshot() { undoStack.push(this.app.engine.boardSnapshot()); if (undoStack.length > 80) undoStack.shift(); redoStack = []; },
  commit(redraw = true) { this.app.engine.save(); if (redraw) this.render(this.el, this.app); },
  select(s) {
    selected = s;
    this.render(this.el, this.app);
    if (s && s.type === 'item') this.el.querySelector(`[data-bid="${s.id}"]`)?.focus();
    if (s && s.type === 'thread') this.el.querySelector('.board-side select, .board-side input')?.focus();
  },
  addThread(a, bId, label = 'supports') {
    const b = this.app.engine.run.board;
    if (a === bId) return;
    if (b.threads.some(t => (t.a === a && t.b === bId) || (t.a === bId && t.b === a))) { announce('Those two are already connected.'); return; }
    this.snapshot();
    const t = { id: 't' + (b.nextId++), a, b: bId, label };
    b.threads.push(t);
    this.app.audio.play('thread');
    selected = { type: 'thread', id: t.id };
    this.commit(false);
    this.render(this.el, this.app);
    this.drawThreads(t.id);
    this.checkThread(t);
    this.app.engine.emit('thread', { id: t.id });
    announce(`Thread drawn: ${this.labelOf(a)} ${label} ${this.labelOf(bId)}. Choose a label.`);
    this.el.querySelector('.board-side select')?.focus();
  },
  checkThread(t) {
    if (t.label !== 'contradicts') return;
    const r = this.app.engine.testPair(this.refOf(t.a), this.refOf(t.b), 'board');
    const side = this.el.querySelector('.board-side .thread-result');
    if (side) side.innerHTML = r.contradiction ? `<div class="feedback good">${r.isNew ? 'Contradiction logged' : 'Already logged'}: ${esc(r.contradiction.title)}</div>` : `<div class="feedback">These two do not form a proven contradiction.</div>`;
  },
  removeSelected() {
    const b = this.app.engine.run.board;
    if (!selected) return;
    this.snapshot();
    if (selected.type === 'item') { b.items = b.items.filter(i => i.id !== selected.id); b.threads = b.threads.filter(t => t.a !== selected.id && t.b !== selected.id); }
    else b.threads = b.threads.filter(t => t.id !== selected.id);
    selected = null;
    this.commit();
    announce('Removed.');
  },
  addNote() {
    const b = this.app.engine.run.board;
    this.snapshot();
    const [cx, cy] = this.viewCenter();
    const [fx, fy] = freeSpot(b, cx - 90, cy - 60);
    const it = this.app.engine.addToBoard(null, 'note', fx, fy, '');
    selected = { type: 'item', id: it.id };
    this.render(this.el, this.app);
    this.editNote(it.id);
  },
  editNote(bid) {
    const it = this.app.engine.run.board.items.find(i => i.id === bid);
    const m = openModal({ title: 'Edit note', body: `<label class="field"><span>Note</span><textarea id="note-edit" data-autofocus>${esc(it.text || '')}</textarea></label>`,
      actions: [{ label: 'Cancel' }, { label: 'Save note', primary: true, onClick: h => { this.snapshot(); it.text = h.el.querySelector('#note-edit').value.trim(); this.commit(); this.el.querySelector(`[data-bid="${bid}"]`)?.focus(); } }] });
    m.el.querySelector('textarea').focus();
  },
  viewCenter() { const b = this.app.engine.run.board; return [(this.vp.clientWidth / 2 - b.panX) / b.zoom, (this.vp.clientHeight / 2 - b.panY) / b.zoom]; },
  zoomTo(z, cx, cy) {
    const b = this.app.engine.run.board;
    z = Math.max(0.4, Math.min(2, z));
    if (cx == null) { cx = this.vp.clientWidth / 2; cy = this.vp.clientHeight / 2; }
    b.panX = cx - (cx - b.panX) * (z / b.zoom); b.panY = cy - (cy - b.panY) * (z / b.zoom); b.zoom = z;
    this.applyTransform();
    clearTimeout(this.zt); this.zt = setTimeout(() => this.app.engine.save(), 250);
  },
  fit() {
    const b = this.app.engine.run.board;
    if (!b.items.length) { b.zoom = 1; b.panX = 0; b.panY = 0; this.applyTransform(); return; }
    const xs = b.items.map(i => i.x), ys = b.items.map(i => i.y);
    const minX = Math.min(...xs) - 40, minY = Math.min(...ys) - 40, maxX = Math.max(...b.items.map(i => i.x + (W[i.kind] || 190))) + 40, maxY = Math.max(...ys) + 260;
    const z = Math.max(0.4, Math.min(2, Math.min(this.vp.clientWidth / (maxX - minX), this.vp.clientHeight / (maxY - minY))));
    b.zoom = z; b.panX = -minX * z + (this.vp.clientWidth - (maxX - minX) * z) / 2; b.panY = -minY * z + 10;
    this.applyTransform(); this.app.engine.save();
  },
  arrange() {
    const b = this.app.engine.run.board;
    this.snapshot();
    const groups = { suspect: [], evidence: [], statement: [], note: [] };
    b.items.forEach(i => (groups[i.kind] || groups.note).push(i));
    let y = 60;
    for (const k of ['suspect', 'evidence', 'statement', 'note']) {
      const g = groups[k]; if (!g.length) continue;
      const cols = k === 'suspect' ? 8 : 6, w = (W[k] || 190) + 50, h = k === 'evidence' ? 250 : k === 'suspect' ? 290 : 170;
      g.forEach((it, i) => { it.x = 60 + (i % cols) * w; it.y = y + Math.floor(i / cols) * h; });
      y += Math.ceil(g.length / cols) * h + 40;
    }
    this.commit();
    this.fit();
  },

  // ---------- Bindings ----------
  bindTools() {
    const b = this.app.engine.run.board;
    this.el.querySelector('.board-tools').addEventListener('click', ev => {
      const t = ev.target.closest('[data-b]'); if (!t || t.disabled) return;
      const k = t.dataset.b;
      if (k === 'add') this.openAdd();
      if (k === 'note') this.addNote();
      if (k === 'connect' && selected && selected.type === 'item') this.openConnect(selected.id);
      if (k === 'delete') this.removeSelected();
      if (k === 'undo' && undoStack.length) { redoStack.push(this.app.engine.boardSnapshot()); Object.assign(b, JSON.parse(undoStack.pop())); selected = null; this.commit(); this.el.querySelector('[data-b="undo"]')?.focus(); announce('Undone.'); }
      if (k === 'redo' && redoStack.length) { undoStack.push(this.app.engine.boardSnapshot()); Object.assign(b, JSON.parse(redoStack.pop())); selected = null; this.commit(); this.el.querySelector('[data-b="redo"]')?.focus(); announce('Redone.'); }
      if (k === 'arrange') this.arrange();
      if (k === 'fit') this.fit();
      if (k === 'zin') this.zoomTo(b.zoom * 1.2);
      if (k === 'zout') this.zoomTo(b.zoom / 1.2);
    });
  },
  bindViewport() {
    const vp = this.vp, b = this.app.engine.run.board;
    const pts = new Map(); let pan = null, pinch = null;
    vp.addEventListener('wheel', ev => { ev.preventDefault(); const r = vp.getBoundingClientRect(); this.zoomTo(b.zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1), ev.clientX - r.left, ev.clientY - r.top); }, { passive: false });
    vp.addEventListener('pointerdown', ev => {
      if (ev.target.closest('.b-item, .thread-label, .board-side, .thread')) return;
      pts.set(ev.pointerId, [ev.clientX, ev.clientY]); try { vp.setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
      if (pts.size === 2) { const [p1, p2] = [...pts.values()]; pinch = { d: Math.hypot(p1[0] - p2[0], p1[1] - p2[1]), z: b.zoom }; pan = null; }
      else { pan = { x: ev.clientX, y: ev.clientY, px: b.panX, py: b.panY, moved: false }; vp.classList.add('panning'); }
    });
    vp.addEventListener('pointermove', ev => {
      if (!pts.has(ev.pointerId)) return;
      pts.set(ev.pointerId, [ev.clientX, ev.clientY]);
      if (pinch && pts.size === 2) { const [p1, p2] = [...pts.values()]; const r = vp.getBoundingClientRect(); this.zoomTo(pinch.z * Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) / pinch.d, (p1[0] + p2[0]) / 2 - r.left, (p1[1] + p2[1]) / 2 - r.top); }
      else if (pan) { const dx = ev.clientX - pan.x, dy = ev.clientY - pan.y; if (Math.abs(dx) + Math.abs(dy) > 3) pan.moved = true; b.panX = pan.px + dx; b.panY = pan.py + dy; this.applyTransform(); }
    });
    const end = ev => {
      if (!pts.has(ev.pointerId)) return;
      pts.delete(ev.pointerId); if (pts.size < 2) pinch = null;
      if (!pts.size) { vp.classList.remove('panning'); if (pan && !pan.moved && selected) { selected = null; this.render(this.el, this.app); } else this.app.engine.save(); pan = null; }
    };
    vp.addEventListener('pointerup', end); vp.addEventListener('pointercancel', end);
  },
  bindItems() {
    const b = this.app.engine.run.board;
    const toPlane = (cx, cy) => { const r = this.vp.getBoundingClientRect(); return [(cx - r.left - b.panX) / b.zoom, (cy - r.top - b.panY) / b.zoom]; };
    this.el.querySelectorAll('.b-item').forEach(node => {
      const it = b.items.find(i => i.id === node.dataset.bid);
      node.addEventListener('pointerdown', ev => {
        ev.stopPropagation();
        try { node.setPointerCapture(ev.pointerId); } catch (err) { /* pointer already released */ }
        const pin = ev.target.closest('[data-pin]');
        if (pin) {
          const move = mv => { const [x, y] = toPlane(mv.clientX, mv.clientY); const [x1, y1] = this.pinPos(it); this.ghost = `M${x1} ${y1} L${x} ${y}`; this.drawThreads(); };
          const up = upEv => {
            node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up);
            this.ghost = null;
            const [x, y] = toPlane(upEv.clientX, upEv.clientY);
            const target = b.items.find(o => o.id !== it.id && x >= o.x && x <= o.x + (W[o.kind] || 190) && y >= o.y - 12 && y <= o.y + 260 && document.elementsFromPoint(upEv.clientX, upEv.clientY).some(n => n.dataset && n.dataset.bid === o.id));
            if (target) this.addThread(it.id, target.id); else this.drawThreads();
          };
          node.addEventListener('pointermove', move); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
          return;
        }
        const start = { x: ev.clientX, y: ev.clientY, ix: it.x, iy: it.y }; let moved = false; let snap = this.app.engine.boardSnapshot();
        node.classList.add('dragging');
        const move = mv => {
          const dx = (mv.clientX - start.x) / b.zoom, dy = (mv.clientY - start.y) / b.zoom;
          if (!moved && Math.abs(dx) + Math.abs(dy) > 3) moved = true;
          if (!moved) return;
          it.x = Math.max(0, Math.min(PLANE_W - 200, start.ix + dx)); it.y = Math.max(10, Math.min(PLANE_H - 260, start.iy + dy));
          node.style.left = it.x + 'px'; node.style.top = it.y + 'px';
          this.drawThreads();
        };
        const up = () => {
          node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up);
          node.classList.remove('dragging');
          if (moved) { undoStack.push(snap); redoStack = []; this.app.engine.save(); this.app.audio.play('paper'); this.el.querySelector('[data-b="undo"]').disabled = false; }
          else this.select({ type: 'item', id: it.id });
        };
        node.addEventListener('pointermove', move); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
      });
      node.addEventListener('dblclick', () => { if (it.kind === 'note') this.editNote(it.id); else if (it.kind === 'evidence') this.app.openEvidence(it.ref); });
      node.addEventListener('keydown', ev => {
        const step = ev.shiftKey ? 50 : 10;
        const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (moves[ev.key]) {
          ev.preventDefault();
          if (!this.kbMove) { this.snapshot(); this.kbMove = true; }
          it.x = Math.max(0, it.x + moves[ev.key][0]); it.y = Math.max(10, it.y + moves[ev.key][1]);
          node.style.left = it.x + 'px'; node.style.top = it.y + 'px'; this.drawThreads();
          clearTimeout(this.kbt); this.kbt = setTimeout(() => { this.kbMove = false; this.app.engine.save(); announce(`Moved to ${Math.round(it.x)}, ${Math.round(it.y)}`); }, 400);
        } else if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (it.kind === 'note' && selected && selected.id === it.id) this.editNote(it.id); else this.select({ type: 'item', id: it.id }); }
        else if (ev.key.toLowerCase() === 'c' && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); this.openConnect(it.id); }
        else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); selected = { type: 'item', id: it.id }; this.removeSelected(); }
        else if (ev.key === 'Escape') { selected = null; this.render(this.el, this.app); }
      });
    });
  },

  // ---------- Side panel & dialogs ----------
  renderSide() {
    const side = this.el.querySelector('.board-side');
    const b = this.app.engine.run.board;
    if (!selected) { side.classList.add('hidden'); return; }
    side.classList.remove('hidden');
    if (selected.type === 'thread') {
      const t = b.threads.find(x => x.id === selected.id); if (!t) { side.classList.add('hidden'); return; }
      const custom = !LABELS.includes(t.label);
      side.innerHTML = `<p class="eyebrow">Thread</p><p style="font-size:.9rem">${esc(this.labelOf(t.a))} → ${esc(this.labelOf(t.b))}</p>
        <label class="field"><span>Label</span><select data-key="th-label">${LABELS.map(l => `<option value="${l}" ${t.label === l ? 'selected' : ''}>${l}</option>`).join('')}<option value="__custom" ${custom ? 'selected' : ''}>custom…</option></select></label>
        <label class="field ${custom ? '' : 'hidden'}" data-custom><span>Custom label</span><input type="text" maxlength="28" value="${custom ? esc(t.label) : ''}" data-key="th-custom"></label>
        <div class="thread-result"></div>
        <div class="btn-row"><button type="button" class="btn small" data-th="del" data-key="th-del">${icon('trash')}Delete thread</button><button type="button" class="btn small" data-th="done" data-key="th-done">Done</button></div>`;
      const sel = side.querySelector('select'), inp = side.querySelector('input');
      sel.addEventListener('change', () => {
        if (sel.value === '__custom') { side.querySelector('[data-custom]').classList.remove('hidden'); inp.focus(); return; }
        this.snapshot(); t.label = sel.value; this.app.engine.save(); this.drawThreads(); this.checkThread(t); this.app.engine.emit('thread', { id: t.id });
      });
      inp.addEventListener('change', () => { const v = inp.value.trim(); if (!v) return; this.snapshot(); t.label = v.toLowerCase() === 'contradicts' ? 'contradicts' : v; this.app.engine.save(); this.drawThreads(); this.checkThread(t); });
      side.querySelector('[data-th="del"]').addEventListener('click', () => this.removeSelected());
      side.querySelector('[data-th="done"]').addEventListener('click', () => { const id = t.id; selected = null; this.render(this.el, this.app); this.el.querySelector(`[data-tid="${id}"].thread-label`)?.focus(); });
      if (t.label === 'contradicts') this.checkThread(t);
    } else {
      const it = b.items.find(x => x.id === selected.id); if (!it) { side.classList.add('hidden'); return; }
      side.innerHTML = `<p class="eyebrow">Selected</p><p style="font-size:.95rem;font-weight:600">${esc(this.labelOf(it.id))}</p>
        <div class="btn-row"><button type="button" class="btn small" data-si="connect" data-key="si-connect">${icon('link')}Connect to…</button>${it.kind === 'note' ? `<button type="button" class="btn small" data-si="edit" data-key="si-edit">${icon('note')}Edit</button>` : ''}${it.kind === 'evidence' ? `<button type="button" class="btn small" data-si="open" data-key="si-open">${icon('eye')}Open</button>` : ''}<button type="button" class="btn small" data-si="del" data-key="si-del">${icon('trash')}Remove</button></div>`;
      side.querySelector('[data-si="connect"]').addEventListener('click', () => this.openConnect(it.id));
      side.querySelector('[data-si="edit"]')?.addEventListener('click', () => this.editNote(it.id));
      side.querySelector('[data-si="open"]')?.addEventListener('click', () => this.app.openEvidence(it.ref));
      side.querySelector('[data-si="del"]').addEventListener('click', () => this.removeSelected());
    }
  },
  openConnect(fromId) {
    const b = this.app.engine.run.board;
    const others = b.items.filter(i => i.id !== fromId);
    if (!others.length) { announce('Add another item to the board first.'); openModal({ title: 'Connect to…', body: '<p>Add another item to the board first.</p>', actions: [{ label: 'OK', primary: true }] }); return; }
    let target = null, label = 'supports';
    const body = document.createElement('div');
    body.innerHTML = `<p>From: <b>${esc(this.labelOf(fromId))}</b></p><p class="step-label">Connect to</p><div class="pick-list" role="listbox" aria-label="Connect to">${others.map(o => `<button type="button" class="pick-item" role="option" aria-selected="false" data-to="${o.id}">${esc(this.labelOf(o.id))}</button>`).join('')}</div>
      <label class="field" style="margin-top:1rem"><span>Label</span><select id="conn-label">${LABELS.map(l => `<option value="${l}">${l}</option>`).join('')}</select></label>`;
    body.addEventListener('click', ev => { const t = ev.target.closest('[data-to]'); if (!t) return; target = t.dataset.to; body.querySelectorAll('[data-to]').forEach(x => x.setAttribute('aria-selected', x === t)); });
    openModal({ title: 'Connect to…', body, actions: [{ label: 'Cancel' }, { label: 'Draw thread', primary: true, onClick: () => { label = body.querySelector('#conn-label').value; if (!target) { announce('Choose an item to connect to.'); return true; } setTimeout(() => this.addThread(fromId, target, label), 0); } }] });
  },
  openAdd() {
    const e = this.app.engine, b = e.run.board;
    const onBoard = new Set(b.items.map(i => i.ref));
    const ev = e.knownEvidence().filter(id => !onBoard.has(id));
    const st = e.knownStatements().filter(id => !onBoard.has(id));
    const ppl = e.data.personOrder.filter(id => !onBoard.has(id));
    const body = document.createElement('div');
    const section = (title, ids, kind, lab) => ids.length ? `<p class="eyebrow" style="margin-top:.8rem">${title}</p><div class="pick-list" style="max-height:none">${ids.map(id => `<button type="button" class="pick-item" data-add="${id}" data-kind="${kind}"><span class="pid">${kind === 'evidence' ? id : ''}</span>${esc(lab(id))}</button>`).join('')}</div>` : '';
    body.innerHTML = section('People', ppl, 'suspect', id => e.data.people[id].name) + section('Evidence', ev, 'evidence', id => e.data.evidence[id].title) + section('Statements', st, 'statement', id => e.label(id)) || '<p class="empty">Everything you have found is already on the board.</p>';
    const m = openModal({ title: 'Add to board', body, actions: [{ label: 'Done', primary: true }] });
    body.addEventListener('click', evn => {
      const t = evn.target.closest('[data-add]'); if (!t) return;
      this.snapshot();
      const [cx, cy] = this.viewCenter();
      const [fx, fy] = freeSpot(b, cx - 95, cy - 130);
      e.addToBoard(t.dataset.add, t.dataset.kind, fx, fy);
      const next = t.nextElementSibling || t.previousElementSibling;
      t.remove();
      (next && next.matches('[data-add]') ? next : m.el.querySelector('[data-add], .modal-actions .btn')).focus();
      announce('Added to board.');
    });
  },
};

// Places an item on the board from anywhere in the workstation.
export function sendToBoard(app, ref, kind) {
  const e = app.engine, b = e.run.board;
  if (b.items.some(i => i.ref === ref)) return false;
  ensureState(b);
  const [x, y] = freeSpot(b, (-b.panX + 60) / b.zoom, (-b.panY + 50) / b.zoom);
  e.addToBoard(ref, kind, x, y);
  return true;
}

// Finds the nearest grid position, scanning outward from (x0, y0), that no card overlaps.
export function freeSpot(b, x0, y0) {
  const cw = 230, ch = 290;
  const free = (x, y) => b.items.every(i => Math.abs(i.x - x) >= cw - 10 || Math.abs(i.y - y) >= ch - 20);
  for (let r = 0; r < 12; r++) for (let dy = 0; dy <= r; dy++) for (let dx = 0; dx <= r; dx++) {
    if (Math.max(dx, dy) !== r) continue;
    const x = Math.max(0, Math.min(PLANE_W - 220, x0 + dx * cw)), y = Math.max(10, Math.min(PLANE_H - 280, y0 + dy * ch));
    if (free(x, y)) return [Math.round(x), Math.round(y)];
  }
  return [Math.round(x0), Math.round(y0)];
}

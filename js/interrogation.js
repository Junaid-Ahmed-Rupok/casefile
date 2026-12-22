// CASEFILE — Interrogation Room: Ask, Press, Challenge and Compare, with typewriter dialogue.
import { esc, icon, openModal, announce } from './navigation.js';

const SPEED = { slow: 20, normal: 35, fast: 70, instant: Infinity };
const APPROACHES = [['neutral', 'Neutral'], ['direct', 'Direct'], ['documents', 'Documents'], ['patient', 'Patient'], ['candid', 'Candid'], ['gentle', 'Gentle']];
const MODES = [['ask', 'Ask'], ['press', 'Press'], ['challenge', 'Challenge'], ['compare', 'Compare']];

let typer = null;
let queue = [];
let pick = { stmt: null, evidence: [], other: null };

function speed(app) { return SPEED[app.settings.get('dialogueSpeed')] ?? 35; }

export const interrogation = {
  live: [],
  render(el, app) {
    const e = app.engine;
    const sid = e.run.ui.subject;
    if (!sid || !e.data.people[sid]) return this.renderPicker(el, app);
    this.renderRoom(el, app, sid);
  },
  leave() { if (typer) { typer.finish(); typer = null; } queue = []; },

  renderPicker(el, app) {
    const e = app.engine;
    app.audio.setScene('case');
    el.innerHTML = `<div style="padding:1.25rem clamp(.9rem,2.5vw,2rem) 4rem"><div class="sec-head"><div><span class="eyebrow">Choose who to question</span><h2>Interrogation Room</h2></div></div>
      <p class="muted" style="max-width:62ch">Ask about topics, press a specific line, challenge a statement with the evidence that disproves it, or compare it with someone else's account. Each person responds best to one approach, but nothing essential is locked behind it, and every question can be asked again.</p>
      <div class="int-pick">${e.data.personOrder.map(id => { const p = e.data.people[id]; const asked = (e.data.dialogue[id].questions || []).filter(q => e.run.asked[q.id]).length; return `<button type="button" class="int-person" data-person="${id}" data-key="ip-${id}"><img src="${esc(p.portraits[e.run.expressions[id] || 'neutral'])}" alt=""><div class="ip-body"><div class="ip-name">${esc(p.name)}</div><div class="ip-role">${esc(p.role === 'witness' ? 'Witness' : 'Suspect')} · ${asked} topics covered</div></div></button>`; }).join('')}</div></div>`;
    el.querySelectorAll('[data-person]').forEach(b => b.addEventListener('click', () => app.openInterrogation(b.dataset.person)));
  },

  renderRoom(el, app, sid) {
    const e = app.engine, p = e.data.people[sid], d = e.data.dialogue[sid];
    app.audio.setScene('interrogation');
    pick = { stmt: null, evidence: [], other: null };
    const expr = e.run.expressions[sid] || 'neutral';
    el.innerHTML = `<div class="int-room">
      <div class="int-stage">
        <div class="int-scene">
          <img class="room-bg" src="assets/images/interrogation-room.svg" alt="">
          <div class="lamp-cone"></div>
          <img class="subject" src="${esc(p.portraits[expr])}" alt="${esc(p.name)}, looking ${expr}" style="-webkit-mask-image:radial-gradient(ellipse 44% 62% at 50% 44%, #000 55%, transparent 100%);mask-image:radial-gradient(ellipse 44% 62% at 50% 44%, #000 55%, transparent 100%)">
          <div class="nameplate"><div class="n">${esc(p.name)}</div><div class="composure"><span>Composure</span><span class="bar" role="meter" aria-label="Composure" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${e.run.composure[sid]}"><span style="width:${e.run.composure[sid]}%"></span></span></div></div>
          <button type="button" class="btn small exit-btn" data-act="exit" data-key="exit">${icon('left')}Leave room</button>
        </div>
        <div class="dialogue" role="button" tabindex="0" aria-label="Dialogue. Press Enter to complete the line." data-key="dialogue">
          <div class="speaker"></div><div class="line" aria-live="polite"></div><div class="bonus"></div><div class="cont"></div>
        </div>
        <div class="int-controls">
          <div class="mode-tabs" role="group" aria-label="Interrogation mode">${MODES.map(([k, l]) => `<button type="button" class="btn" data-mode="${k}" data-key="mode-${k}" aria-pressed="${e.run.ui.intMode === k}">${l}</button>`).join('')}</div>
          <div class="approach"><span id="appr-lbl">Your approach</span><div class="seg" role="group" aria-labelledby="appr-lbl">${APPROACHES.map(([k, l]) => `<button type="button" data-approach="${k}" data-key="ap-${k}" aria-pressed="${(e.run.ui.approach || 'neutral') === k}">${l}</button>`).join('')}</div></div>
          <div class="mode-body"></div>
        </div>
      </div>
      <aside class="int-transcript" aria-label="Transcript"><h3>Transcript</h3><div class="tx-list"></div></aside>
    </div>`;
    this.el = el; this.app = app; this.sid = sid;
    const dlg = el.querySelector('.dialogue');
    dlg.addEventListener('click', () => this.advance());
    dlg.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); this.advance(); } });
    el.querySelector('[data-act="exit"]').addEventListener('click', () => { this.leave(); e.run.ui.subject = null; e.save(); this.render(el, app); el.querySelector(`[data-person="${sid}"]`)?.focus(); });
    el.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { e.run.ui.intMode = b.dataset.mode; e.save(); pick = { stmt: null, evidence: [], other: null }; el.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', x === b)); this.renderMode(); app.audio.play('button'); }));
    el.querySelectorAll('[data-approach]').forEach(b => b.addEventListener('click', () => { e.run.ui.approach = b.dataset.approach; e.save(); el.querySelectorAll('[data-approach]').forEach(x => x.setAttribute('aria-pressed', x === b)); announce(`Approach: ${b.textContent}`); }));
    this.renderTranscript();
    this.renderMode();
    const tx = e.run.transcripts[sid] || [];
    if (!tx.length) { this.say([{ who: p.name, text: e.t(d.intro) }]); e.pushTx(sid, { kind: 'them', text: e.t(d.intro) }); e.save(); this.renderTranscript(); }
    else { const last = [...tx].reverse().find(t => t.kind === 'them'); if (last) this.show(p.name, last.text, true); }
  },

  setExpression(expr) {
    const e = this.app.engine, p = e.data.people[this.sid];
    const img = this.el.querySelector('.subject');
    if (!img) return;
    if (!img.src.endsWith(p.portraits[expr])) { img.src = p.portraits[expr]; img.alt = `${p.name}, looking ${expr}`; }
    img.classList.remove('shift', 'shake'); void img.offsetWidth; img.classList.add(expr === 'shaken' ? 'shake' : 'shift');
    const bar = this.el.querySelector('.nameplate .bar');
    bar.setAttribute('aria-valuenow', e.run.composure[this.sid]); bar.firstElementChild.style.width = e.run.composure[this.sid] + '%';
  },

  // ---------- Dialogue playback ----------
  say(lines) { queue = lines.slice(); this.next(); },
  next() {
    if (typer) return;
    const l = queue.shift();
    if (!l) { this.el.querySelector('.cont').textContent = ''; return; }
    this.show(l.who, l.text, false, l.bonus);
  },
  show(who, text, instant, bonus) {
    const dlg = this.el.querySelector('.dialogue');
    dlg.querySelector('.speaker').textContent = who;
    const line = dlg.querySelector('.line');
    dlg.querySelector('.bonus').textContent = bonus ? '' : '';
    const cps = instant ? Infinity : speed(this.app);
    if (bonus) line.style.color = 'var(--amber)'; else line.style.color = '';
    if (!isFinite(cps) || this.app.reducedMotion()) { line.textContent = text; dlg.querySelector('.cont').textContent = queue.length ? 'Continue ▸' : ''; return; }
    let i = 0; const start = performance.now();
    line.innerHTML = '<span class="txt"></span><span class="cursor"></span>';
    const span = line.querySelector('.txt');
    const self = this;
    typer = { finish() { span.textContent = text; line.querySelector('.cursor')?.remove(); typer = null; dlg.querySelector('.cont').textContent = queue.length ? 'Continue ▸' : ''; } };
    const step = now => {
      if (!typer) return;
      const n = Math.min(text.length, Math.floor((now - start) / 1000 * cps));
      if (n !== i) { i = n; span.textContent = text.slice(0, i); if (i % 3 === 0) self.app.audio.play('type'); }
      if (i >= text.length) typer.finish(); else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },
  advance() { if (typer) typer.finish(); else this.next(); },

  playResult(res) {
    const e = this.app.engine, p = e.data.people[this.sid];
    const lines = res.lines.map(l => ({ who: p.name, text: l.text }));
    if (res.bonus) lines.push({ who: p.name, text: res.bonus, bonus: true });
    if (typer) typer.finish();
    this.say(lines);
    if (res.expression) this.setExpression(res.expression);
    this.renderTranscript();
  },

  // ---------- Transcript ----------
  renderTranscript() {
    const e = this.app.engine, sid = this.sid, p = e.data.people[sid];
    const list = this.el.querySelector('.tx-list');
    const tx = e.run.transcripts[sid] || [];
    list.innerHTML = tx.map((t, i) => {
      if (t.kind === 'sys') return `<div class="tx sys">${esc(t.text)}</div>`;
      if (t.kind === 'you') return `<div class="tx you"><div class="who">You</div>${esc(t.text)}</div>`;
      const st = t.stmt ? e.data.statements[t.stmt] : null;
      return `<div class="tx ${st ? 'stmt-line' : ''} ${st && st.revised ? 'revised' : ''}"><div class="who">${esc(p.short || p.name)}${st ? ' · statement' : ''}${t.bonus ? ' · personal' : ''}</div>${esc(t.text)}
        ${st ? `<div class="tx-acts">${st.press ? `<button type="button" class="btn small" data-tx-press="${t.stmt}" data-key="txp-${i}">Press</button>` : ''}<button type="button" class="btn small" data-tx-ch="${t.stmt}" data-key="txc-${i}">Challenge</button><button type="button" class="btn small" data-tx-board="${t.stmt}" data-key="txb-${i}">Board</button></div>` : ''}</div>`;
    }).join('') || '<p class="empty">Nothing said yet.</p>';
    list.scrollTop = list.scrollHeight;
    list.querySelectorAll('[data-tx-press]').forEach(b => b.addEventListener('click', () => this.doPress(b.dataset.txPress)));
    list.querySelectorAll('[data-tx-ch]').forEach(b => b.addEventListener('click', () => { e.run.ui.intMode = 'challenge'; pick = { stmt: b.dataset.txCh, evidence: [], other: null }; this.el.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', x.dataset.mode === 'challenge')); this.renderMode(true); this.el.querySelector('.mode-body [data-ev]')?.focus(); }));
    list.querySelectorAll('[data-tx-board]').forEach(b => b.addEventListener('click', () => this.app.sendToBoard(b.dataset.txBoard, 'statement')));
  },

  // ---------- Modes ----------
  renderMode(keep) {
    const e = this.app.engine, sid = this.sid, body = this.el.querySelector('.mode-body');
    const mode = e.run.ui.intMode || 'ask';
    const mine = e.knownStatements(sid);
    const stmtBtn = (id, attr) => { const s = e.data.statements[id]; return `<button type="button" class="q-btn" ${attr}="${id}" data-key="${attr}-${id}" aria-pressed="${pick.stmt === id || pick.other === id}"><span>“${esc(e.t(s.summary || s.text))}”</span>${s.revised ? '<span class="q-topic">REVISED</span>' : ''}</button>`; };
    if (mode === 'ask') {
      const qs = e.questionsFor(sid);
      const ev = e.knownEvidence();
      body.innerHTML = `<div class="q-list">${qs.map(q => `<button type="button" class="q-btn ${e.run.asked[q.id] ? 'asked' : 'is-new'}" data-qid="${q.id}" data-key="q-${q.id}"><span>${esc(q.label)}</span><span class="q-topic">${esc(q.topic || '')}${e.run.asked[q.id] ? ' ✓' : ''}</span></button>`).join('')}</div>
        <details style="margin-top:.4rem"><summary class="link-btn">Show them a piece of evidence</summary><div class="q-list" style="margin-top:.5rem">${ev.map(id => `<button type="button" class="q-btn" data-show="${id}" data-key="show-${id}"><span><b class="mono" style="color:var(--amber)">${id}</b> ${esc(e.data.evidence[id].title)}</span></button>`).join('')}</div></details>`;
      body.querySelectorAll('[data-qid]').forEach(b => b.addEventListener('click', () => { const r = e.ask(sid, b.dataset.qid, e.run.ui.approach || 'neutral'); if (r) { this.app.audio.play('button'); this.playResult(r); this.renderMode(true); } }));
      body.querySelectorAll('[data-show]').forEach(b => b.addEventListener('click', () => { const r = e.showEvidence(sid, b.dataset.show); if (r) { this.app.audio.play('select'); this.playResult(r); } }));
    } else if (mode === 'press') {
      const pressable = mine.filter(id => e.data.statements[id].press);
      body.innerHTML = `<p class="step-label">Choose a line to press. They will add detail, or shut down.</p>${pressable.length ? `<div class="q-list">${pressable.map(id => stmtBtn(id, 'data-press')).join('')}</div>` : '<p class="empty">No pressable lines yet. Ask some questions first.</p>'}`;
      body.querySelectorAll('[data-press]').forEach(b => b.addEventListener('click', () => this.doPress(b.dataset.press)));
    } else if (mode === 'challenge') {
      const ev = e.knownEvidence();
      body.innerHTML = `<p class="step-label">Step 1: choose the statement you will challenge.</p>${mine.length ? `<div class="q-list">${mine.map(id => stmtBtn(id, 'data-stmt')).join('')}</div>` : '<p class="empty">No statements yet. Ask some questions first.</p>'}
        ${pick.stmt ? `<p class="step-label" style="margin-top:.6rem">Step 2: choose the evidence that disproves it (one or two items).</p><div class="q-list">${ev.map(id => `<button type="button" class="q-btn" data-ev="${id}" data-key="ev-${id}" aria-pressed="${pick.evidence.includes(id)}"><span><b class="mono" style="color:var(--amber)">${id}</b> ${esc(e.data.evidence[id].title)}</span></button>`).join('')}</div>
        <div class="btn-row" style="margin-top:.6rem"><button type="button" class="btn primary" data-do-challenge data-key="do-ch" ${pick.evidence.length ? '' : 'disabled'}>${icon('contra')}Present the challenge</button></div>` : ''}<div class="feedback-slot" aria-live="polite"></div>`;
      body.querySelectorAll('[data-stmt]').forEach(b => b.addEventListener('click', () => { pick.stmt = b.dataset.stmt; pick.evidence = []; this.renderMode(true); body.querySelector('[data-ev]')?.focus(); }));
      body.querySelectorAll('[data-ev]').forEach(b => b.addEventListener('click', () => {
        const id = b.dataset.ev; const i = pick.evidence.indexOf(id);
        if (i >= 0) pick.evidence.splice(i, 1); else { pick.evidence.push(id); if (pick.evidence.length > 2) pick.evidence.shift(); }
        this.renderMode(true); body.querySelector(`[data-ev="${id}"]`)?.focus();
      }));
      body.querySelector('[data-do-challenge]')?.addEventListener('click', () => this.doChallenge());
    } else if (mode === 'compare') {
      const others = e.knownStatements().filter(id => e.data.statements[id].subject !== sid);
      body.innerHTML = `<p class="step-label">Step 1: choose one of their statements.</p>${mine.length ? `<div class="q-list">${mine.map(id => stmtBtn(id, 'data-cmp-a')).join('')}</div>` : '<p class="empty">No statements yet.</p>'}
        ${pick.stmt ? `<p class="step-label" style="margin-top:.6rem">Step 2: set it beside another person's testimony.</p>${others.length ? `<div class="q-list">${others.map(id => `<button type="button" class="q-btn" data-cmp-b="${id}" data-key="cb-${id}"><span><b>${esc(e.personName(e.data.statements[id].subject))}:</b> “${esc(e.t(e.data.statements[id].summary || e.data.statements[id].text))}”</span></button>`).join('')}</div>` : '<p class="empty">You have no other testimony yet.</p>'}` : ''}<div class="feedback-slot" aria-live="polite"></div>`;
      body.querySelectorAll('[data-cmp-a]').forEach(b => b.addEventListener('click', () => { pick.stmt = b.dataset.cmpA; this.renderMode(true); body.querySelector('[data-cmp-b]')?.focus(); }));
      body.querySelectorAll('[data-cmp-b]').forEach(b => b.addEventListener('click', () => {
        const r = e.compareTestimony(sid, pick.stmt, b.dataset.cmpB);
        if (!r) return;
        this.playResult(r);
        body.querySelector('.feedback-slot').innerHTML = r.contradiction ? `<div class="feedback good">Contradiction ${r.isNew ? 'logged' : 'already logged'}: ${esc(r.contradiction.title)}</div>` : `<div class="feedback">These accounts do not contradict each other on their own.</div>`;
      }));
    }
    if (!keep) body.querySelector('button')?.blur();
  },

  doPress(stmtId) {
    const e = this.app.engine;
    const r = e.press(this.sid, stmtId);
    if (!r) return;
    this.app.audio.play('button');
    this.playResult(r);
    this.renderMode(true);
  },

  doChallenge() {
    const e = this.app.engine;
    const r = e.challenge(this.sid, pick.stmt, pick.evidence);
    if (!r) return;
    this.playResult(r);
    const slot = this.el.querySelector('.feedback-slot');
    if (r.correct) {
      this.app.audio.play(r.contradiction && r.isNew ? 'sting' : 'select');
      if (slot) slot.innerHTML = `<div class="feedback good">${r.contradiction ? `${r.isNew ? 'Contradiction logged' : 'Already logged'}: <b>${r.contradiction.id} · ${esc(r.contradiction.title)}</b>. ` : 'The statement gives way. '}${r.revised ? `Revised statement: “${esc(r.revised.text)}”` : ''}${r.found.length ? ` New evidence: ${r.found.join(', ')}.` : ''}</div>`;
      pick = { stmt: null, evidence: [], other: null };
      setTimeout(() => this.renderModeKeepFeedback(slot && slot.innerHTML), 0);
    } else {
      this.app.audio.play('wrong');
      const html = `<div class="feedback bad">The challenge fails. Composure ${r.composure}.${r.feedback ? ` <br>${esc(r.feedback)}` : ''}</div>`;
      if (slot) slot.innerHTML = html;
      pick.evidence = [];
      setTimeout(() => this.renderModeKeepFeedback(html), 0);
    }
  },
  renderModeKeepFeedback(html) { this.renderMode(true); const s = this.el.querySelector('.feedback-slot'); if (s && html) s.innerHTML = html; },
};

// CASEFILE — application shell: boot, saves, menu, archive, profile, case lifecycle.
import * as storage from './storage.js';
import { loadIndex, loadCasePack, loadSolution } from './case-loader.js';
import { Engine, newRun, DIFFICULTY, formatElapsed } from './game-engine.js';
import { score } from './scoring.js';
import { newProfile, recordSubmission, rankPoints, rankFor, profileStats, ACHIEVEMENTS, RANKS } from './achievements.js';
import { Settings, renderSettings } from './settings.js';
import { AudioManager } from './audio.js';
import { Rain, toast, threadSnap, buildFingerprint, caseTransition } from './effects.js';
import { $, $$, esc, icon, showScreen, openModal, confirmModal, announce, focusFirst, Workstation, overview, topModal } from './navigation.js';
import { evidence } from './evidence.js';
import { suspects } from './suspects.js';
import { interrogation } from './interrogation.js';
import { board, sendToBoard } from './investigation-board.js';
import { timeline } from './timeline.js';
import { report, renderResults, renderReview } from './report.js';
import { Tutorial } from './tutorial.js';

const MODULES = { overview, evidence, suspects, interrogation, board, timeline, report };

class App {
  constructor() {
    this.settings = new Settings();
    this.settings.apply();
    this.audio = new AudioManager(this.settings);
    this.rain = new Rain($('#fx-canvas'), this.settings);
    this.engine = null;
    this.index = [];
    this.packs = {};
    this.profile = newProfile();
    this.tutorial = new Tutorial(this);
    this.pendingCase = null;
  }
  reducedMotion() { return this.settings.reducedMotion() || this.settings.get('animation') === 'off'; }
  toast(t, x, k, i) { toast(t, x, k, i); }

  // ---------- Boot ----------
  async boot() {
    const setProgress = buildFingerprint($('.fingerprint'));
    const bar = $('.loading-bar'), pct = $('.loading-pct');
    let p = 0;
    const progress = v => { p = Math.max(p, v); setProgress(p); bar.firstElementChild.style.width = Math.round(p * 100) + '%'; bar.setAttribute('aria-valuenow', Math.round(p * 100)); pct.textContent = Math.round(p * 100) + '%'; };
    progress(0.05);
    this.bindGlobal();
    try {
      this.index = await loadIndex();
      progress(0.25);
      const preload = ['assets/images/menu-skyline.svg', 'assets/images/menu-street.svg', 'assets/images/scene-office.svg', 'assets/images/interrogation-room.svg'];
      let n = 0;
      await Promise.all(preload.map(src => new Promise(r => { const i = new Image(); i.onload = i.onerror = () => { n++; progress(0.25 + 0.45 * n / preload.length); r(); }; i.src = src; })));
      const main = this.index.find(c => c.status === 'available' && !c.tutorial);
      if (main) this.packs[main.id] = await loadCasePack(main, f => progress(0.7 + 0.3 * f));
      progress(1);
    } catch (err) {
      console.warn(err);
      $('.loading-label').textContent = 'Could not load the case files. Serve the game over http (for example: python -m http.server 8000) and reload.';
      return;
    }
    await new Promise(r => setTimeout(r, this.reducedMotion() ? 0 : 250));
    if (!this.loadSaves()) return;
    const run = this.savedRun;
    if (run && run.ui && run.ui.screen === 'workstation') await this.resume(run, true);
    else this.showMenu();
  }

  // Validates stored data. Shows the recovery screen when something is damaged.
  loadSaves() {
    const prof = storage.read('profile'), run = storage.read('run');
    const damaged = [];
    if (!prof.ok) damaged.push('profile'); if (!run.ok) damaged.push('run');
    if (damaged.length) { this.showRecovery(damaged); return false; }
    this.profile = prof.value ? { ...newProfile(), ...prof.value } : newProfile();
    this.savedRun = run.value && run.value.status === 'open' && this.index.some(c => c.id === run.value.caseId) ? run.value : null;
    return true;
  }
  saveProfile() { this.profile.currentCase = this.engine && this.engine.run.status === 'open' && !this.engine.run.tutorial ? this.engine.run.caseId : (this.savedRun ? this.savedRun.caseId : null); storage.write('profile', this.profile); }
  reloadFromStorage() {
    this.settings = Object.assign(this.settings, { values: { ...this.settings.values, ...(storage.read('settings').value || {}) } });
    this.settings.apply(); this.audio.applyVolumes();
    this.loadSaves();
  }

  showRecovery(damaged) {
    const el = $('#screen-recovery');
    const backups = Object.fromEntries(damaged.map(k => [k, storage.readBackup(k)]));
    const canRestore = damaged.every(k => backups[k].ok && backups[k].value);
    el.innerHTML = `<div class="center-card"><div class="panel"><p class="eyebrow">Save recovery</p><h1 style="font-size:2.4rem">Your save looks damaged</h1>
      <p>CASEFILE could not read your ${damaged.map(k => (k === 'run' ? 'open case' : 'profile')).join(' and ')}. This can happen if the browser storage was edited or interrupted while saving.</p>
      ${canRestore ? '<p>A previous good copy is available. Restoring it returns you to the last state that saved cleanly.</p>' : '<p class="muted">No good backup is available for this part of the save.</p>'}
      <div class="btn-row">${canRestore ? `<button type="button" class="btn primary" data-rec="restore" data-autofocus>${icon('undo')}Restore the last good backup</button>` : ''}<button type="button" class="btn" data-rec="discard">${icon('trash')}Discard the damaged data</button></div></div></div>`;
    showScreen('recovery');
    focusFirst(el);
    el.querySelector('[data-rec="restore"]')?.addEventListener('click', () => { damaged.forEach(k => storage.restoreBackup(k)); if (this.loadSaves()) this.showMenu(); });
    el.querySelector('[data-rec="discard"]').addEventListener('click', () => { damaged.forEach(k => { storage.remove(k); storage.removeBackup(k); }); if (this.loadSaves()) this.showMenu(); });
  }

  bindGlobal() {
    const unlock = () => { this.audio.unlock(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(t => window.addEventListener(t, unlock, { capture: true, passive: true }));
    const mute = $('#mute-btn');
    const syncMute = () => { const m = this.settings.get('mute'); mute.setAttribute('aria-pressed', m); mute.setAttribute('aria-label', m ? 'Unmute sound' : 'Mute sound'); mute.querySelector('use').setAttribute('href', `assets/icons/icons.svg#${m ? 'mute' : 'sound'}`); };
    mute.addEventListener('click', () => { this.settings.set('mute', !this.settings.get('mute')); syncMute(); });
    this.settings.addEventListener('change', syncMute);
    syncMute();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.engine) this.engine.save(); this.saveProfile(); this.audio.suspend(); }
      else this.audio.resume();
    });
    window.addEventListener('pagehide', () => { if (this.engine) this.engine.save(); });
    setInterval(() => {
      if (!document.hidden && this.engine && document.body.dataset.screen === 'workstation' && !topModal()) {
        this.engine.tick(1000);
        if (Math.round(this.engine.run.elapsedMs / 1000) % 10 === 0) this.engine.save();
      }
    }, 1000);
    let wasMobile = matchMedia('(max-width: 899px)').matches, wasVertical = matchMedia('(max-width: 700px)').matches;
    window.addEventListener('resize', () => {
      const m = matchMedia('(max-width: 899px)').matches, v = matchMedia('(max-width: 700px)').matches;
      document.body.classList.toggle('ws-mobile', document.body.dataset.screen === 'workstation' && m);
      if ((v !== wasVertical) && this.ws && this.ws.current === 'timeline') this.ws.renderCurrent(true);
      wasMobile = m; wasVertical = v;
    });
    window.addEventListener('keydown', ev => {
      if (document.body.dataset.screen !== 'workstation' || topModal() || ev.ctrlKey || ev.metaKey) return;
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (ev.altKey && /^[1-7]$/.test(ev.key)) { ev.preventDefault(); this.ws.go(['overview', 'evidence', 'suspects', 'interrogation', 'board', 'timeline', 'report'][+ev.key - 1]); }
    });
  }

  // ---------- Menu ----------
  showMenu() {
    if (this.tutorial.active) this.tutorial.stop();
    if (this.engine) { this.engine.run.ui.screen = 'menu'; this.engine.save(); this.ws && this.ws.unmount(); this.engine = null; this.ws = null; }
    this.loadSaves();
    const el = $('#screen-menu');
    const run = this.savedRun;
    const entry = run && this.index.find(c => c.id === run.caseId);
    el.innerHTML = `<div class="menu-bg" aria-hidden="true"><div class="layer l-sky"><img src="assets/images/menu-skyline.svg" alt=""></div><div class="lamp-glow l1"></div><div class="lamp-glow l2"></div><div class="layer l-street"><img src="assets/images/menu-street.svg" alt=""></div><div class="fog"></div><div class="vignette"></div></div>
      <div class="menu-inner"><div class="menu-title">
        <img class="logo-mark" src="assets/icons/logo.svg" alt="">
        <h1>CASEFILE</h1><p class="subtitle">THE UNRELIABLE WITNESS</p><p class="tagline">“Truth is hidden between the lies.”</p>
        <ul class="menu-list" role="list">
          <li><button type="button" data-menu="new" data-autofocus><span>NEW INVESTIGATION</span><span class="sub">Choose a difficulty</span></button></li>
          <li><button type="button" data-menu="continue" ${run ? '' : 'aria-disabled="true"'}><span>CONTINUE CASE</span><span class="sub">${run ? `Case ${esc(entry.number)} · ${esc(DIFFICULTY[run.difficulty].label)} · ${formatElapsed(run.elapsedMs)}` : 'No open case'}</span></button></li>
          <li><button type="button" data-menu="archive"><span>CASE ARCHIVE</span></button></li>
          <li><button type="button" data-menu="profile"><span>INVESTIGATOR PROFILE</span><span class="sub">${esc(rankFor(rankPoints(this.profile)).rank.name)}</span></button></li>
          <li><button type="button" data-menu="settings"><span>SETTINGS</span></button></li>
        </ul></div>
        <div class="menu-foot"><span>Rain over Varnholt. ${this.profile.tutorialDone ? '' : 'New here? The prologue teaches you in two minutes.'}</span><span>Use the mute button at any time.</span></div></div>`;
    showScreen('menu');
    this.rain.start();
    this.audio.setScene('menu');
    const layers = el.querySelectorAll('.layer');
    el.onpointermove = this.reducedMotion() ? null : ev => { const x = ev.clientX / innerWidth - .5, y = ev.clientY / innerHeight - .5; layers[0].style.transform = `translate(${x * -10}px, ${y * -6}px) scale(1.02)`; layers[1].style.transform = `translate(${x * -24}px, ${y * -10}px) scale(1.04)`; };
    el.querySelectorAll('[data-menu]').forEach(b => b.addEventListener('click', () => {
      if (b.getAttribute('aria-disabled') === 'true') { announce('No open case.'); return; }
      this.audio.play('button');
      const k = b.dataset.menu;
      if (k === 'new') this.newInvestigation();
      if (k === 'continue') this.resume(this.savedRun);
      if (k === 'archive') this.showArchive();
      if (k === 'profile') this.showProfile();
      if (k === 'settings') this.openSettings();
    }));
    requestAnimationFrame(() => el.querySelector('[data-autofocus]').focus({ preventScroll: true }));
  }
  leaveMenu() { this.rain.stop(); }

  chooseDifficulty(title = 'New investigation') {
    return new Promise(res => {
      let cur = this.settings.get('defaultDifficulty');
      const body = document.createElement('div');
      body.innerHTML = `<p class="muted">The facts and the solution are the same at every level. Difficulty locks when the case begins.</p><div class="diff-options" role="radiogroup" aria-label="Difficulty">${Object.values(DIFFICULTY).map(d => `<button type="button" class="diff-option" role="radio" data-d="${d.id}" aria-checked="${cur === d.id}"><span class="d-dot"></span><span class="d-name">${d.label}</span><span class="d-desc">${esc(d.desc)} ${d.hints} hints.</span></button>`).join('')}</div>`;
      body.addEventListener('click', ev => { const b = ev.target.closest('[data-d]'); if (!b) return; cur = b.dataset.d; body.querySelectorAll('[data-d]').forEach(x => x.setAttribute('aria-checked', x === b)); });
      body.addEventListener('keydown', ev => { if (!['ArrowDown', 'ArrowUp'].includes(ev.key)) return; const bs = [...body.querySelectorAll('[data-d]')]; const i = bs.findIndex(x => x.dataset.d === cur); const n = bs[(i + (ev.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]; n.click(); n.focus(); ev.preventDefault(); });
      openModal({ title, body, onClose: v => res(v || null), actions: [{ label: 'Cancel', value: null }, { label: 'Open the case', primary: true, id: 'open-case', onClick: h => { h.close(cur); return true; } }] });
      setTimeout(() => body.querySelector(`[data-d="${cur}"]`).focus(), 30);
    });
  }

  async newInvestigation(caseId) {
    const entry = this.index.find(c => c.id === (caseId || this.nextCaseId()));
    const diff = await this.chooseDifficulty(`Case ${entry.number}: ${entry.title}`);
    if (!diff) return;
    if (this.savedRun && !(await confirmModal('Replace your open case?', 'Starting a new investigation closes the case you have open. Its progress will be lost.', 'Start new case', true))) return;
    if (!this.profile.tutorialDone) { this.pendingCase = { id: entry.id, difficulty: diff }; return this.startTutorial(this.pendingCase); }
    this.startCase(entry, diff);
  }
  nextCaseId() { const open = this.index.filter(c => c.status === 'available' && !c.tutorial); return (open.find(c => !(this.profile.cases[c.id] && this.profile.cases[c.id].completed)) || open[0]).id; }

  async getPack(entry) {
    if (!this.packs[entry.id]) this.packs[entry.id] = await loadCasePack(entry);
    return this.packs[entry.id];
  }

  async startCase(entry, difficulty, opts = {}) {
    const data = await this.getPack(entry);
    this.leaveMenu();
    await caseTransition(data.meta, this.settings);
    const run = newRun(data, difficulty, opts);
    if (!opts.tutorial) { storage.remove('run'); this.savedRun = run; }
    this.openWorkstation(data, run);
  }

  async resume(run, fromRefresh) {
    const entry = this.index.find(c => c.id === run.caseId);
    const data = await this.getPack(entry);
    this.leaveMenu();
    if (!fromRefresh) await caseTransition(data.meta, this.settings);
    this.openWorkstation(data, run);
  }

  openWorkstation(data, run) {
    if (this.engine && this.ws) this.ws.unmount();
    run.ui.screen = 'workstation';
    this.engine = new Engine(data, run, { save: r => { if (!r.tutorial) storage.write('run', r); } });
    this.bindEngine();
    this.engine.save();
    this.saveProfile();
    this.ws = new Workstation(this, MODULES);
    showScreen('workstation');
    this.ws.mount();
    if (run.tutorial) this.tutorial.start();
    if (!run.tutorial && this.profile.tutorialDone === false && !run.ui.tutorialOffered) { /* tutorial is offered from the menu flow */ }
  }

  bindEngine() {
    const e = this.engine;
    e.addEventListener('discover', ev => { const id = ev.detail.id; this.audio.play('discover'); toast('New evidence', `${id} · ${e.data.evidence[id].title}`, 'info', 'evidence'); announce(`New evidence: ${e.data.evidence[id].title}`); });
    e.addEventListener('contradiction', async ev => {
      const c = e.data.contradictions[ev.detail.id];
      this.audio.play('sting');
      await threadSnap(this.settings);
      toast(`Contradiction ${c.id}`, `${c.title}. ${c.conclusion}`, 'good', 'contra');
      announce(`Contradiction logged: ${c.title}. ${c.conclusion}`);
    });
    e.addEventListener('hint', () => toast('Hint used', 'It is saved in your notebook.', 'info', 'hint'));
  }

  // ---------- Navigation helpers used by sections ----------
  openEvidence(id) { const t = topModal(); if (t) t.close(); this.engine.run.ui.evidenceOpen = id; this.ws.go('evidence'); }
  openProfile(pid) { const t = topModal(); if (t) t.close(); this.engine.run.ui.profile = pid; this.ws.go('suspects'); }
  openInterrogation(pid) { const t = topModal(); if (t) t.close(); this.engine.run.ui.subject = pid; this.ws.go('interrogation'); }
  sendToBoard(ref, kind) {
    const ok = sendToBoard(this, ref, kind);
    this.audio.play('paper');
    toast(ok ? 'Pinned to the board' : 'Already on the board', this.engine.shortLabel(ref), 'info', 'board');
  }
  openCaseMenu() {
    const e = this.engine;
    openModal({ title: `Case ${e.data.meta.number}`, body: `<p class="muted">Your progress saves automatically.</p>`, actions: [
      { label: 'Settings', onClick: () => { this.openSettings(true); } },
      { label: e.run.tutorial ? 'Skip tutorial' : 'Save and return to the menu', onClick: () => { if (e.run.tutorial) this.skipTutorial(); else this.showMenu(); } },
      { label: 'Resume', primary: true }] });
  }

  // ---------- Settings ----------
  openSettings(fromCase) { this.settingsReturn = fromCase ? 'workstation' : 'menu'; this.leaveMenu(); renderSettings(this); showScreen('settings'); focusFirst($('#screen-settings')); }
  closeSettings() { if (this.settingsReturn === 'workstation' && this.engine) { showScreen('workstation'); this.ws.renderCurrent(false); } else this.showMenu(); }
  deleteCurrentCase() { storage.remove('run'); storage.removeBackup('run'); this.savedRun = null; if (this.engine && !this.engine.run.tutorial) { this.ws.unmount(); this.engine = null; this.settingsReturn = 'menu'; } this.saveProfile(); toast('Case deleted', 'Your open case was removed.', 'info'); }
  resetAll() { storage.clearAll(); this.profile = newProfile(); this.savedRun = null; this.engine = null; this.settings.reset(); this.audio.applyVolumes(); toast('Progress reset', 'Everything has been cleared.', 'info'); this.showMenu(); }

  // ---------- Tutorial ----------
  async startTutorial(pending) {
    this.pendingCase = pending;
    const entry = this.index.find(c => c.tutorial);
    if (!entry) return pending && this.startCase(this.index.find(c => c.id === pending.id), pending.difficulty);
    await this.startCase(entry, 'easy', { tutorial: true });
  }
  async skipTutorial() {
    this.tutorial.stop();
    const t = topModal(); if (t) t.close();
    this.profile.tutorialDone = true; this.saveProfile();
    if (this.ws) this.ws.unmount(); this.engine = null;
    const p = this.pendingCase; this.pendingCase = null;
    if (p) this.startCase(this.index.find(c => c.id === p.id), p.difficulty); else this.showMenu();
  }

  // ---------- Report submission ----------
  async submitReport() {
    const e = this.engine, run = e.run;
    const solution = await loadSolution(e.data.entry);
    run.submissions++;
    const result = score(e.data, solution, run);
    run.lastResult = { total: result.total, ending: result.ending };
    let earned = [];
    if (run.tutorial) {
      if (result.solved) { this.profile.tutorialDone = true; this.tutorial.stop(); }
    } else earned = recordSubmission(this.profile, e.data, run, result);
    if (result.ending === 'wrong') { run.incorrect.push(result.accused); run.report.culprit = null; }
    if (result.solved) { run.status = 'solved'; if (!run.tutorial) { storage.remove('run'); this.savedRun = null; } }
    e.save();
    e.emit('submitted', {});
    this.saveProfile();
    if (this.tutorial.active) this.tutorial.stop();
    const ctx = { data: e.data, run, result, solution, earned };
    this.lastCtx = ctx;
    this.audio.setScene('silent');
    renderResults(this, ctx);
    showScreen('results');
    focusFirst($('#screen-results'));
    if (result.solved) { this.audio.play('closed'); earned.forEach((id, i) => setTimeout(() => { const a = ACHIEVEMENTS.find(x => x.id === id); this.audio.play('achievement'); toast(`Achievement: ${a.title}`, a.desc, 'achievement'); }, 1600 + i * 900)); }
    else this.audio.play('wrong');
    if (run.tutorial && result.solved) {
      const box = document.createElement('div');
      box.className = 'panel'; box.style.cssText = 'max-width:1060px;margin:0 auto 2rem;border-color:var(--red)';
      box.innerHTML = `<p class="eyebrow">Prologue complete</p><h2 style="font-size:1.8rem">You are ready for a real case.</h2><p>You examined a scene, tagged evidence, challenged a statement, connected the board and filed a report. Every case works the same way, at a larger scale.</p><div class="btn-row"><button type="button" class="btn primary" data-tut="go">${icon('folder')}${this.pendingCase ? `Open Case ${esc(this.index.find(c => c.id === this.pendingCase.id).number)}` : 'Return to the menu'}</button></div>`;
      $('#screen-results .results').prepend(box);
      box.querySelector('[data-tut="go"]').addEventListener('click', () => this.skipTutorial());
      box.querySelector('[data-tut="go"]').focus();
    }
  }
  resultsAction(action, ctx) {
    if (action === 'reopen') { showScreen('workstation'); this.ws.go('report'); this.audio.setScene('case'); return; }
    if (ctx.run.tutorial && action !== 'reopen') { return this.skipTutorial(); }
    if (this.ws) { this.ws.unmount(); } this.engine = null; this.ws = null;
    if (action === 'menu') this.showMenu();
    if (action === 'archive') this.showArchive();
    if (action === 'profile') this.showProfile();
  }

  // ---------- Archive ----------
  showArchive(filter = 'all') {
    this.leaveMenu();
    this.loadSaves();
    const el = $('#screen-archive');
    const cases = this.index.filter(c => !c.tutorial);
    const statusOf = c => (c.status === 'locked' ? 'locked' : this.profile.cases[c.id] && this.profile.cases[c.id].completed ? 'completed' : 'available');
    const shown = cases.filter(c => filter === 'all' || statusOf(c) === filter || (['easy', 'normal', 'hard'].includes(filter) && this.profile.cases[c.id] && this.profile.cases[c.id].best && this.profile.cases[c.id].best[filter] != null));
    el.innerHTML = `<div class="page"><button type="button" class="btn ghost small back-btn" data-back>${icon('left')}Main menu</button>
      <div class="page-head"><h1>Case Archive</h1></div>
      <div class="filter-row ev-filters" role="group" aria-label="Filter cases">${[['all', 'All'], ['available', 'Available'], ['completed', 'Completed'], ['locked', 'Locked'], ['easy', 'Solved on Easy'], ['normal', 'Solved on Normal'], ['hard', 'Solved on Hard']].map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}</div>
      <div class="case-grid">${shown.map(c => {
        const st = statusOf(c), pc = this.profile.cases[c.id];
        const open = this.savedRun && this.savedRun.caseId === c.id;
        return `<article class="case-card ${st}"><div class="thumb"><img src="${esc(c.thumbnail)}" alt=""><span class="num">CASE ${esc(c.number)}</span></div><div class="body">
          <h3>${esc(c.title)}</h3><div class="meta"><span class="chip ${st === 'completed' ? 'found' : st === 'locked' ? 'locked' : 'doubtful'}">${icon(st === 'completed' ? 'check' : st === 'locked' ? 'lock' : 'folder')}${st === 'completed' ? 'Completed' : st === 'locked' ? (c.note || 'Locked') : open ? 'In progress' : 'Available'}</span><span class="chip untagged">${icon('clock')}${esc(c.playtime)}</span><span class="chip untagged">${esc(c.difficulty)}</span></div>
          ${c.blurb ? `<p class="muted" style="font-size:.92rem;margin:0">${esc(c.blurb)}</p>` : ''}
          ${pc && pc.bestScore != null ? `<p class="mono" style="margin:0">Best score: ${pc.bestScore}${pc.best ? ` (${Object.entries(pc.best).map(([d, s]) => `${DIFFICULTY[d].label} ${s}`).join(', ')})` : ''}</p>` : ''}
          <div class="actions">${st === 'locked' ? `<span class="muted">${esc(c.note || 'Locked')}</span>` : st === 'completed' ? `<button type="button" class="btn" data-review="${c.id}">${icon('eye')}Review</button><button type="button" class="btn primary" data-replay="${c.id}">${icon('play')}Replay</button>` : open ? `<button type="button" class="btn primary" data-continue="${c.id}">${icon('play')}Continue</button>` : `<button type="button" class="btn primary" data-start="${c.id}">${icon('play')}Open case</button>`}</div></div></article>`;
      }).join('') || '<p class="empty">No cases match this filter.</p>'}</div></div>`;
    showScreen('archive');
    focusFirst(el);
    el.querySelector('[data-back]').addEventListener('click', () => this.showMenu());
    el.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { this.showArchive(b.dataset.f); $(`#screen-archive [data-f="${b.dataset.f}"]`).focus(); }));
    el.querySelectorAll('[data-start],[data-replay]').forEach(b => b.addEventListener('click', () => this.newInvestigation(b.dataset.start || b.dataset.replay)));
    el.querySelectorAll('[data-continue]').forEach(b => b.addEventListener('click', () => this.resume(this.savedRun)));
    el.querySelectorAll('[data-review]').forEach(b => b.addEventListener('click', async () => {
      const entry = this.index.find(c => c.id === b.dataset.review);
      const data = await this.getPack(entry); const sol = await loadSolution(entry);
      openModal({ title: `Case ${entry.number}: ${entry.title}`, body: renderReview(data, sol, this.profile.cases[entry.id]), wide: true, actions: [{ label: 'Close', primary: true }] });
    }));
  }

  // ---------- Profile ----------
  showProfile() {
    this.leaveMenu();
    this.loadSaves();
    const el = $('#screen-profile');
    const st = profileStats(this.profile), pts = rankPoints(this.profile), rk = rankFor(pts);
    const current = this.savedRun ? this.index.find(c => c.id === this.savedRun.caseId) : null;
    el.innerHTML = `<div class="page"><button type="button" class="btn ghost small back-btn" data-back>${icon('left')}Main menu</button>
      <div class="page-head"><h1>Investigator Profile</h1></div>
      <div class="grid-2" style="margin-bottom:1rem"><div class="panel" style="background:linear-gradient(rgba(9,11,16,.65),rgba(9,11,16,.92)),url(assets/images/desk-corkboard.svg) center/cover"><p class="eyebrow">Rank</p><p class="display" style="font-size:2.4rem;margin:0">${esc(rk.rank.name)}</p><p class="mono">${pts} rank points${rk.next ? ` · ${rk.next.points - pts} to ${esc(rk.next.name)}` : ''}</p><div class="rank-bar" role="progressbar" aria-label="Progress to next rank" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(rk.progress * 100)}"><span style="width:${Math.round(rk.progress * 100)}%"></span></div>
        <p class="muted" style="font-size:.85rem;margin-top:.6rem">Rank points: best score × difficulty multiplier (Easy ×1, Normal ×1.25, Hard ×1.5), counted once per case per difficulty, plus 25 per achievement.</p></div>
        <div class="panel"><p class="eyebrow">Ranks</p><ul style="margin:0;padding-left:1.1rem">${RANKS.map(r => `<li style="${r.name === rk.rank.name ? 'color:var(--red-text);font-weight:600' : ''}">${esc(r.name)} · ${r.points}</li>`).join('')}</ul></div></div>
      <div class="stat-grid">
        <div class="stat"><div class="v">${st.completed}</div><div class="k">Completed cases</div></div>
        <div class="stat"><div class="v" style="font-size:1.3rem">${current ? `Case ${esc(current.number)}` : 'None'}</div><div class="k">Current case</div></div>
        <div class="stat"><div class="v">${st.accuracy}%</div><div class="k">Average accuracy</div></div>
        <div class="stat"><div class="v">${st.avgTimeMs ? formatElapsed(st.avgTimeMs) : '—'}</div><div class="k">Average completion time</div></div>
        <div class="stat"><div class="v">${st.evidence}</div><div class="k">Evidence discovered</div></div>
        <div class="stat"><div class="v">${st.incorrect}</div><div class="k">Incorrect accusations</div></div>
      </div>
      <h2 style="margin-top:1.6rem">Achievements · ${st.achievements} of ${ACHIEVEMENTS.length}</h2>
      <div class="ach-list">${ACHIEVEMENTS.map(a => { const got = this.profile.achievements[a.id]; return `<div class="ach ${got ? 'earned' : ''}"><span class="medal">${icon(got ? 'medal' : 'lock')}</span><div><b>${esc(a.title)}</b><p>${esc(a.desc)}${got ? ` Earned ${new Date(got.at).toLocaleDateString()}.` : ''}</p></div></div>`; }).join('')}</div></div>`;
    showScreen('profile');
    focusFirst(el);
    el.querySelector('[data-back]').addEventListener('click', () => this.showMenu());
  }
}

const app = new App();
window.__casefile = app; // exposed for automated tests
app.boot();

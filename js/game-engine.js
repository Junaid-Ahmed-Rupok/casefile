// CASEFILE — game engine. Holds the run state for one case and every rule that changes it.
// Contains no case-specific code: everything comes from the loaded case pack.
import { findByPair } from './contradictions.js';
import * as hints from './hints.js';

export const DIFFICULTY = {
  easy: { id: 'easy', label: 'Easy', hints: 9, threshold: 50, multiplier: 1.0, deductionFactor: 0.5, rows: [], feedback: 'explain', timeline: 'auto',
    desc: 'Key details highlighted, timeline conflicts flagged for you, challenge feedback explains what is missing.' },
  normal: { id: 'normal', label: 'Normal', hints: 5, threshold: 60, multiplier: 1.25, deductionFactor: 1, rows: ['normal'], feedback: 'nudge', timeline: 'select',
    desc: 'Plain records and natural testimony. Conflicts show once you select both entries. The intended experience.' },
  hard: { id: 'hard', label: 'Hard', hints: 2, threshold: 60, multiplier: 1.5, deductionFactor: 1, rows: ['normal', 'hard'], feedback: 'none', timeline: 'type',
    desc: 'Raw coded records, times implied through events, in-character replies only. You name each conflict yourself.' },
};
export const HINT_COST = [0, 2, 4, 7];
export const WRONG_ACCUSATION_COST = 10;
export const COMPOSURE_LOSS = 12;

export function newRun(caseData, difficulty, opts = {}) {
  const meta = caseData.meta;
  const run = {
    caseId: caseData.entry.id, difficulty, tutorial: !!opts.tutorial, startedAt: Date.now(), elapsedMs: 0, status: 'open',
    discovered: {}, statements: {}, tags: {}, notes: {}, contradictions: {}, asked: {}, transcripts: {}, composure: {}, expressions: {},
    rapport: {}, challenged: {}, hotspots: {}, examined: {}, seen: {},
    hints: { used: [], remaining: DIFFICULTY[difficulty].hints },
    board: { items: [], threads: [], zoom: 1, panX: 0, panY: 0, nextId: 1 },
    timeline: { mode: 'both', selected: [] },
    report: { culprit: null, motive: null, sequence: [], evidence: [], testimony: [], contradictions: [] },
    incorrect: [], submissions: 0, lastResult: null,
    ui: { screen: 'workstation', section: 'overview', subject: null, profile: null, evidenceOpen: null, intMode: 'ask', approach: 'neutral' },
  };
  const slots = (meta.report && meta.report.sequenceLength) || 5;
  run.report.sequence = Array(slots).fill(null);
  for (const pid of caseData.personOrder) { run.composure[pid] = 100; run.expressions[pid] = 'neutral'; run.transcripts[pid] = []; }
  for (const id of meta.startEvidence || []) run.discovered[id] = { at: 0, via: 'Initial case file' };
  for (const id of meta.startStatements || []) run.statements[id] = { at: 0 };
  return run;
}

export class Engine extends EventTarget {
  constructor(caseData, run, hooks = {}) {
    super();
    this.data = caseData;
    this.run = run;
    this.hooks = hooks; // { save(run), loadSolution() }
    this.diff = DIFFICULTY[run.difficulty];
  }

  emit(type, detail = {}) { this.dispatchEvent(new CustomEvent(type, { detail })); this.dispatchEvent(new CustomEvent('change', { detail: { type, ...detail } })); }
  save() { if (this.hooks.save) this.hooks.save(this.run); }
  touch(type, detail) { this.save(); this.emit(type, detail); }

  // ---------- Text ----------
  t(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return v.map(x => this.t(x)).join('\n');
    return v[this.run.difficulty] ?? v.normal ?? v.easy ?? v.hard ?? '';
  }

  // ---------- Conditions ----------
  check(c) {
    if (!c) return true;
    const r = this.run;
    if (c.all) return c.all.every(x => this.check(x));
    if (c.any) return c.any.some(x => this.check(x));
    if (c.not) return !this.check(c.not);
    if (c.evidence) return !!r.discovered[c.evidence];
    if (c.statement) return !!r.statements[c.statement];
    if (c.contradiction) return !!r.contradictions[c.contradiction];
    if (c.asked) return !!r.asked[c.asked];
    if (c.hotspot) return !!r.hotspots[c.hotspot];
    if (c.examined) return !!r.examined[c.examined];
    if (c.challenged) return !!r.challenged[c.challenged];
    if (c.section) return r.ui.section === c.section;
    if (c.subject) return r.ui.subject === c.subject;
    if (c.tag) return r.tags[c.tag.id] === c.tag.value;
    if (c.thread) return r.board.threads.length > 0;
    if (c.boardItem) return r.board.items.some(i => i.ref === c.boardItem);
    if (c.reportCulprit) return !!r.report.culprit;
    if (c.submitted) return r.submissions > 0;
    if (c.difficulty) return r.difficulty === c.difficulty;
    return false;
  }

  // ---------- Knowledge ----------
  isKnown(id) { return !!(this.run.discovered[id] || this.run.statements[id] || this.data.people[id]); }
  isEvidence(id) { return !!this.data.evidence[id]; }
  isStatement(id) { return !!this.data.statements[id]; }
  knownEvidence() { return Object.keys(this.run.discovered).filter(id => this.data.evidence[id]).sort(byId); }
  knownStatements(subject) {
    return Object.keys(this.run.statements).filter(id => this.data.statements[id] && (!subject || this.data.statements[id].subject === subject))
      .sort((a, b) => this.run.statements[a].at - this.run.statements[b].at);
  }
  label(id) {
    const d = this.data;
    if (d.evidence[id]) return `${id} · ${d.evidence[id].title}`;
    if (d.statements[id]) { const s = d.statements[id]; return `${d.people[s.subject].short || d.people[s.subject].name}: “${this.t(s.text)}”`; }
    if (d.people[id]) return d.people[id].name;
    if (d.contradictions[id]) return `${id} · ${d.contradictions[id].title}`;
    return id;
  }
  shortLabel(id) {
    const d = this.data;
    if (d.evidence[id]) return d.evidence[id].title;
    if (d.statements[id]) return this.t(d.statements[id].summary || d.statements[id].text);
    if (d.people[id]) return d.people[id].name;
    return id;
  }

  discover(id, via) {
    if (!this.data.evidence[id] || this.run.discovered[id]) return false;
    this.run.discovered[id] = { at: this.run.elapsedMs, via: via || 'Investigation' };
    this.emit('discover', { id });
    return true;
  }
  learnStatement(id) {
    if (!this.data.statements[id] || this.run.statements[id]) return false;
    this.run.statements[id] = { at: this.run.elapsedMs };
    this.emit('statement', { id });
    return true;
  }

  // ---------- Scene and examination ----------
  searchHotspot(hsId) {
    const hs = (this.data.meta.scene.hotspots || []).find(h => h.id === hsId);
    if (!hs) return null;
    const first = !this.run.hotspots[hsId];
    this.run.hotspots[hsId] = true;
    const found = (hs.reveals || []).filter(id => this.discover(id, `Scene: ${hs.label}`));
    this.touch('hotspot', { id: hsId, found, first });
    return { hotspot: hs, found, text: this.t(hs.text) };
  }

  examine(evId, exId) {
    const ev = this.data.evidence[evId];
    if (!ev || !this.run.discovered[evId]) return null;
    const ex = (ev.examine || []).find(x => x.id === exId);
    if (!ex || !this.check(ex.requires)) return null;
    this.run.examined[exId] = true;
    const found = (ex.reveals || []).filter(id => this.discover(id, `Examined ${evId}: ${ex.label}`));
    this.touch('examine', { id: exId, found });
    return { found, text: this.t(ex.text) };
  }
  availableExamines(evId) {
    const ev = this.data.evidence[evId];
    return (ev && ev.examine || []).filter(x => this.check(x.requires));
  }
  visibleRows(ev) {
    if (!ev.rows) return [];
    const allowed = new Set(['key', ...this.diff.rows]);
    return ev.rows.filter(r => allowed.has(r.level || 'key'));
  }

  setTag(id, value) {
    if (value === this.run.tags[id] || !value) delete this.run.tags[id]; else this.run.tags[id] = value;
    this.touch('tag', { id, value: this.run.tags[id] || null });
  }
  setNote(id, text) {
    if (text) this.run.notes[id] = text; else delete this.run.notes[id];
    this.save(); this.emit('note', { id });
  }
  markSeen(id) { if (!this.run.seen[id]) { this.run.seen[id] = true; this.save(); } }

  // ---------- Interrogation ----------
  questionsFor(subject) {
    const d = this.data.dialogue[subject];
    return (d && d.questions || []).filter(q => this.check(q.requires)).map(q => this.data.questions[q.id]);
  }
  pushTx(subject, entry) { (this.run.transcripts[subject] ||= []).push(entry); }
  personName(subject) { const p = this.data.people[subject]; return p.short || p.name; }

  resolveLines(subject, lines) {
    const out = [];
    for (const l of lines || []) {
      if (typeof l === 'object' && l && l.stmt) {
        const st = this.data.statements[l.stmt];
        this.learnStatement(l.stmt);
        out.push({ text: this.t(st.text), stmt: l.stmt });
      } else out.push({ text: this.t(l) });
    }
    return out;
  }

  ask(subject, qid, approach = 'neutral') {
    const q = this.data.questions[qid];
    if (!q || q.subject !== subject || !this.check(q.requires)) return null;
    const person = this.data.people[subject];
    this.run.asked[qid] = (this.run.asked[qid] || 0) + 1;
    this.pushTx(subject, { kind: 'you', text: this.t(q.ask || q.label) });
    const lines = this.resolveLines(subject, q.response);
    lines.forEach(l => this.pushTx(subject, { kind: 'them', text: l.text, stmt: l.stmt || null }));
    let bonus = null;
    if (q.bonus && approach === person.approach) {
      bonus = this.t(q.bonus);
      const list = (this.run.rapport[subject] ||= []);
      if (!list.includes(bonus)) list.push(bonus);
      this.pushTx(subject, { kind: 'them', text: bonus, bonus: true });
    }
    const found = (q.unlocks || []).filter(id => this.discover(id, `Questioned ${person.name}`));
    found.forEach(id => this.pushTx(subject, { kind: 'sys', text: `New evidence: ${this.label(id)}` }));
    this.run.expressions[subject] = q.expression || (this.run.composure[subject] < 50 ? 'guarded' : 'neutral');
    this.touch('dialogue', { subject, kind: 'ask', qid });
    return { lines, bonus, found, expression: this.run.expressions[subject] };
  }

  press(subject, stmtId) {
    const st = this.data.statements[stmtId];
    if (!st || st.subject !== subject || !this.run.statements[stmtId] || !st.press) return null;
    this.pushTx(subject, { kind: 'you', text: `Press: “${this.t(st.summary || st.text)}”` });
    const lines = this.resolveLines(subject, st.press.lines);
    lines.forEach(l => this.pushTx(subject, { kind: 'them', text: l.text, stmt: l.stmt || null }));
    const found = (st.press.unlocks || []).filter(id => this.discover(id, `Pressed ${this.data.people[subject].name}`));
    found.forEach(id => this.pushTx(subject, { kind: 'sys', text: `New evidence: ${this.label(id)}` }));
    this.run.expressions[subject] = st.press.expression || 'guarded';
    this.touch('dialogue', { subject, kind: 'press', stmtId });
    return { lines, found, shutdown: !!st.press.shutdown, expression: this.run.expressions[subject] };
  }

  showEvidence(subject, evId) {
    const d = this.data.dialogue[subject];
    if (!this.run.discovered[evId]) return null;
    this.pushTx(subject, { kind: 'you', text: `Shows ${this.label(evId)}` });
    const text = this.t((d.reactions || {})[evId] || d.unmoved);
    this.pushTx(subject, { kind: 'them', text });
    this.touch('dialogue', { subject, kind: 'show', evId });
    return { lines: [{ text }] };
  }

  challenge(subject, stmtId, evIds) {
    const d = this.data.dialogue[subject];
    const st = this.data.statements[stmtId];
    if (!st || st.subject !== subject || !this.run.statements[stmtId]) return null;
    evIds = (Array.isArray(evIds) ? evIds : [evIds]).filter(id => this.run.discovered[id]);
    if (!evIds.length) return null;
    this.pushTx(subject, { kind: 'you', text: `Challenges “${this.t(st.summary || st.text)}” with ${evIds.join(' + ')}` });
    const ch = (d.challenges || []).find(c => c.statement === stmtId && c.evidence.some(e => evIds.includes(e)));
    if (ch) {
      this.run.challenged[stmtId] = true;
      const lines = this.resolveLines(subject, ch.response);
      lines.forEach(l => this.pushTx(subject, { kind: 'them', text: l.text, stmt: l.stmt || null }));
      if (ch.revised) this.learnStatement(ch.revised);
      const found = (ch.unlocks || []).filter(id => this.discover(id, `Challenged ${this.data.people[subject].name}`));
      found.forEach(id => this.pushTx(subject, { kind: 'sys', text: `New evidence: ${this.label(id)}` }));
      this.run.expressions[subject] = ch.expression || 'shaken';
      let contradiction = null, isNew = false;
      if (ch.contradiction) {
        contradiction = this.data.contradictions[ch.contradiction];
        isNew = this.logContradiction(ch.contradiction, 'interrogation', true);
        if (isNew) this.pushTx(subject, { kind: 'sys', text: `Contradiction logged: ${contradiction.id} · ${contradiction.title}` });
      }
      const revised = ch.revised ? { id: ch.revised, text: this.t(this.data.statements[ch.revised].text) } : null;
      this.touch('dialogue', { subject, kind: 'challenge', correct: true });
      return { correct: true, lines, found, revised, contradiction, isNew, expression: this.run.expressions[subject] };
    }
    const evId = evIds[0];
    const rebuttal = this.t((d.reactions || {})[evId] || d.rebuttal);
    this.pushTx(subject, { kind: 'them', text: rebuttal });
    this.run.composure[subject] = Math.max(0, (this.run.composure[subject] ?? 100) - COMPOSURE_LOSS);
    this.run.expressions[subject] = 'guarded';
    let feedback = null;
    if (this.diff.feedback === 'explain') feedback = this.t(st.gap && st.gap.explain) || 'This item does not prove that claim false.';
    else if (this.diff.feedback === 'nudge') feedback = this.t(st.gap && st.gap.nudge) || 'Look for a record that speaks to this exact claim.';
    this.touch('dialogue', { subject, kind: 'challenge', correct: false });
    return { correct: false, lines: [{ text: rebuttal }], feedback, composure: this.run.composure[subject], expression: 'guarded' };
  }

  // Compare a statement by this subject with someone else's testimony.
  compareTestimony(subject, stmtId, otherId) {
    const d = this.data.dialogue[subject];
    if (!this.run.statements[stmtId] || !this.run.statements[otherId]) return null;
    const other = this.data.statements[otherId];
    this.pushTx(subject, { kind: 'you', text: `Compares their account with ${this.personName(other.subject)}: “${this.t(other.summary || other.text)}”` });
    const text = this.t((d.compare || {})[other.subject] || d.compareDefault);
    this.pushTx(subject, { kind: 'them', text });
    const res = this.testPair(stmtId, otherId, 'interrogation');
    this.touch('dialogue', { subject, kind: 'compare' });
    return { lines: [{ text }], ...res };
  }

  // ---------- Contradictions ----------
  logContradiction(cid, via, silent) {
    if (this.run.contradictions[cid]) return false;
    this.run.contradictions[cid] = { at: this.run.elapsedMs, via };
    this.save();
    this.emit('contradiction', { id: cid, via });
    return true;
  }
  // Tests two known items against each other. Returns { contradiction, isNew } or { contradiction:null }.
  testPair(a, b, via, opts = {}) {
    if (!this.isKnown(a) || !this.isKnown(b)) return { contradiction: null, reason: 'unknown' };
    const c = findByPair(this.data, a, b);
    if (!c) return { contradiction: null };
    if (opts.type && c.type !== opts.type) return { contradiction: null, wrongType: true, candidate: c.id };
    const isNew = this.logContradiction(c.id, via);
    return { contradiction: c, isNew };
  }
  foundContradictions() { return Object.keys(this.run.contradictions).sort((a, b) => this.run.contradictions[a].at - this.run.contradictions[b].at); }

  // ---------- Hints ----------
  hintState() { return hints.state(this); }
  useHint() {
    const s = hints.state(this);
    if (!s.available) return null;
    const cost = hints.cost(s.level, this.run.difficulty);
    const entry = { step: s.step ? s.step.id : null, level: s.level, text: s.text, cost, at: this.run.elapsedMs };
    this.run.hints.used.push(entry);
    this.run.hints.remaining--;
    this.touch('hint', entry);
    return entry;
  }

  // ---------- Board ----------
  boardSnapshot() { const b = this.run.board; return JSON.stringify({ items: b.items, threads: b.threads, nextId: b.nextId }); }
  boardRestore(json) { const s = JSON.parse(json); Object.assign(this.run.board, s); this.touch('board', {}); }
  addToBoard(ref, kind, x, y, text) {
    const b = this.run.board;
    if (ref && b.items.some(i => i.ref === ref)) return b.items.find(i => i.ref === ref);
    const item = { id: 'b' + (b.nextId++), ref: ref || null, kind, x: Math.round(x), y: Math.round(y), rot: +(Math.random() * 4 - 2).toFixed(1) };
    if (kind === 'note') item.text = text || '';
    b.items.push(item);
    this.touch('board', { add: item.id });
    return item;
  }

  // ---------- Report ----------
  setReport(patch) { Object.assign(this.run.report, patch); this.touch('report', {}); }

  // ---------- Time ----------
  tick(ms) { if (this.run.status === 'open') { this.run.elapsedMs += ms; this.emit('tick', {}); } }
}

function byId(a, b) { return a.localeCompare(b, undefined, { numeric: true }); }

export function formatElapsed(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(sec).padStart(2, '0');
}

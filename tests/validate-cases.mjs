// CASEFILE — case data validator.
// Confirms that every ID resolves, every item is obtainable, every contradiction is provable,
// and the solution can reach full marks. Run: node tests/validate-cases.mjs
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJSON = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
let failures = 0, checks = 0;
const fail = (c, msg) => { failures++; console.error(`  ✗ [${c}] ${msg}`); };
const ok = () => { checks++; };

function collectIds(cond, out = []) {
  if (!cond || typeof cond !== 'object') return out;
  for (const [k, v] of Object.entries(cond)) {
    if (['all', 'any'].includes(k)) v.forEach(x => collectIds(x, out));
    else if (k === 'not') collectIds(v, out);
    else if (['evidence', 'statement', 'contradiction', 'asked', 'hotspot', 'examined', 'challenged', 'boardItem'].includes(k)) out.push([k, v]);
    else if (k === 'tag') out.push(['evidence|statement', v.id]);
  }
  return out;
}

function validateCase(entry) {
  const c = entry.id;
  const base = `data/${entry.folder}/`;
  for (const f of ['case', 'suspects', 'evidence', 'dialogue', 'timeline', 'hints', 'solution']) {
    if (!existsSync(join(ROOT, base + f + '.json'))) { fail(c, `missing ${f}.json`); return; }
  }
  const meta = readJSON(base + 'case.json');
  const people = Object.fromEntries(readJSON(base + 'suspects.json').people.map(p => [p.id, p]));
  const evidence = Object.fromEntries(readJSON(base + 'evidence.json').items.map(e => [e.id, e]));
  const dialogue = readJSON(base + 'dialogue.json').subjects;
  const timeline = readJSON(base + 'timeline.json');
  const hints = readJSON(base + 'hints.json');
  const sol = readJSON(base + 'solution.json');
  const statements = {}, questions = {};
  for (const [sid, d] of Object.entries(dialogue)) {
    if (!people[sid]) fail(c, `dialogue subject ${sid} is not a person`);
    for (const [id, s] of Object.entries(d.statements || {})) { if (statements[id]) fail(c, `duplicate statement ${id}`); statements[id] = { ...s, subject: sid }; }
    for (const q of d.questions || []) { if (questions[q.id]) fail(c, `duplicate question ${q.id}`); questions[q.id] = { ...q, subject: sid }; }
  }
  const contradictions = Object.fromEntries((meta.contradictions || []).map(x => [x.id, x]));
  const hotspots = Object.fromEntries(meta.scene.hotspots.map(h => [h.id, h]));
  const examines = {};
  for (const e of Object.values(evidence)) for (const x of e.examine || []) examines[x.id] = { ...x, parent: e.id };
  const isItem = id => !!(evidence[id] || statements[id] || people[id]);
  const resolve = (kind, id) => {
    const tables = { evidence, statement: statements, contradiction: contradictions, asked: questions, hotspot: hotspots, examined: examines, challenged: statements, boardItem: { ...evidence, ...statements, ...people } };
    if (kind === 'evidence|statement') return !!(evidence[id] || statements[id]);
    return !!(tables[kind] && tables[kind][id]);
  };
  const checkCond = (where, cond) => { for (const [k, id] of collectIds(cond)) { ok(); if (!resolve(k, id)) fail(c, `${where}: unknown ${k} "${id}"`); } };

  // ---- 1. Every ID resolves ----
  for (const id of meta.startEvidence || []) { ok(); if (!evidence[id]) fail(c, `startEvidence ${id} unknown`); }
  for (const h of meta.scene.hotspots) for (const id of h.reveals || []) { ok(); if (!evidence[id]) fail(c, `hotspot ${h.id} reveals unknown ${id}`); }
  for (const e of Object.values(evidence)) {
    for (const p of e.people || []) { ok(); if (!people[p]) fail(c, `${e.id}.people: unknown ${p}`); }
    for (const r of e.related || []) { ok(); if (!evidence[r]) fail(c, `${e.id}.related: unknown ${r}`); }
    for (const x of e.examine || []) { checkCond(`${e.id} examine ${x.id}`, x.requires); for (const id of x.reveals || []) { ok(); if (!evidence[id]) fail(c, `${e.id} examine reveals unknown ${id}`); } }
    ok(); if (!e.visual || !existsSync(join(ROOT, e.visual))) fail(c, `${e.id} visual missing: ${e.visual}`);
    ok(); if (!['physical', 'digital', 'financial', 'testimonial', 'forensic', 'environmental'].includes(e.category)) fail(c, `${e.id} bad category ${e.category}`);
  }
  for (const p of Object.values(people)) {
    for (const k of ['neutral', 'guarded', 'shaken']) { ok(); if (!p.portraits || !existsSync(join(ROOT, p.portraits[k]))) fail(c, `${p.id} portrait ${k} missing`); }
    for (const f of p.fields || []) for (const s of f.stages || []) checkCond(`${p.id}.${f.key}`, s.when);
    ok(); if (!dialogue[p.id]) fail(c, `${p.id} has no dialogue`);
  }
  for (const [sid, d] of Object.entries(dialogue)) {
    for (const q of d.questions || []) {
      checkCond(`question ${q.id}`, q.requires);
      for (const l of q.response || []) if (l && l.stmt) { ok(); if (!statements[l.stmt]) fail(c, `${q.id} references unknown statement ${l.stmt}`); else if (statements[l.stmt].subject !== sid) fail(c, `${q.id} uses another subject's statement ${l.stmt}`); }
      for (const id of q.unlocks || []) { ok(); if (!evidence[id]) fail(c, `${q.id} unlocks unknown ${id}`); }
    }
    for (const [id, s] of Object.entries(d.statements || {})) {
      for (const l of (s.press && s.press.lines) || []) if (l && l.stmt) { ok(); if (!statements[l.stmt]) fail(c, `${id} press references unknown ${l.stmt}`); }
      for (const u of (s.press && s.press.unlocks) || []) { ok(); if (!evidence[u]) fail(c, `${id} press unlocks unknown ${u}`); }
    }
    for (const ch of d.challenges || []) {
      ok(); if (!statements[ch.statement] || statements[ch.statement].subject !== sid) fail(c, `challenge on unknown/foreign statement ${ch.statement}`);
      for (const e of ch.evidence) { ok(); if (!evidence[e]) fail(c, `challenge ${ch.statement} uses unknown evidence ${e}`); }
      if (ch.revised) { ok(); if (!statements[ch.revised]) fail(c, `challenge revised unknown ${ch.revised}`); }
      for (const u of ch.unlocks || []) { ok(); if (!evidence[u]) fail(c, `challenge unlocks unknown ${u}`); }
      if (ch.contradiction) {
        ok();
        const con = contradictions[ch.contradiction];
        if (!con) fail(c, `challenge names unknown contradiction ${ch.contradiction}`);
        else for (const e of ch.evidence) {
          ok(); if (!con.pairs.some(p => (p[0] === ch.statement && p[1] === e) || (p[1] === ch.statement && p[0] === e))) fail(c, `challenge ${ch.statement}+${e} logs ${con.id} but that pair is not defined on it`);
        }
      }
    }
    for (const k of Object.keys(d.reactions || {})) { ok(); if (!evidence[k]) fail(c, `${sid} reaction to unknown ${k}`); }
    for (const k of Object.keys(d.compare || {})) { ok(); if (!people[k]) fail(c, `${sid} compare to unknown person ${k}`); }
  }
  for (const con of Object.values(contradictions)) {
    ok(); if (!['place', 'time', 'act', 'record'].includes(con.type)) fail(c, `${con.id} bad type ${con.type}`);
    for (const p of con.pairs) for (const id of p) { ok(); if (!isItem(id)) fail(c, `${con.id} pair uses unknown ${id}`); }
  }
  const lanes = new Set(timeline.lanes.map(l => l.id));
  const locs = new Set((meta.locations || []).map(l => l.id));
  for (const t of timeline.entries) {
    ok(); if (!lanes.has(t.lane)) fail(c, `timeline ${t.id} unknown lane ${t.lane}`);
    if (t.ref) { ok(); if (!isItem(t.ref)) fail(c, `timeline ${t.id} unknown ref ${t.ref}`); }
    if (t.loc) { ok(); if (!locs.has(t.loc)) fail(c, `timeline ${t.id} unknown location ${t.loc}`); }
    checkCond(`timeline ${t.id}`, t.requires);
    if (t.laneIf) { checkCond(`timeline ${t.id} laneIf`, t.laneIf.when); ok(); if (!lanes.has(t.laneIf.lane)) fail(c, `timeline ${t.id} laneIf lane`); }
    ok(); if (!/^\d\d:\d\d$/.test(t.start) || (t.end && !/^\d\d:\d\d$/.test(t.end))) fail(c, `timeline ${t.id} bad time`);
  }
  for (const tr of meta.travel || []) { ok(); if (!locs.has(tr.a) || !locs.has(tr.b)) fail(c, `travel ${tr.a}-${tr.b} unknown location`); }
  for (const s of hints.steps) { checkCond(`hint ${s.id}`, s.done); ok(); if (!Array.isArray(s.levels) || s.levels.length !== 3) fail(c, `hint ${s.id} needs 3 levels`); }
  if (meta.tutorial) for (const s of meta.tutorial.steps) checkCond(`tutorial ${s.id}`, s.waitFor);

  // ---- Solution ----
  ok(); if (!people[sol.culprit]) fail(c, `solution culprit unknown`);
  ok(); if (!(meta.motives || []).some(m => m.id === sol.motive)) fail(c, `solution motive unknown`);
  const evIds = new Set((meta.reportEvents || []).map(e => e.id));
  for (const id of sol.sequence) { ok(); if (!evIds.has(id)) fail(c, `solution sequence unknown event ${id}`); }
  ok(); if (sol.sequence.length !== (meta.report.sequenceLength || 0)) fail(c, `sequence length ${sol.sequence.length} ≠ report.sequenceLength`);
  for (const id of sol.evidenceKey) { ok(); if (!evidence[id]) fail(c, `evidenceKey unknown ${id}`); }
  for (const k of sol.testimonyKey || []) for (const id of k.statements) { ok(); if (!statements[id]) fail(c, `testimonyKey unknown ${id}`); }
  for (const id of sol.contradictionKey) { ok(); if (!contradictions[id]) fail(c, `contradictionKey unknown ${id}`); }
  for (const id of Object.keys(sol.exonerations || {})) { ok(); if (!people[id]) fail(c, `exoneration for unknown ${id}`); }
  for (const p of Object.values(people)) if (p.id !== sol.culprit && p.role === 'suspect') { ok(); if (!sol.exonerations[p.id]) fail(c, `no exoneration for innocent suspect ${p.id}`); }
  for (const id of Object.keys(evidence)) { ok(); if (!sol.classes[id]) fail(c, `no true class for ${id}`); }
  const P = sol.points;
  const max = (P.culprit || 0) + (P.motive || 0) + (P.sequencePer || 0) * sol.sequence.length + (P.evidenceMax || 0)
    + (sol.testimonyKey || []).reduce((s, k) => s + k.points, 0) + (P.contradictionMax || 0);
  ok(); if (max !== 100) fail(c, `maximum score is ${max}, expected 100`);
  ok(); if (P.evidenceMax && P.evidencePer * Math.min(meta.report.evidenceCount, sol.evidenceKey.length) < P.evidenceMax) fail(c, 'evidence section cannot reach its maximum');
  ok(); if (P.contradictionMax && P.contradictionPer * Math.min(meta.report.contradictionCount, sol.contradictionKey.length) < P.contradictionMax) fail(c, 'contradiction section cannot reach its maximum');

  // ---- 2. Reachability: every item obtainable, every contradiction provable ----
  const R = { evidence: new Set(meta.startEvidence || []), statement: new Set(meta.startStatements || []), asked: new Set(), hotspot: new Set(), examined: new Set(), contradiction: new Set(), challenged: new Set() };
  const has = (k, id) => R[k] && R[k].has(id);
  const sat = cond => {
    if (!cond) return true;
    if (cond.all) return cond.all.every(sat);
    if (cond.any) return cond.any.some(sat);
    if (cond.not) return true;
    for (const k of ['evidence', 'statement', 'contradiction', 'asked', 'hotspot', 'examined', 'challenged']) if (cond[k]) return has(k, cond[k]);
    return true;
  };
  const add = (k, id) => { if (!R[k].has(id)) { R[k].add(id); return true; } return false; };
  let changed = true, guard = 0;
  while (changed && guard++ < 200) {
    changed = false;
    for (const h of Object.values(hotspots)) { changed = add('hotspot', h.id) || changed; for (const id of h.reveals) changed = add('evidence', id) || changed; }
    for (const x of Object.values(examines)) if (has('evidence', x.parent) && sat(x.requires)) { changed = add('examined', x.id) || changed; for (const id of x.reveals) changed = add('evidence', id) || changed; }
    for (const q of Object.values(questions)) if (sat(q.requires)) {
      changed = add('asked', q.id) || changed;
      for (const l of q.response) if (l && l.stmt) changed = add('statement', l.stmt) || changed;
      for (const id of q.unlocks || []) changed = add('evidence', id) || changed;
    }
    for (const s of Object.values(statements)) if (has('statement', s.id || '') || false) {}
    for (const [id, s] of Object.entries(statements)) if (has('statement', id) && s.press) {
      for (const l of s.press.lines) if (l && l.stmt) changed = add('statement', l.stmt) || changed;
      for (const u of s.press.unlocks || []) changed = add('evidence', u) || changed;
    }
    for (const d of Object.values(dialogue)) for (const ch of d.challenges || []) {
      if (has('statement', ch.statement) && ch.evidence.some(e => has('evidence', e))) {
        changed = add('challenged', ch.statement) || changed;
        if (ch.revised) changed = add('statement', ch.revised) || changed;
        for (const u of ch.unlocks || []) changed = add('evidence', u) || changed;
        if (ch.contradiction) changed = add('contradiction', ch.contradiction) || changed;
      }
    }
    for (const con of Object.values(contradictions)) if (con.pairs.some(p => p.every(id => has('evidence', id) || has('statement', id) || people[id]))) changed = add('contradiction', con.id) || changed;
  }
  for (const id of Object.keys(evidence)) { ok(); if (!has('evidence', id)) fail(c, `evidence ${id} is not obtainable`); }
  for (const id of Object.keys(contradictions)) { ok(); if (!has('contradiction', id)) fail(c, `contradiction ${id} is not provable`); }
  for (const q of Object.values(questions)) { ok(); if (!has('asked', q.id)) fail(c, `question ${q.id} can never be asked`); }
  for (const id of Object.keys(statements)) { ok(); if (!has('statement', id)) fail(c, `statement ${id} can never be heard`); }
  for (const s of hints.steps) { ok(); if (!sat(s.done)) fail(c, `hint step ${s.id} can never complete`); }
  for (const k of sol.testimonyKey || []) { ok(); if (!k.statements.some(id => has('statement', id))) fail(c, `testimony key "${k.label}" cannot be selected`); }

  // ---- 3. Case writing standards (not for the tutorial) ----
  if (!entry.tutorial) {
    for (const p of Object.values(people)) {
      const d = dialogue[p.id];
      const nq = (d.questions || []).length;
      const pressable = Object.values(d.statements || {}).filter(s => s.press).length;
      const reactions = Object.keys(d.reactions || {}).length;
      const minQ = p.role === 'witness' ? 6 : 8;
      ok(); if (nq < minQ) fail(c, `${p.name} has ${nq} questions, needs ${minQ}`);
      if (p.role === 'suspect') { ok(); if (pressable < 3) fail(c, `${p.name} has ${pressable} pressable lines, needs 3`); }
      ok(); if (reactions < Object.keys(evidence).length) fail(c, `${p.name} reacts to ${reactions} of ${Object.keys(evidence).length} items`);
      const texts = Object.values(d.reactions || {});
      ok(); if (new Set(texts).size !== texts.length) fail(c, `${p.name} has duplicate reactions`);
    }
  }
  console.log(`  ${c}: ${Object.keys(evidence).length} evidence, ${Object.keys(statements).length} statements, ${Object.keys(questions).length} questions, ${Object.keys(contradictions).length} contradictions`);
}

console.log('CASEFILE case validator');
const index = readJSON('data/cases.json').cases;
for (const entry of index) {
  if (!entry.thumbnail || !existsSync(join(ROOT, entry.thumbnail))) fail(entry.id, `thumbnail missing: ${entry.thumbnail}`);
  if (entry.status === 'locked' || !entry.folder) continue;
  validateCase(entry);
}
console.log(failures ? `\nFAILED: ${failures} problem(s) across ${checks} checks.` : `\nPASSED: ${checks} checks, 0 problems.`);
process.exit(failures ? 1 : 0);

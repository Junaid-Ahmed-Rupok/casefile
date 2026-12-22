// CASEFILE — engine playthrough. Solves every case on Easy, Normal and Hard through the game engine,
// using only actions a player can take, and checks every innocent accusation.
// Run: node tests/playthrough.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.fetch = async path => {
  try { const text = readFileSync(join(ROOT, path), 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(text) }; }
  catch (e) { return { ok: false, status: 404, json: async () => ({}) }; }
};
const { loadIndex, loadCasePack, loadSolution } = await import('../js/case-loader.js');
const { Engine, newRun } = await import('../js/game-engine.js');
const { score } = await import('../js/scoring.js');
const { newProfile, recordSubmission, rankPoints, rankFor } = await import('../js/achievements.js');

let failures = 0;
const check = (cond, msg) => { if (cond) console.log('  ✓ ' + msg); else { failures++; console.error('  ✗ ' + msg); } };

// Plays like a thorough investigator: searches the scene, examines everything, asks every question,
// presses every line, and makes every challenge the case supports. No hints are used.
function investigate(e) {
  const d = e.data;
  for (const h of d.meta.scene.hotspots) e.searchHotspot(h.id);
  let progress = true, rounds = 0;
  const tried = new Set();
  while (progress && rounds++ < 20) {
    const before = JSON.stringify([e.run.discovered, e.run.statements, e.run.asked, e.run.contradictions, e.run.examined]);
    for (const id of e.knownEvidence()) for (const x of e.availableExamines(id)) if (!e.run.examined[x.id]) e.examine(id, x.id);
    for (const pid of d.personOrder) {
      for (const q of e.questionsFor(pid)) if (!e.run.asked[q.id]) e.ask(pid, q.id, d.people[pid].approach);
      for (const sid of e.knownStatements(pid)) if (d.statements[sid].press) e.press(pid, sid);
      for (const ch of d.dialogue[pid].challenges || []) {
        if (!e.run.statements[ch.statement]) continue;
        const ev = ch.evidence.find(x => e.run.discovered[x]);
        if (ev && !tried.has(ch.statement + ':' + ev)) { e.challenge(pid, ch.statement, [ev]); tried.add(ch.statement + ':' + ev); }
      }
    }
    // Test every remaining defined pair through Compare, as a player would.
    for (const c of Object.values(d.contradictions)) for (const [a, b] of c.pairs) if (e.isKnown(a) && e.isKnown(b)) e.testPair(a, b, 'compare');
    progress = JSON.stringify([e.run.discovered, e.run.statements, e.run.asked, e.run.contradictions, e.run.examined]) !== before;
  }
}

function fillReport(e, sol, culprit) {
  const cfg = e.data.meta.report;
  const ev = sol.evidenceKey.filter(id => e.run.discovered[id]).slice(0, cfg.evidenceCount);
  const testimony = (sol.testimonyKey || []).map(k => ({ id: k.statements.find(id => e.run.statements[id]), cls: k.class })).filter(t => t.id);
  const contradictions = sol.contradictionKey.filter(id => e.run.contradictions[id]).slice(0, cfg.contradictionCount);
  e.setReport({ culprit: culprit || sol.culprit, motive: sol.motive, sequence: sol.sequence.slice(), evidence: ev, testimony, contradictions });
}

const index = await loadIndex();
for (const entry of index.filter(c => c.status !== 'locked' && c.folder)) {
  console.log(`\n${entry.id} · ${entry.title}`);
  const data = await loadCasePack(entry);
  const sol = await loadSolution(entry);
  const profile = newProfile();
  for (const diff of ['easy', 'normal', 'hard']) {
    const run = newRun(data, diff, { tutorial: !!entry.tutorial });
    const e = new Engine(data, run, {});
    investigate(e);
    const allEv = Object.keys(data.evidence).every(id => run.discovered[id]);
    const allC = Object.keys(data.contradictions).every(id => run.contradictions[id]);
    check(allEv, `${diff}: every evidence item found (${Object.keys(run.discovered).length}/${Object.keys(data.evidence).length})`);
    check(allC, `${diff}: every contradiction logged (${Object.keys(run.contradictions).length}/${Object.keys(data.contradictions).length})`);
    fillReport(e, sol);
    const r = score(data, sol, run);
    check(r.total === 100 && r.ending === 'closed', `${diff}: report scores ${r.total}/100 → ${r.ending}`);
    if (!entry.tutorial) {
      recordSubmission(profile, data, run, r);
    }
  }
  if (!entry.tutorial) {
    const ach = Object.keys(profile.achievements);
    check(ach.length === 5, `achievements earned across the three solves: ${ach.join(', ')}`);
    const pts = rankPoints(profile);
    check(rankFor(pts).rank.name === 'Senior Detective', `rank after all three difficulties: ${pts} points → ${rankFor(pts).rank.name}`);
  }
  // Every innocent suspect produces its own explanation and reopens the case.
  const innocents = data.personOrder.filter(id => data.people[id].role === 'suspect' && id !== sol.culprit);
  const texts = new Set();
  for (const pid of innocents) {
    const run = newRun(data, 'normal');
    const e = new Engine(data, run, {});
    investigate(e);
    fillReport(e, sol, pid);
    const r = score(data, sol, run);
    const ex = sol.exonerations[pid];
    check(r.ending === 'wrong' && !r.solved && ex && ex.evidence.length, `accusing ${data.people[pid].name} → "${r.ending}", cleared by ${ex ? ex.evidence.join(', ') : 'nothing'}`);
    texts.add(ex && ex.text);
    // The case reopens: a correct report afterwards still solves, with the accusation deduction.
    run.incorrect.push(pid); run.report.culprit = sol.culprit;
    const r2 = score(data, sol, run);
    check(r2.solved && r2.total === 90, `after wrongly accusing ${data.people[pid].short || pid}, the correct report scores ${r2.total} (10-point deduction)`);
  }
  check(texts.size === innocents.length, 'each innocent suspect has a distinct explanation');
  // Hints: three levels cost 2, 4 and 7 (halved on Easy).
  for (const diff of ['normal', 'easy']) {
    const run = newRun(data, diff); const e = new Engine(data, run, {});
    const used = []; for (let i = 0; i < 3; i++) { const h = e.useHint(); if (h) used.push(h.cost); }
    if (!entry.tutorial) check(JSON.stringify(used) === JSON.stringify(diff === 'easy' ? [1, 2, 3.5] : [2, 4, 7]), `${diff}: hint costs ${used.join(', ')}`);
  }
}

console.log(failures ? `\nFAILED: ${failures} check(s).` : '\nPASSED: all playthrough checks.');
process.exit(failures ? 1 : 0);

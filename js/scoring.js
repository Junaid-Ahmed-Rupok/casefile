// CASEFILE — report scoring. All answers and point values come from the case's solution.json.
import { DIFFICULTY, HINT_COST, WRONG_ACCUSATION_COST } from './game-engine.js';

export function score(caseData, solution, run) {
  const rep = run.report;
  const P = solution.points;
  const diff = DIFFICULTY[run.difficulty];
  const sections = [];
  const people = caseData.people;
  const nameOf = id => (people[id] ? people[id].name : id);

  if (P.culprit != null) {
    const ok = rep.culprit === solution.culprit;
    sections.push({ id: 'culprit', title: 'Who committed the crime', max: P.culprit, points: ok ? P.culprit : 0,
      reason: ok ? `Correct. ${nameOf(solution.culprit)}.` : `Incorrect. You named ${rep.culprit ? nameOf(rep.culprit) : 'nobody'}.` });
  }
  if (P.motive != null) {
    const ok = rep.motive === solution.motive;
    const m = (caseData.meta.motives || []).find(x => x.id === solution.motive);
    sections.push({ id: 'motive', title: 'Motive', max: P.motive, points: ok ? P.motive : 0,
      reason: ok ? `Correct. ${m ? m.text : ''}` : 'The motive you chose does not explain the evidence.', correctText: m && m.text });
  }
  if (P.sequencePer != null) {
    const seq = rep.sequence || [];
    let n = 0;
    solution.sequence.forEach((id, i) => { if (seq[i] === id) n++; });
    sections.push({ id: 'sequence', title: 'What actually happened', max: P.sequencePer * solution.sequence.length, points: n * P.sequencePer,
      reason: `${n} of ${solution.sequence.length} events in their correct position.` });
  }
  if (P.evidencePer != null) {
    const limit = (caseData.meta.report && caseData.meta.report.evidenceCount) || 5;
    const attached = (rep.evidence || []).slice(0, limit).filter(id => run.discovered[id]);
    const hits = attached.filter(id => solution.evidenceKey.includes(id));
    const pts = Math.min(P.evidenceMax ?? Infinity, hits.length * P.evidencePer);
    sections.push({ id: 'evidence', title: 'Supporting evidence', max: P.evidenceMax ?? P.evidencePer * limit, points: pts,
      reason: `${hits.length} of ${attached.length} attached items carry the proof.`, hits });
  }
  if (solution.testimonyKey) {
    const used = new Set();
    let pts = 0, n = 0;
    for (const sel of rep.testimony || []) {
      const k = solution.testimonyKey.findIndex((key, i) => !used.has(i) && key.statements.includes(sel.id) && key.class === sel.cls);
      if (k >= 0) { used.add(k); pts += solution.testimonyKey[k].points; n++; }
    }
    const max = solution.testimonyKey.reduce((s, k) => s + k.points, 0);
    sections.push({ id: 'testimony', title: 'Misleading testimony', max, points: pts,
      reason: `${n} of ${solution.testimonyKey.length} misleading statements identified and classified correctly.` });
  }
  if (P.contradictionPer != null) {
    const limit = (caseData.meta.report && caseData.meta.report.contradictionCount) || 5;
    const attached = (rep.contradictions || []).slice(0, limit).filter(id => run.contradictions[id]);
    const hits = attached.filter(id => solution.contradictionKey.includes(id));
    const pts = Math.min(P.contradictionMax ?? Infinity, hits.length * P.contradictionPer);
    sections.push({ id: 'contradictions', title: 'Contradictions that exposed the truth', max: P.contradictionMax ?? P.contradictionPer * limit, points: pts,
      reason: `${hits.length} of ${attached.length} attached contradictions expose the culprit.` });
  }

  const factor = diff.deductionFactor;
  const hintCost = run.hints.used.reduce((s, h) => s + (HINT_COST[h.level] || 0), 0) * factor;
  const accuseCost = run.incorrect.length * WRONG_ACCUSATION_COST * factor;
  const gross = sections.reduce((s, x) => s + x.points, 0);
  const deductions = [];
  if (hintCost) deductions.push({ id: 'hints', title: `Hints used (${run.hints.used.length})`, points: -hintCost });
  if (accuseCost) deductions.push({ id: 'accusations', title: `Earlier incorrect accusations (${run.incorrect.length})`, points: -accuseCost });
  const total = Math.max(0, Math.round((gross - hintCost - accuseCost) * 10) / 10);
  const culpritCorrect = rep.culprit === solution.culprit;
  const solved = culpritCorrect && total >= diff.threshold;
  let ending;
  if (!culpritCorrect) ending = 'wrong';
  else if (!solved) ending = 'insufficient';
  else ending = total >= 90 ? 'closed' : 'secured';
  return { sections, deductions, gross, total, culpritCorrect, solved, ending, threshold: diff.threshold, difficulty: run.difficulty, accused: rep.culprit };
}

export const ENDING_TITLES = {
  closed: 'Case Closed',
  secured: 'Conviction Secured',
  wrong: 'The Wrong Name',
  insufficient: 'Report Returned',
};

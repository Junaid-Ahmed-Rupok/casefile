// CASEFILE — achievements, ranks and profile statistics.
import { DIFFICULTY } from './game-engine.js';

export const ACHIEVEMENTS = [
  { id: 'unassisted', title: 'Unassisted', desc: 'Solve a case with zero hints.', test: c => c.result.solved && c.run.hints.used.length === 0 },
  { id: 'every-stone', title: 'Every Stone', desc: 'Find every piece of evidence in a case.', test: c => c.result.solved && Object.keys(c.data.evidence).every(id => c.run.discovered[id]) },
  { id: 'between-the-lies', title: 'Between the Lies', desc: 'Log every contradiction in a case.', test: c => c.result.solved && Object.keys(c.data.contradictions).every(id => c.run.contradictions[id]) },
  { id: 'first-time-right', title: 'First Time Right', desc: 'Solve a case with zero incorrect accusations.', test: c => c.result.solved && c.run.incorrect.length === 0 },
  { id: 'cold-logic', title: 'Cold Logic', desc: 'Solve a case on Hard.', test: c => c.result.solved && c.run.difficulty === 'hard' },
];

export const RANKS = [
  { name: 'Trainee', points: 0 },
  { name: 'Junior Investigator', points: 60 },
  { name: 'Detective', points: 150 },
  { name: 'Senior Detective', points: 300 },
  { name: 'Chief Investigator', points: 600 },
  { name: 'Master Investigator', points: 1000 },
];
export const ACHIEVEMENT_POINTS = 25;

export function newProfile() {
  return { cases: {}, achievements: {}, incorrectAccusations: 0, submissions: [], evidenceSeen: {}, tutorialDone: false, currentCase: null };
}

export function rankPoints(profile) {
  let pts = 0;
  for (const c of Object.values(profile.cases)) {
    for (const [diff, best] of Object.entries(c.best || {})) pts += best * (DIFFICULTY[diff] ? DIFFICULTY[diff].multiplier : 1);
  }
  pts += Object.keys(profile.achievements).length * ACHIEVEMENT_POINTS;
  return Math.round(pts);
}

export function rankFor(points) {
  let r = RANKS[0], next = null;
  for (let i = 0; i < RANKS.length; i++) {
    if (points >= RANKS[i].points) { r = RANKS[i]; next = RANKS[i + 1] || null; }
  }
  return { rank: r, next, progress: next ? (points - r.points) / (next.points - r.points) : 1 };
}

// Records a scored submission in the profile and returns newly earned achievement IDs.
export function recordSubmission(profile, data, run, result) {
  const caseId = run.caseId;
  profile.submissions.push({ caseId, difficulty: run.difficulty, score: result.total, solved: result.solved, elapsedMs: run.elapsedMs, at: Date.now(), ending: result.ending });
  if (result.ending === 'wrong') profile.incorrectAccusations++;
  const seen = new Set(profile.evidenceSeen[caseId] || []);
  Object.keys(run.discovered).forEach(id => seen.add(id));
  profile.evidenceSeen[caseId] = [...seen];
  const earned = [];
  if (result.solved) {
    const c = (profile.cases[caseId] ||= { best: {}, bestScore: 0, solvedCount: 0, completed: false });
    c.best[run.difficulty] = Math.max(c.best[run.difficulty] || 0, result.total);
    c.bestScore = Math.max(c.bestScore || 0, result.total);
    c.solvedCount = (c.solvedCount || 0) + 1;
    c.completed = true;
    c.lastDifficulty = run.difficulty;
    c.bestTimeMs = Math.min(c.bestTimeMs || Infinity, run.elapsedMs);
    for (const a of ACHIEVEMENTS) {
      if (!profile.achievements[a.id] && a.test({ profile, data, run, result })) {
        profile.achievements[a.id] = { caseId, at: Date.now() };
        earned.push(a.id);
      }
    }
  }
  return earned;
}

export function profileStats(profile) {
  const subs = profile.submissions.filter(s => !s.tutorial);
  const solved = subs.filter(s => s.solved);
  const avg = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  return {
    completed: Object.values(profile.cases).filter(c => c.completed).length,
    accuracy: Math.round(avg(subs.map(s => s.score))),
    avgTimeMs: avg(solved.map(s => s.elapsedMs)),
    evidence: Object.values(profile.evidenceSeen).reduce((s, a) => s + a.length, 0),
    incorrect: profile.incorrectAccusations,
    achievements: Object.keys(profile.achievements).length,
  };
}

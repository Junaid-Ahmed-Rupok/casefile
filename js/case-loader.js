// CASEFILE — loads the case index and case packs over relative paths.
export const DATA_ROOT = 'data/';
const PACK_FILES = ['case', 'suspects', 'evidence', 'dialogue', 'timeline', 'hints'];

export async function loadJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
  return res.json();
}

export async function loadIndex() {
  const idx = await loadJSON(DATA_ROOT + 'cases.json');
  return idx.cases || [];
}

// Loads every file of a case pack except the solution, which stays sealed until a report is submitted.
export async function loadCasePack(entry, onProgress = () => {}) {
  const base = DATA_ROOT + entry.folder + '/';
  const out = {};
  let done = 0;
  await Promise.all(PACK_FILES.map(async name => {
    out[name] = await loadJSON(base + name + '.json');
    done++;
    onProgress(done / PACK_FILES.length, name);
  }));
  return buildCaseData(entry, out);
}

export async function loadSolution(entry) {
  return loadJSON(DATA_ROOT + entry.folder + '/solution.json');
}

// Builds lookup tables. Pure function so tests can use it directly.
export function buildCaseData(entry, files) {
  const meta = files.case;
  const evidence = {};
  for (const e of files.evidence.items) evidence[e.id] = e;
  const people = {};
  for (const p of files.suspects.people) people[p.id] = p;
  const statements = {};
  const questions = {};
  const dialogue = files.dialogue.subjects || {};
  for (const [sid, d] of Object.entries(dialogue)) {
    for (const [stid, st] of Object.entries(d.statements || {})) statements[stid] = { ...st, id: stid, subject: sid };
    for (const q of d.questions || []) questions[q.id] = { ...q, subject: sid };
  }
  const contradictions = {};
  for (const c of meta.contradictions || []) contradictions[c.id] = c;
  return {
    entry, meta, evidence, people, statements, questions, dialogue,
    contradictions, timeline: files.timeline, hints: files.hints,
    personOrder: files.suspects.people.map(p => p.id),
  };
}

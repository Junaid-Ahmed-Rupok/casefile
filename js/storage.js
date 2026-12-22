// CASEFILE — persistent storage with schema versioning, migration, validation and backups.
export const PREFIX = 'casefile.';
export const SCHEMA = 1;
export const KEYS = { settings: 'settings', profile: 'profile', run: 'run' };

const memory = new Map();
function backend() {
  try {
    if (typeof localStorage !== 'undefined') {
      const t = PREFIX + '__probe';
      localStorage.setItem(t, '1'); localStorage.removeItem(t);
      return localStorage;
    }
  } catch (e) { /* private mode or disabled */ }
  return { getItem: k => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k), key: i => [...memory.keys()][i], get length() { return memory.size; } };
}
const store = backend();

// Migrations: each function upgrades `data` from version n to n+1.
const MIGRATIONS = {
  // 0: data saved before versioning existed. Wrap as-is.
  0: (kind, data) => data,
};

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

export function validateSettings(d) { return isObj(d); }
export function validateProfile(d) {
  return isObj(d) && isObj(d.cases) && isObj(d.achievements) && typeof d.incorrectAccusations === 'number';
}
export function validateRun(d) {
  if (!isObj(d)) return false;
  if (typeof d.caseId !== 'string' || !['easy', 'normal', 'hard'].includes(d.difficulty)) return false;
  const objs = ['discovered', 'statements', 'tags', 'notes', 'contradictions', 'asked', 'transcripts', 'board', 'report', 'ui', 'hints'];
  for (const k of objs) if (!isObj(d[k])) return false;
  if (!Array.isArray(d.board.items) || !Array.isArray(d.board.threads)) return false;
  if (!Array.isArray(d.hints.used)) return false;
  return true;
}
const VALIDATORS = { settings: validateSettings, profile: validateProfile, run: validateRun };

function migrate(kind, env) {
  let v = typeof env.schema === 'number' ? env.schema : 0;
  let data = env.data;
  while (v < SCHEMA) {
    const fn = MIGRATIONS[v];
    data = fn ? fn(kind, data) : data;
    v++;
  }
  return data;
}

function parseEnvelope(kind, raw) {
  if (raw == null) return { ok: true, value: null };
  let env;
  try { env = JSON.parse(raw); } catch (e) { return { ok: false, error: 'unreadable' }; }
  if (!isObj(env) || !('data' in env)) env = { schema: 0, data: env };
  if (env.schema > SCHEMA) return { ok: false, error: 'newer-version' };
  const data = migrate(kind, env);
  const valid = VALIDATORS[kind] ? VALIDATORS[kind](data) : true;
  if (!valid) return { ok: false, error: 'invalid' };
  return { ok: true, value: data };
}

export function read(kind) {
  return parseEnvelope(kind, store.getItem(PREFIX + kind));
}
export function readBackup(kind) {
  return parseEnvelope(kind, store.getItem(PREFIX + 'backup.' + kind));
}

export function write(kind, data) {
  const key = PREFIX + kind;
  const prev = store.getItem(key);
  if (prev != null && kind !== 'settings') {
    const parsed = parseEnvelope(kind, prev);
    if (parsed.ok && parsed.value) {
      try { store.setItem(PREFIX + 'backup.' + kind, prev); } catch (e) { /* quota */ }
    }
  }
  try {
    store.setItem(key, JSON.stringify({ schema: SCHEMA, savedAt: Date.now(), data }));
    return true;
  } catch (e) { return false; }
}

export function remove(kind) {
  store.removeItem(PREFIX + kind);
}
export function removeBackup(kind) { store.removeItem(PREFIX + 'backup.' + kind); }

export function restoreBackup(kind) {
  const b = readBackup(kind);
  if (!b.ok || !b.value) return false;
  store.setItem(PREFIX + kind, store.getItem(PREFIX + 'backup.' + kind));
  return true;
}

export function clearAll() {
  const keys = [];
  for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(PREFIX)) keys.push(k); }
  keys.forEach(k => store.removeItem(k));
}

export function exportAll() {
  const out = { app: 'casefile', schema: SCHEMA, exportedAt: new Date().toISOString() };
  for (const kind of Object.keys(KEYS)) {
    const r = read(kind);
    out[kind] = r.ok ? r.value : null;
  }
  return out;
}

// Validates an imported file. Returns { ok, error } and writes only when everything is valid.
export function importAll(obj) {
  if (!isObj(obj) || obj.app !== 'casefile') return { ok: false, error: 'This file is not a CASEFILE save.' };
  if (typeof obj.schema !== 'number' || obj.schema > SCHEMA) return { ok: false, error: 'This save comes from a newer version of the game.' };
  const migrated = {};
  for (const kind of Object.keys(KEYS)) {
    const v = obj[kind];
    if (v == null) { migrated[kind] = null; continue; }
    const data = migrate(kind, { schema: obj.schema, data: v });
    if (!VALIDATORS[kind](data)) return { ok: false, error: `The ${kind} section of this save is damaged.` };
    migrated[kind] = data;
  }
  for (const kind of Object.keys(KEYS)) {
    if (migrated[kind] == null) remove(kind); else write(kind, migrated[kind]);
  }
  return { ok: true };
}

// Used by tests to corrupt or inspect raw values.
export function rawGet(kind) { return store.getItem(PREFIX + kind); }
export function rawSet(kind, value) { store.setItem(PREFIX + kind, value); }

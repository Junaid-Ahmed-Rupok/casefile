// CASEFILE — contradiction matching. Contradictions are defined in case data as unordered pairs of
// item IDs (statements or evidence). Any matching pair proves the contradiction.

export function samePair(pair, a, b) {
  return (pair[0] === a && pair[1] === b) || (pair[0] === b && pair[1] === a);
}

export function findByPair(caseData, a, b) {
  if (!a || !b || a === b) return null;
  for (const c of Object.values(caseData.contradictions)) {
    if ((c.pairs || []).some(p => samePair(p, a, b))) return c;
  }
  return null;
}

export const CONFLICT_TYPES = [
  { id: 'place', label: 'Wrong place', desc: 'Someone or something was somewhere else.' },
  { id: 'time', label: 'Wrong time', desc: 'The timing cannot work.' },
  { id: 'act', label: 'Impossible act', desc: 'The person could not have done it.' },
  { id: 'record', label: 'Contradicted record', desc: 'A document says otherwise.' },
];

export function conflictTypeLabel(id) {
  return (CONFLICT_TYPES.find(t => t.id === id) || {}).label || id;
}

// Every pair whose items are both known to the player. Used for Easy auto-highlighting.
export function knownPairs(caseData, isKnown) {
  const out = [];
  for (const c of Object.values(caseData.contradictions)) {
    for (const p of c.pairs || []) if (isKnown(p[0]) && isKnown(p[1])) out.push({ c, pair: p });
  }
  return out;
}

// Minutes between two places, or null when unknown.
export function travelMinutes(meta, a, b) {
  if (!a || !b || a === b) return 0;
  const t = (meta.travel || []).find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  return t ? t.minutes : null;
}

export function toMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
}
export function fromMinutes(min) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

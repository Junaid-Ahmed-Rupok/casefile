// CASEFILE — Final Investigation Report, confirmation, results and endings.
import { esc, icon, openModal, announce, $ } from './navigation.js';
import { ENDING_TITLES } from './scoring.js';
import { ACHIEVEMENTS } from './achievements.js';
import { formatElapsed, DIFFICULTY } from './game-engine.js';

const CLASS_META = { factual: ['Factual', 'check'], mistaken: ['Mistaken', 'question'], deceptive: ['Deceptive', 'cross'], fabricated: ['Fabricated', 'note'], misread: ['Misread', 'eye'] };

export const report = {
  live: ['contradiction', 'discover', 'statement', 'report'],
  render(el, app) {
    const e = app.engine, m = e.data.meta, r = e.run.report, cfg = m.report;
    const secs = cfg.sections;
    const suspects = e.data.personOrder.filter(id => e.data.people[id].role === 'suspect');
    const n = { i: 0 }; const num = () => ++n.i;
    const evLimit = cfg.evidenceCount, coLimit = cfg.contradictionCount, tsLimit = cfg.testimonyCount, sqLen = cfg.sequenceLength;
    const known = e.knownEvidence(), found = e.foundContradictions(), stmts = e.knownStatements().filter(id => !e.data.statements[id].revised);
    const parts = [];
    parts.push(`<div class="sec-head"><div><span class="eyebrow">Draft saves automatically</span><h2>Final Investigation Report</h2></div>${e.run.incorrect.length ? `<span class="chip red">${icon('cross')}${e.run.incorrect.length} earlier incorrect accusation${e.run.incorrect.length > 1 ? 's' : ''}</span>` : ''}</div>`);
    if (e.run.status === 'solved') parts.push(`<div class="feedback good" style="margin-bottom:1rem">This case is solved. The report is read-only.</div>`);
    if (secs.includes('culprit')) parts.push(`<div class="rep-step"><h3><span class="n">${num()}</span>Who committed the crime?</h3><div class="choice-grid" role="radiogroup" aria-label="Culprit">${suspects.map(id => { const p = e.data.people[id]; const ruled = e.run.incorrect.includes(id); return `<button type="button" class="choice" role="radio" data-culprit="${id}" data-key="c-${id}" aria-checked="${r.culprit === id}"><img src="${esc(p.portraits.neutral)}" alt="">${esc(p.name)}${ruled ? ' <span class="chip red">Cleared</span>' : ''}</button>`; }).join('')}</div></div>`);
    if (secs.includes('motive')) parts.push(`<div class="rep-step"><h3><span class="n">${num()}</span>What was the motive?</h3><div class="choice-grid" role="radiogroup" aria-label="Motive">${m.motives.map(x => `<button type="button" class="choice" role="radio" data-motive="${x.id}" data-key="m-${x.id}" aria-checked="${r.motive === x.id}">${esc(x.text)}</button>`).join('')}</div></div>`);
    if (secs.includes('sequence')) {
      const used = new Set(r.sequence.filter(Boolean));
      parts.push(`<div class="rep-step"><h3><span class="n">${num()}</span>What actually happened?<span class="count">${used.size} of ${sqLen}</span></h3><p class="muted">Arrange ${sqLen} events in order. Choose an event to place it in the next empty slot.</p>
        <ol class="seq-slots" aria-label="Sequence">${r.sequence.map((id, i) => `<li class="seq-slot ${id ? 'filled' : ''}"><span class="sn">${i + 1}</span><span>${id ? esc(m.reportEvents.find(x => x.id === id).text) : '<span class="muted">Empty</span>'}</span>${id ? `<span class="sbtns"><button type="button" class="icon-btn" data-seq-up="${i}" data-key="su-${i}" aria-label="Move event ${i + 1} up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button><button type="button" class="icon-btn" data-seq-down="${i}" data-key="sd-${i}" aria-label="Move event ${i + 1} down" ${i === sqLen - 1 ? 'disabled' : ''}>${icon('down')}</button><button type="button" class="icon-btn" data-seq-rm="${i}" data-key="sr-${i}" aria-label="Remove event ${i + 1}">${icon('close')}</button></span>` : '<span></span>'}</li>`).join('')}</ol>
        <div class="choice-grid">${m.reportEvents.map(x => `<button type="button" class="choice" data-seq-add="${x.id}" data-key="sa-${x.id}" aria-pressed="${used.has(x.id)}" ${used.has(x.id) ? 'disabled' : ''}>${esc(x.text)}</button>`).join('')}</div></div>`);
    }
    if (secs.includes('evidence')) parts.push(`<div class="rep-step"><h3><span class="n">${num()}</span>Which evidence supports this?<span class="count">${r.evidence.length} of ${evLimit}</span></h3>${known.length ? `<div class="choice-grid">${known.map(id => `<button type="button" class="choice" data-ev="${id}" data-key="e-${id}" aria-pressed="${r.evidence.includes(id)}"><span class="mono" style="color:var(--amber)">${id}</span>${esc(e.data.evidence[id].title)}</button>`).join('')}</div>` : '<p class="empty">No evidence yet.</p>'}</div>`);
    if (secs.includes('testimony')) parts.push(`<div class="rep-step"><h3><span class="n">${num()}</span>Which testimony was misleading?<span class="count">${r.testimony.length} of ${tsLimit}</span></h3><p class="muted">Select ${tsLimit} statements and classify each one. Mistaken means sincere but wrong. Deceptive means a deliberate lie.</p>
      ${r.testimony.map((t, i) => `<div class="testimony-row"><div><b>${esc(e.personName(e.data.statements[t.id].subject))}:</b> <q>${esc(e.t(e.data.statements[t.id].text))}</q></div><div class="row"><div class="seg" role="radiogroup" aria-label="Classification">${['mistaken', 'deceptive'].map(c => `<button type="button" role="radio" data-cls="${i}" data-val="${c}" data-key="cl-${i}-${c}" aria-checked="${t.cls === c}" aria-pressed="${t.cls === c}">${c[0].toUpperCase() + c.slice(1)}</button>`).join('')}</div><button type="button" class="icon-btn" data-trm="${i}" data-key="tr-${i}" aria-label="Remove statement">${icon('close')}</button></div></div>`).join('')}
      ${r.testimony.length < tsLimit ? (stmts.length ? `<details><summary class="link-btn">Add a statement</summary><div class="pick-list" style="margin-top:.5rem">${stmts.filter(id => !r.testimony.some(t => t.id === id)).map(id => `<button type="button" class="pick-item" data-tadd="${id}" data-key="ta-${id}">${esc(e.label(id))}</button>`).join('')}</div></details>` : '<p class="empty">No statements yet.</p>') : ''}</div>`);
    if (secs.includes('contradictions')) parts.push(`<div class="rep-step"><h3><span class="n">${num()}</span>Which contradictions exposed the truth?<span class="count">${r.contradictions.length} of ${coLimit}</span></h3>${found.length ? `<div class="choice-grid">${found.map(id => `<button type="button" class="choice" data-co="${id}" data-key="co-${id}" aria-pressed="${r.contradictions.includes(id)}"><span class="mono" style="color:var(--red-text)">${id}</span>${esc(e.data.contradictions[id].title)}</button>`).join('')}</div>` : '<p class="empty">Your notebook has no contradictions yet.</p>'}</div>`);
    parts.push(`<div class="btn-row"><button type="button" class="btn primary" data-act="review" data-key="review" ${e.run.status === 'solved' ? 'disabled' : ''}>${icon('send')}Review and submit</button></div>`);
    el.innerHTML = `<div class="report">${parts.join('')}</div>`;
    if (e.run.status === 'solved') { el.querySelectorAll('.report button:not(details summary)').forEach(b => { if (!b.closest('.btn-row')) b.disabled = true; }); return; }

    const set = patch => { e.setReport(patch); app.audio.play('select'); };
    el.querySelectorAll('[data-culprit]').forEach(b => b.addEventListener('click', () => set({ culprit: b.dataset.culprit })));
    el.querySelectorAll('[data-motive]').forEach(b => b.addEventListener('click', () => set({ motive: b.dataset.motive })));
    el.querySelectorAll('[data-seq-add]').forEach(b => b.addEventListener('click', () => { const s = r.sequence.slice(); const i = s.indexOf(null); if (i < 0) { announce('All slots are full. Remove an event first.'); return; } s[i] = b.dataset.seqAdd; set({ sequence: s }); announce(`Placed in slot ${i + 1}`); }));
    el.querySelectorAll('[data-seq-up]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.seqUp, s = r.sequence.slice(); [s[i - 1], s[i]] = [s[i], s[i - 1]]; set({ sequence: s }); }));
    el.querySelectorAll('[data-seq-down]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.seqDown, s = r.sequence.slice(); [s[i + 1], s[i]] = [s[i], s[i + 1]]; set({ sequence: s }); }));
    el.querySelectorAll('[data-seq-rm]').forEach(b => b.addEventListener('click', () => { const s = r.sequence.slice(); s[+b.dataset.seqRm] = null; set({ sequence: s }); }));
    const toggle = (list, id, limit, key) => { const l = list.slice(); const i = l.indexOf(id); if (i >= 0) l.splice(i, 1); else { if (l.length >= limit) { announce(`You can attach ${limit}. Remove one first.`); return; } l.push(id); } set({ [key]: l }); };
    el.querySelectorAll('[data-ev]').forEach(b => b.addEventListener('click', () => toggle(r.evidence, b.dataset.ev, evLimit, 'evidence')));
    el.querySelectorAll('[data-co]').forEach(b => b.addEventListener('click', () => toggle(r.contradictions, b.dataset.co, coLimit, 'contradictions')));
    el.querySelectorAll('[data-tadd]').forEach(b => b.addEventListener('click', () => { if (r.testimony.length >= tsLimit) return; set({ testimony: [...r.testimony, { id: b.dataset.tadd, cls: null }] }); }));
    el.querySelectorAll('[data-trm]').forEach(b => b.addEventListener('click', () => { const t = r.testimony.slice(); t.splice(+b.dataset.trm, 1); set({ testimony: t }); }));
    el.querySelectorAll('[data-cls]').forEach(b => b.addEventListener('click', () => { const t = r.testimony.map(x => ({ ...x })); t[+b.dataset.cls].cls = b.dataset.val; set({ testimony: t }); }));
    el.querySelector('[data-act="review"]').addEventListener('click', () => this.confirm(app));
  },

  confirm(app) {
    const e = app.engine, m = e.data.meta, r = e.run.report, secs = m.report.secs || m.report.sections;
    const missing = [];
    if (secs.includes('culprit') && !r.culprit) missing.push('a culprit');
    if (secs.includes('motive') && !r.motive) missing.push('a motive');
    if (secs.includes('testimony') && r.testimony.some(t => !t.cls)) missing.push('a classification for each statement');
    const dl = [];
    if (secs.includes('culprit')) dl.push(['Culprit', r.culprit ? esc(e.data.people[r.culprit].name) : '<span class="redline">Not chosen</span>']);
    if (secs.includes('motive')) dl.push(['Motive', r.motive ? esc(m.motives.find(x => x.id === r.motive).text) : '<span class="redline">Not chosen</span>']);
    if (secs.includes('sequence')) dl.push(['Sequence', `<ol>${r.sequence.map(id => `<li>${id ? esc(m.reportEvents.find(x => x.id === id).text) : '<span class="muted">Empty</span>'}</li>`).join('')}</ol>`]);
    if (secs.includes('evidence')) dl.push(['Evidence', r.evidence.length ? r.evidence.map(id => `${id} ${esc(e.data.evidence[id].title)}`).join('<br>') : '<span class="muted">None</span>']);
    if (secs.includes('testimony')) dl.push(['Misleading testimony', r.testimony.length ? r.testimony.map(t => `${esc(e.label(t.id))} · <b>${t.cls || 'unclassified'}</b>`).join('<br>') : '<span class="muted">None</span>']);
    if (secs.includes('contradictions')) dl.push(['Contradictions', r.contradictions.length ? r.contradictions.map(id => `${id} ${esc(e.data.contradictions[id].title)}`).join('<br>') : '<span class="muted">None</span>']);
    const body = `<div class="rep-confirm"><p>Check your report. An incorrect accusation costs points on every later report for this case.</p><dl>${dl.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${missing.length ? `<p class="redline" style="margin-top:1rem">Still needed: ${missing.join(', ')}.</p>` : ''}</div>`;
    openModal({ title: 'Submit your report?', body, wide: true, actions: [{ label: 'Keep working' }, ...(missing.length ? [] : [{ label: 'Submit report', primary: true, id: 'submit-report', onClick: () => { app.submitReport(); } }])] });
  },
};

// ---------- Results screen ----------
export function renderResults(app, ctx) {
  const { data, run, result, solution, earned } = ctx;
  const el = $('#screen-results');
  const title = ENDING_TITLES[result.ending];
  const diff = DIFFICULTY[run.difficulty];
  const np = solution && solution.newspaper ? solution.newspaper[result.ending === 'insufficient' ? 'wrong' : result.ending] : null;
  const accusedName = result.accused && data.people[result.accused] ? data.people[result.accused].name : 'Nobody';
  let main = '';
  if (result.ending === 'wrong') {
    const ex = solution.exonerations[result.accused];
    main = `<section class="panel" style="margin-top:1.5rem"><h2 style="font-size:1.8rem">Why ${esc(accusedName)} is cleared</h2><div class="exon"><p>${esc(ex ? ex.text : 'The evidence does not support this accusation.')}</p>${ex ? `<p class="mono" style="color:var(--green)">${ex.evidence.map(id => `${id} ${esc(data.evidence[id] ? data.evidence[id].title : '')}`).join(' · ')}</p>` : ''}</div>
      <p style="margin-top:1rem">The real solution stays sealed. The case is open again, and ${esc(accusedName)} is marked as cleared. Every later report for this case loses ${10 * diff.deductionFactor} points for this accusation.</p>
      <div class="btn-row"><button type="button" class="btn primary" data-r="reopen" data-autofocus>${icon('folder')}Reopen the case</button><button type="button" class="btn" data-r="menu">Main menu</button></div></section>`;
  } else {
    const rows = result.sections.map(s => `<tr><td><b>${esc(s.title)}</b><div class="why">${esc(s.reason)}</div></td><td class="pts">${fmt(s.points)} / ${s.max}</td></tr>`).join('');
    const ded = result.deductions.map(d => `<tr><td>${esc(d.title)}${run.difficulty === 'easy' ? ' <span class="muted">(halved on Easy)</span>' : ''}</td><td class="pts redline">${fmt(d.points)}</td></tr>`).join('');
    main = `<section class="panel" style="margin-top:1.5rem"><h2 style="font-size:1.8rem">Report breakdown</h2><div class="table-wrap"><table class="res-table"><tbody>${rows}${ded}<tr class="total"><td>Total</td><td class="pts">${fmt(result.total)} / 100</td></tr></tbody></table></div>
      <p class="muted">Solved at ${result.threshold} points or more with the correct culprit. Difficulty: ${diff.label}. Time: ${formatElapsed(run.elapsedMs)}.</p></section>`;
    if (result.ending === 'insufficient') main += `<section class="panel" style="margin-top:1rem"><p>You named the right person, but the report does not yet prove it. The case stays open and nothing is revealed. Strengthen the evidence, the testimony and the contradictions, then submit again.</p><div class="btn-row"><button type="button" class="btn primary" data-r="reopen" data-autofocus>${icon('folder')}Return to the case</button><button type="button" class="btn" data-r="menu">Main menu</button></div></section>`;
  }
  let reveal = '';
  if (result.solved) {
    const ach = earned.length ? `<section class="panel" style="margin-top:1rem"><h2 style="font-size:1.6rem">Achievements</h2><div class="ach-list">${earned.map(id => { const a = ACHIEVEMENTS.find(x => x.id === id); return `<div class="ach earned"><span class="medal">${icon('medal')}</span><div><b>${esc(a.title)}</b><p>${esc(a.desc)}</p></div></div>`; }).join('')}</div></section>` : '';
    const classRows = Object.entries(solution.classes).filter(([id]) => data.evidence[id] || (data.statements[id] && run.statements[id])).map(([id, c]) => {
      const [lab, ic] = CLASS_META[c];
      const name = data.evidence[id] ? `${id} · ${esc(data.evidence[id].title)}` : `${esc(data.people[data.statements[id].subject].name)}: “${esc(plainT(data.statements[id].text, run.difficulty))}”`;
      const tag = run.tags[id];
      return `<tr><td>${name}${solution.classNotes && solution.classNotes[id] ? `<div class="why">${esc(solution.classNotes[id])}</div>` : ''}</td><td><span class="cls ${c}">${icon(ic)}${lab}</span></td><td class="why">${tag ? `You tagged: ${tag}` : run.discovered[id] || run.statements[id] ? 'Untagged' : 'Not found'}</td></tr>`;
    }).join('');
    reveal = `${ach}
      <section class="panel" style="margin-top:1rem"><h2 style="font-size:1.8rem">What really happened</h2><p class="desc-text" style="font-style:italic">${esc(solution.truth)}</p><ol class="recon">${solution.reconstruction.map(x => `<li><div class="rt">${esc(x.time)}</div>${esc(x.text)}</li>`).join('')}</ol></section>
      <section class="panel" style="margin-top:1rem"><h2 style="font-size:1.8rem">The true class of every item</h2><div class="table-wrap"><table class="res-table class-table"><tbody>${classRows}</tbody></table></div></section>`;
  }
  const paper = np ? `<article class="newspaper" aria-label="Newspaper front page"><div class="mast"><div class="np-name">${esc(solution.newspaper.name)}</div><div class="np-sub"><span>VARNHOLT</span><span>${esc(data.meta.date.replace(/^[A-Za-z]+, /, ''))}</span><span>LATE EDITION</span></div></div><h2 class="np-head">${esc(np.headline)}</h2><p class="np-deck">${esc(np.deck)}</p><img src="assets/images/news-photo.svg" alt=""><div class="np-cols">${np.body.map(p => `<p>${esc(p)}</p>`).join('')}</div></article>` : '';
  el.innerHTML = `<div class="results">
    <header class="res-head"><p class="eyebrow">Case ${esc(data.meta.number)} · ${esc(data.meta.title)}</p><h1 tabindex="-1">${esc(title)}</h1>
      ${result.ending !== 'wrong' ? `<div class="score">${fmt(result.total)}<small> / 100</small></div>` : `<p class="desc-text">You accused ${esc(accusedName)}. The evidence clears them.</p>`}
      ${result.solved ? `<div class="stamp">${result.ending === 'closed' ? 'Case closed' : 'Solved'}</div>` : result.ending === 'wrong' ? '<div class="stamp">Rejected</div>' : ''}</header>
    ${result.solved ? paper : ''}${main}${reveal}${result.ending === 'wrong' ? paper : ''}
    ${result.solved ? `<div class="btn-row" style="margin-top:1.5rem;justify-content:center"><button type="button" class="btn primary" data-r="menu" data-autofocus>Main menu</button><button type="button" class="btn" data-r="archive">Case archive</button><button type="button" class="btn" data-r="profile">Investigator profile</button></div>` : ''}
  </div>`;
  el.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => app.resultsAction(b.dataset.r, ctx)));
}
function fmt(n) { return Number.isInteger(n) ? String(n) : n.toFixed(1); }
function plainT(v, d) { const s = typeof v === 'string' ? v : (v[d] ?? v.normal); return s.replace(/\{\{(.+?)\}\}/g, '$1'); }

export function renderReview(data, solution, profileCase) {
  return `<div class="review-body"><p class="desc-text" style="font-style:italic">${esc(solution.truth)}</p><ol class="recon">${solution.reconstruction.map(x => `<li><div class="rt">${esc(x.time)}</div>${esc(x.text)}</li>`).join('')}</ol>
    <h3 class="ev-section-title">Culprit</h3><p>${esc(data.people[solution.culprit].name)}. Motive: ${esc(data.meta.motives.find(m => m.id === solution.motive).text)}.</p>
    <h3 class="ev-section-title">Best scores</h3><p>${Object.entries(profileCase.best || {}).map(([d, s]) => `${DIFFICULTY[d].label}: ${fmt(s)}`).join(' · ')}</p></div>`;
}

// CASEFILE — Suspect Profiles. Every profile uses the same neutral layout; fields fill in as the player learns.
import { esc, icon, tagger, bindTaggers } from './navigation.js';

export function personContradictions(engine, pid) {
  return engine.foundContradictions().filter(cid => engine.data.contradictions[cid].pairs.some(p => p.some(id => engine.data.statements[id] && engine.data.statements[id].subject === pid)));
}

export function fieldText(engine, f) {
  let txt = null;
  for (const s of f.stages || []) if (engine.check(s.when)) txt = s.text;
  return txt;
}

export const suspects = {
  live: ['statement', 'discover', 'contradiction', 'tag', 'dialogue'],
  render(el, app) {
    const e = app.engine;
    const order = e.data.personOrder;
    const cur = e.run.ui.profile && e.data.people[e.run.ui.profile] ? e.run.ui.profile : order[0];
    const p = e.data.people[cur];
    const stmts = e.knownStatements(cur);
    const contras = personContradictions(e, cur);
    const asked = (e.data.dialogue[cur].questions || []).filter(q => e.run.asked[q.id]).length;
    const rapport = e.run.rapport[cur] || [];
    const comp = e.run.composure[cur] ?? 100;
    el.innerHTML = `<div class="sec-head"><div><span class="eyebrow">${order.length} people of interest</span><h2>Suspect Profiles</h2></div></div>
      <div class="suspect-tabs" role="tablist" aria-label="People">${order.map(id => { const x = e.data.people[id]; return `<button type="button" role="tab" class="suspect-tab" data-pid="${id}" data-key="tab-${id}" aria-selected="${id === cur}" aria-controls="profile-panel"><img src="${esc(x.portraits.neutral)}" alt="">${esc(x.name)}</button>`; }).join('')}</div>
      <div class="profile panel" id="profile-panel" role="tabpanel" aria-label="${esc(p.name)}">
        <div><img class="portrait" src="${esc(p.portraits[e.run.expressions[cur] || 'neutral'])}" alt="Portrait of ${esc(p.name)}">
          <div class="composure" style="margin-top:.7rem"><span>Composure</span><span class="bar" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${comp}" aria-label="Composure"><span style="width:${comp}%"></span></span><span class="mono">${comp}</span></div>
          <div class="btn-row" style="margin-top:.8rem"><button type="button" class="btn primary" data-act="question" data-key="q-${cur}">${icon('interrogation')}Question</button><button type="button" class="btn" data-act="board" data-key="b-${cur}">${icon('board')}Send to board</button></div>
        </div>
        <div>
          <span class="eyebrow">${esc(p.role === 'witness' ? 'Witness' : 'Suspect')}</span>
          <h3>${esc(p.name)}</h3>
          <dl class="kv" style="margin-top:.6rem">
            <dt>Age</dt><dd>${p.age}</dd><dt>Occupation</dt><dd>${esc(p.occupation)}</dd>
            <dt>Relationship</dt><dd>${esc(p.relationship)}</dd><dt>Background</dt><dd>${esc(p.background)}</dd>
            ${p.fields.map(f => { const t = fieldText(e, f); return `<dt>${esc(f.label)}</dt><dd>${t ? esc(t) : `<span class="field-unknown">Not yet established. Question ${esc(p.short || p.name)}.</span>`}</dd>`; }).join('')}
            <dt>Interview</dt><dd>${asked} of ${(e.data.dialogue[cur].questions || []).length} topics covered</dd>
            <dt>Approach</dt><dd>${asked >= 3 ? esc(p.approachNote) : '<span class="field-unknown">Question them further to learn what works.</span>'}</dd>
          </dl>
          ${rapport.length ? `<h4 class="ev-section-title">Personal details</h4><ul>${rapport.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
          <h4 class="ev-section-title">Contradictions found</h4>
          ${contras.length ? contras.map(cid => `<div class="contra-mini">${icon('contra')}<b>${cid}</b> ${esc(e.data.contradictions[cid].conclusion)}</div>`).join('') : '<p class="empty">None yet.</p>'}
          <h4 class="ev-section-title">Statements on record</h4>
          ${stmts.length ? `<div class="stmt-list">${stmts.map(sid => { const s = e.data.statements[sid]; return `<div class="stmt ${s.revised ? 'revised' : ''}"><div><q>${esc(e.t(s.text))}</q><div class="stmt-id">${s.revised ? 'Revised statement' : 'Original statement'}</div></div>${tagger(e, sid)}</div>`; }).join('')}</div>` : '<p class="empty">No statements yet.</p>'}
        </div>
      </div>`;
    el.querySelectorAll('[data-pid]').forEach(b => b.addEventListener('click', () => { e.run.ui.profile = b.dataset.pid; e.save(); this.render(el, app); el.querySelector(`[data-pid="${b.dataset.pid}"]`).focus(); }));
    el.querySelector('[role="tablist"]').addEventListener('keydown', ev => {
      if (!['ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
      const i = order.indexOf(cur); const n = order[(i + (ev.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
      e.run.ui.profile = n; this.render(el, app); el.querySelector(`[data-pid="${n}"]`).focus();
    });
    el.querySelector('[data-act="question"]').addEventListener('click', () => app.openInterrogation(cur));
    el.querySelector('[data-act="board"]').addEventListener('click', () => app.sendToBoard(cur, 'suspect'));
    bindTaggers(el, e);
  },
};

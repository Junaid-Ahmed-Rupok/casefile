// CASEFILE — Timeline Analysis: claimed and recorded movements per person, travel times, conflict testing.
import { esc, icon, announce, $$ } from './navigation.js';
import { findByPair, CONFLICT_TYPES, conflictTypeLabel, travelMinutes, toMinutes, fromMinutes } from './contradictions.js';

let hardType = '';
let lastResult = '';

function visibleEntries(e) {
  const tl = e.data.timeline;
  const mode = e.run.timeline.mode || 'both';
  return tl.entries.filter(t => e.check(t.requires) && (mode === 'both' || t.kind === mode)).map(t => {
    const alt = t.laneIf && e.check(t.laneIf.when);
    return { ...t, lane: alt ? t.laneIf.lane : t.lane, label: alt && t.laneIf.label ? t.laneIf.label : t.label };
  });
}

export const timeline = {
  live: ['discover', 'statement', 'contradiction'],
  render(el, app) {
    const e = app.engine, tl = e.data.timeline, meta = e.data.meta;
    const startM = toMinutes(tl.start);
    const norm = t => { let m = toMinutes(t); if (m < startM) m += 1440; return m; };
    const endM = norm(tl.end);
    const span = endM - startM;
    const entries = visibleEntries(e);
    const sel = (e.run.timeline.selected || []).filter(id => entries.some(x => x.id === id));
    e.run.timeline.selected = sel;
    const found = new Set(e.foundContradictions());
    const conflictIds = new Set(), autoIds = new Set();
    for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i], b = entries[j];
      if (!a.ref || !b.ref) continue;
      const c = findByPair(e.data, a.ref, b.ref);
      if (!c) continue;
      if (found.has(c.id)) { conflictIds.add(a.id); conflictIds.add(b.id); }
      else if (e.diff.timeline === 'auto') { autoIds.add(a.id); autoIds.add(b.id); }
    }
    const vertical = window.matchMedia('(max-width: 700px)').matches;
    const pct = m => ((m - startM) / span) * 100;
    const people = e.data.people;
    const laneLabel = l => { const p = people[l.id]; return `${p ? `<img src="${esc(p.portraits.neutral)}" alt="">` : l.portrait ? `<img src="${esc(l.portrait)}" alt="">` : ''}${esc(l.label)}`; };
    const entryAria = t => `${t.kind === 'claimed' ? 'Claimed' : 'Recorded'}, ${t.start}${t.end ? ' to ' + t.end : ''}: ${t.label}${t.loc ? ', ' + (meta.locations.find(l => l.id === t.loc) || {}).name : ''}${conflictIds.has(t.id) ? '. Proven conflict.' : ''}`;
    const hours = [];
    for (let m = Math.ceil(startM / 60) * 60; m <= endM; m += 30) hours.push(m);

    let grid;
    if (vertical) {
      const sorted = [...entries].sort((a, b) => norm(a.start) - norm(b.start));
      let lastHour = null;
      grid = `<div class="tl-vertical">${sorted.map(t => {
        const h = fromMinutes(Math.floor(norm(t.start) / 60) * 60 % 1440);
        const head = h !== lastHour ? `<div class="tl-v-hour">${h}</div>` : ''; lastHour = h;
        const lane = tl.lanes.find(l => l.id === t.lane);
        return head + `<button type="button" class="tl-v-entry ${t.kind} ${conflictIds.has(t.id) ? 'conflict' : ''} ${autoIds.has(t.id) ? 'auto-hl' : ''}" data-tl="${t.id}" data-key="tl-${t.id}" aria-pressed="${sel.includes(t.id)}" aria-label="${esc(lane.label + '. ' + entryAria(t))}"><span class="tv-time">${t.start}${t.end ? `<br>${t.end}` : ''}</span><span><span class="tv-lane">${esc(lane.label)} · ${t.kind}</span><br>${esc(t.label)}</span></button>`;
      }).join('')}</div>`;
    } else {
      const lanes = tl.lanes.map(l => {
        const ents = entries.filter(t => t.lane === l.id).sort((a, b) => norm(a.start) - norm(b.start));
        const rowsEnd = [-Infinity, -Infinity]; let overlap = false;
        const placed = ents.map(t => {
          const s = norm(t.start), en = t.end ? norm(t.end) : s;
          const visualEnd = Math.max(en, s + span * 0.045);
          let row = rowsEnd[0] <= s ? 0 : rowsEnd[1] <= s ? 1 : (rowsEnd[0] <= rowsEnd[1] ? 0 : 1);
          if (rowsEnd[0] > s) overlap = true;
          rowsEnd[row] = visualEnd;
          return { t, s, en, row };
        });
        return `<div class="tl-lane"><div class="tl-lane-label">${laneLabel(l)}</div><div class="tl-track">${hours.map(m => `<span class="tl-gridline" style="left:${pct(m)}%"></span>`).join('')}
          ${placed.map(({ t, s, en, row }) => `<button type="button" class="tl-entry ${t.kind} ${t.end ? '' : 'point'} ${overlap ? 'stacked-' + (row + 1) : ''} ${conflictIds.has(t.id) ? 'conflict' : ''} ${autoIds.has(t.id) ? 'auto-hl' : ''}" data-tl="${t.id}" data-key="tl-${t.id}" aria-pressed="${sel.includes(t.id)}" aria-label="${esc(l.label + '. ' + entryAria(t))}" title="${esc(t.start + (t.end ? '–' + t.end : '') + ' · ' + t.label)}" style="left:${pct(s)}%;${t.end ? `width:${Math.max(pct(en) - pct(s), 3)}%` : ''}"><span class="te-time">${t.start}${t.end ? '–' + t.end : ''}</span><span class="te-label">${esc(t.label)}</span></button>`).join('')}</div></div>`;
      }).join('');
      grid = `<div class="tl-scroll" tabindex="0" aria-label="Timeline grid, scroll horizontally"><div class="tl-grid"><div class="tl-axis">${hours.map(m => `<span class="tl-tick" style="left:${pct(m)}%">${fromMinutes(m % 1440)}</span>`).join('')}</div>${lanes}</div></div>`;
    }

    const selEntries = sel.map(id => entries.find(x => x.id === id));
    let analysis = '<p class="muted">Select two entries to test them against each other.</p>';
    if (selEntries.length === 1) analysis = `<p>Selected: <b>${esc(selEntries[0].start)} · ${esc(selEntries[0].label)}</b>. Select a second entry.</p>`;
    if (selEntries.length === 2) {
      const [a, b] = selEntries;
      const journey = this.journey(meta, a, b, norm);
      analysis = `<p><b>${esc(a.start)}</b> ${esc(a.label)}<br><b>${esc(b.start)}</b> ${esc(b.label)}</p>${journey}
        ${e.diff.timeline === 'type' ? `<label class="field" style="margin-top:.6rem"><span>Conflict type</span><select data-key="tl-type" id="tl-type"><option value="">Choose the type of conflict…</option>${CONFLICT_TYPES.map(t => `<option value="${t.id}" ${hardType === t.id ? 'selected' : ''}>${t.label}: ${t.desc}</option>`).join('')}</select></label><button type="button" class="btn primary" data-act="confirm" data-key="tl-confirm">${icon('contra')}Confirm conflict</button>` : ''}`;
    }
    const proven = [...found].filter(cid => e.data.timeline.entries.some(t => t.ref && e.data.contradictions[cid].pairs.some(p => p.includes(t.ref))));
    el.innerHTML = `<div class="sec-head"><div><span class="eyebrow">${tl.start} to ${tl.end} · ${entries.length} entries</span><h2>Timeline Analysis</h2></div>
      <div class="seg" role="group" aria-label="Show movements">${[['claimed', 'Claimed'], ['recorded', 'Recorded'], ['both', 'Overlay both']].map(([k, l]) => `<button type="button" data-mode="${k}" data-key="tm-${k}" aria-pressed="${(e.run.timeline.mode || 'both') === k}">${l}</button>`).join('')}</div></div>
      <div class="tl-toolbar"><div class="tl-legend"><span><i class="lc"></i>Claimed</span><span><i class="lr"></i>Recorded</span><span><i class="lx"></i>Proven conflict</span>${e.diff.timeline === 'auto' ? '<span><i class="lx" style="opacity:.5"></i>Glowing: worth testing</span>' : ''}</div>
        ${sel.length ? `<button type="button" class="btn small" data-act="clear" data-key="tl-clear">Clear selection</button>` : ''}</div>
      ${grid}
      <div class="tl-panel">
        <div class="panel"><h3 style="font-size:1.1rem">Test entries</h3>${analysis}<div class="test-result" aria-live="polite">${lastResult}</div></div>
        <div class="panel"><h3 style="font-size:1.1rem">Travel times</h3><div class="table-wrap"><table class="rec travel-table"><thead><tr><th>From</th><th>To</th><th>Minutes</th></tr></thead><tbody>${(meta.travel || []).map(t => `<tr><td>${esc(name(meta, t.a))}</td><td>${esc(name(meta, t.b))}</td><td>${t.minutes} by ${esc(t.mode)}</td></tr>`).join('') || '<tr><td colspan="3">Single location.</td></tr>'}</tbody></table></div>
          ${proven.length ? `<h3 style="font-size:1.1rem;margin-top:1rem">Proven conflicts</h3>${proven.map(cid => { const c = e.data.contradictions[cid]; const evs = [...new Set(c.pairs.flat().filter(id => e.data.evidence[id] && e.run.discovered[id]))]; return `<div class="contra-mini" style="display:block;margin-bottom:.4rem">${icon('contra')}<b>${cid}</b> ${esc(c.conclusion)} ${evs.map(id => `<button type="button" class="link-btn" data-open="${id}" data-key="po-${cid}-${id}">${id}</button>`).join(' ')}</div>`; }).join('')}` : ''}
        </div>
      </div>`;
    el.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { e.run.timeline.mode = b.dataset.mode; e.save(); this.render(el, app); el.querySelector(`[data-mode="${b.dataset.mode}"]`).focus(); }));
    el.querySelectorAll('[data-tl]').forEach(b => b.addEventListener('click', () => this.toggle(el, app, b.dataset.tl)));
    el.querySelector('[data-act="clear"]')?.addEventListener('click', () => { e.run.timeline.selected = []; lastResult = ''; e.save(); this.render(el, app); });
    el.querySelector('#tl-type')?.addEventListener('change', ev => { hardType = ev.target.value; });
    el.querySelector('[data-act="confirm"]')?.addEventListener('click', () => this.test(el, app, true));
    el.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => app.openEvidence(b.dataset.open)));
  },

  journey(meta, a, b, norm) {
    if (a.lane !== b.lane || !a.loc || !b.loc || a.loc === b.loc || a.lane === 'REC') return '';
    const [first, second] = norm(a.start) <= norm(b.start) ? [a, b] : [b, a];
    const leave = norm(first.end || first.start), arrive = norm(second.start);
    const need = travelMinutes(meta, first.loc, second.loc);
    if (need == null) return `<p class="muted">No travel time on file between ${esc(name(meta, first.loc))} and ${esc(name(meta, second.loc))}.</p>`;
    const gap = arrive - leave;
    const ok = gap >= need;
    return `<div class="feedback ${ok ? '' : 'bad'}">${esc(name(meta, first.loc))} → ${esc(name(meta, second.loc))}: the journey takes ${need} minutes; these entries allow ${gap < 0 ? 'none (they overlap)' : gap + ' minutes'}. ${ok ? 'Possible.' : '<b>Impossible journey.</b>'}</div>`;
  },

  toggle(el, app, id) {
    const e = app.engine;
    const sel = e.run.timeline.selected;
    const i = sel.indexOf(id);
    if (i >= 0) sel.splice(i, 1); else { sel.push(id); if (sel.length > 2) sel.shift(); }
    lastResult = '';
    app.audio.play('select');
    if (sel.length === 2 && e.diff.timeline !== 'type') this.test(el, app, false);
    e.save();
    this.render(el, app);
    el.querySelector(`[data-tl="${id}"]`)?.focus();
  },

  test(el, app, typed) {
    const e = app.engine;
    const entries = e.data.timeline.entries;
    const [a, b] = e.run.timeline.selected.map(id => entries.find(x => x.id === id));
    if (!a || !b) return;
    if (!a.ref || !b.ref) { lastResult = `<div class="feedback">One of these entries is background only and cannot prove a contradiction.</div>`; this.render(el, app); return; }
    if (typed && !hardType) { lastResult = `<div class="feedback bad">Choose the type of conflict first.</div>`; this.render(el, app); return; }
    const r = e.testPair(a.ref, b.ref, 'timeline', typed ? { type: hardType } : {});
    if (r.contradiction) { lastResult = `<div class="feedback good"><b>${r.isNew ? 'Conflict proven' : 'Already proven'}: ${r.contradiction.id} · ${esc(r.contradiction.title)}</b> (${esc(conflictTypeLabel(r.contradiction.type))}).<br>${esc(r.contradiction.conclusion)}</div>`; }
    else if (r.wrongType) { lastResult = `<div class="feedback bad">These entries may conflict, but not as "${esc(conflictTypeLabel(hardType))}". Think about what kind of impossibility it is.</div>`; }
    else lastResult = `<div class="feedback">No proven conflict between these two entries.</div>`;
    announce(lastResult.replace(/<[^>]+>/g, ' '));
    if (typed) this.render(el, app);
  },
};

function name(meta, id) { return (meta.locations.find(l => l.id === id) || { name: id }).name; }

// CASEFILE — settings: defaults, persistence, immediate application, and the settings screen.
import * as storage from './storage.js';
import { esc, icon, openModal, confirmModal, announce, $ } from './navigation.js';
import { DIFFICULTY } from './game-engine.js';

export const DEFAULTS = {
  music: 0.5, effects: 0.7, mute: false,
  animation: 'full', reducedMotion: 'system',
  brightness: 1, grain: true, highContrast: false,
  textSize: 1, dialogueSpeed: 'normal', defaultDifficulty: 'normal',
};

export class Settings extends EventTarget {
  constructor() {
    super();
    const r = storage.read('settings');
    this.values = { ...DEFAULTS, ...(r.ok && r.value ? r.value : {}) };
    this.mq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (this.mq) this.mq.addEventListener('change', () => this.apply());
  }
  get(k) { return this.values[k]; }
  set(k, v) {
    this.values[k] = v;
    storage.write('settings', this.values);
    this.apply();
    this.dispatchEvent(new CustomEvent('change', { detail: { key: k, value: v } }));
  }
  reset() { this.values = { ...DEFAULTS }; storage.write('settings', this.values); this.apply(); this.dispatchEvent(new CustomEvent('change', { detail: {} })); }
  reducedMotion() {
    const r = this.values.reducedMotion;
    if (r === 'on') return true;
    if (r === 'off') return false;
    return !!(this.mq && this.mq.matches);
  }
  apply() {
    const h = document.documentElement;
    h.dataset.anim = this.values.animation;
    h.classList.toggle('reduce-motion', this.reducedMotion());
    h.style.setProperty('--brightness', this.values.brightness);
    h.classList.toggle('bright-1', +this.values.brightness === 1);
    h.classList.toggle('no-grain', !this.values.grain);
    h.classList.toggle('hc', !!this.values.highContrast);
    h.style.setProperty('--text-scale', this.values.textSize);
  }
}

const seg = (key, cur, opts) => `<div class="seg" role="group" aria-label="${esc(key)}">${opts.map(([v, l]) => `<button type="button" data-set="${key}" data-val="${v}" aria-pressed="${String(cur) === String(v)}">${l}</button>`).join('')}</div>`;

export function renderSettings(app) {
  const s = app.settings, el = $('#screen-settings');
  const pct = v => Math.round(v * 100) + '%';
  el.innerHTML = `<div class="page">
    <button type="button" class="btn ghost small back-btn" data-back>${icon('left')}Back</button>
    <div class="page-head"><h1>Settings</h1><span class="muted">Every change applies immediately and is saved.</span></div>
    <div class="settings-grid">
      <section class="panel"><h2>Sound</h2>
        <div class="setting"><label class="s-label" for="s-music"><span>Music volume</span><output id="o-music">${pct(s.get('music'))}</output></label><input id="s-music" type="range" min="0" max="1" step="0.05" value="${s.get('music')}" data-range="music"></div>
        <div class="setting"><label class="s-label" for="s-effects"><span>Effects volume</span><output id="o-effects">${pct(s.get('effects'))}</output></label><input id="s-effects" type="range" min="0" max="1" step="0.05" value="${s.get('effects')}" data-range="effects"></div>
        <label class="toggle"><input type="checkbox" data-check="mute" ${s.get('mute') ? 'checked' : ''}>Mute all sound</label>
      </section>
      <section class="panel"><h2>Motion</h2>
        <div class="setting"><span class="s-label">Animation intensity</span>${seg('animation', s.get('animation'), [['full', 'Full'], ['subtle', 'Subtle'], ['off', 'Off']])}</div>
        <div class="setting"><span class="s-label">Reduced motion</span>${seg('reducedMotion', s.get('reducedMotion'), [['system', 'System'], ['on', 'On'], ['off', 'Off']])}</div>
      </section>
      <section class="panel"><h2>Display</h2>
        <div class="setting"><label class="s-label" for="s-bright"><span>Brightness</span><output id="o-brightness">${pct(s.get('brightness'))}</output></label><input id="s-bright" type="range" min="0.7" max="1.3" step="0.05" value="${s.get('brightness')}" data-range="brightness"></div>
        <label class="toggle"><input type="checkbox" data-check="grain" ${s.get('grain') ? 'checked' : ''}>Film grain</label>
        <label class="toggle"><input type="checkbox" data-check="highContrast" ${s.get('highContrast') ? 'checked' : ''}>High contrast</label>
        <div class="btn-row" style="margin-top:.5rem"><button type="button" class="btn" data-fullscreen>${icon('fullscreen')}${document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'}</button></div>
      </section>
      <section class="panel"><h2>Text and dialogue</h2>
        <div class="setting"><span class="s-label">Text size</span>${seg('textSize', s.get('textSize'), [[0.9, '90%'], [1, '100%'], [1.15, '115%'], [1.3, '130%']])}</div>
        <div class="setting"><span class="s-label">Dialogue speed</span>${seg('dialogueSpeed', s.get('dialogueSpeed'), [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['instant', 'Instant']])}</div>
      </section>
      <section class="panel"><h2>Game</h2>
        <div class="setting"><span class="s-label">Default difficulty for new cases</span>${seg('defaultDifficulty', s.get('defaultDifficulty'), Object.values(DIFFICULTY).map(d => [d.id, d.label]))}</div>
        <div class="btn-row"><button type="button" class="btn" data-tutorial>${icon('play')}Replay tutorial</button></div>
      </section>
      <section class="panel"><h2>Saves</h2>
        <div class="btn-row"><button type="button" class="btn" data-export>${icon('download')}Export save file</button>
          <label class="btn" for="import-file">${icon('upload')}Import save file</label><input id="import-file" type="file" accept="application/json,.json" class="sr-only" data-import></div>
        <div class="btn-row" style="margin-top:.6rem"><button type="button" class="btn" data-delete-case ${storage.read('run').value ? '' : 'disabled'}>${icon('trash')}Delete the current case</button></div>
        <hr class="divider"><button type="button" class="btn" data-reset style="border-color:var(--red)">${icon('trash')}Reset all progress</button>
      </section>
    </div></div>`;

  el.querySelector('[data-back]').addEventListener('click', () => app.closeSettings());
  el.querySelectorAll('[data-range]').forEach(r => r.addEventListener('input', () => {
    const k = r.dataset.range; s.set(k, +r.value);
    el.querySelector('#o-' + k).textContent = pct(+r.value);
  }));
  el.querySelectorAll('[data-check]').forEach(c => c.addEventListener('change', () => { s.set(c.dataset.check, c.checked); }));
  el.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.set; const v = isNaN(+b.dataset.val) ? b.dataset.val : +b.dataset.val;
    s.set(k, v);
    el.querySelectorAll(`[data-set="${k}"]`).forEach(x => x.setAttribute('aria-pressed', x === b));
    app.audio.play('button');
  }));
  el.querySelector('[data-fullscreen]').addEventListener('click', async ev => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch (e) { announce('Fullscreen is not available here.'); }
    ev.currentTarget.innerHTML = `${icon('fullscreen')}${document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'}`;
  });
  el.querySelector('[data-tutorial]').addEventListener('click', () => app.startTutorial(null));
  el.querySelector('[data-export]').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(storage.exportAll(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `casefile-save-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    app.toast('Save exported', 'Your profile, settings and open case were saved to a file.', 'good');
  });
  el.querySelector('[data-import]').addEventListener('change', async ev => {
    const f = ev.target.files[0]; if (!f) return;
    let obj; try { obj = JSON.parse(await f.text()); } catch (e) { app.toast('Import failed', 'That file is not readable.', 'info'); return; }
    const r = storage.importAll(obj);
    if (!r.ok) { app.toast('Import failed', r.error, 'info'); return; }
    app.reloadFromStorage();
    app.toast('Save imported', 'Your profile and settings have been restored.', 'good');
    renderSettings(app);
  });
  el.querySelector('[data-delete-case]').addEventListener('click', async () => {
    if (await confirmModal('Delete the current case?', 'Your open case, its board and its report draft will be removed. Your profile is kept.', 'Delete case', true)) { app.deleteCurrentCase(); renderSettings(app); }
  });
  el.querySelector('[data-reset]').addEventListener('click', () => {
    const m = openModal({ title: 'Reset all progress?', body: `<p>This removes your profile, achievements, open case and settings. It cannot be undone.</p><label class="field"><span>Type RESET to confirm</span><input type="text" id="reset-confirm" autocomplete="off" data-autofocus></label>`,
      actions: [{ label: 'Cancel' }, { label: 'Reset everything', primary: true, id: 'reset-go', onClick: h => { if (h.el.querySelector('#reset-confirm').value.trim().toUpperCase() !== 'RESET') { h.el.querySelector('#reset-confirm').focus(); announce('Type RESET to confirm.'); return true; } app.resetAll(); } }] });
  });
}

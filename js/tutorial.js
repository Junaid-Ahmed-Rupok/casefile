// CASEFILE — interactive tutorial coach. Steps come from the tutorial case pack.
import { esc, $, $$ } from './navigation.js';

export class Tutorial {
  constructor(app) { this.app = app; this.root = $('#coach-root'); this.active = false; }

  start() {
    const e = this.app.engine;
    this.steps = (e.data.meta.tutorial && e.data.meta.tutorial.steps) || [];
    if (!this.steps.length) return;
    this.active = true;
    e.run.tutorialStep = e.run.tutorialStep || 0;
    this.onChange = () => this.evaluate();
    e.addEventListener('change', this.onChange);
    this.timer = setInterval(() => this.highlight(), 700);
    this.evaluate();
  }
  stop() {
    this.active = false;
    if (this.app.engine && this.onChange) this.app.engine.removeEventListener('change', this.onChange);
    clearInterval(this.timer);
    this.root.innerHTML = '';
    $$('.coach-target').forEach(n => n.classList.remove('coach-target'));
  }
  get step() { return this.steps[this.app.engine.run.tutorialStep]; }

  evaluate() {
    if (!this.active) return;
    const e = this.app.engine;
    while (this.step && this.step.waitFor && e.check(this.step.waitFor)) { e.run.tutorialStep++; e.save(); }
    if (!this.step) { this.stop(); return; }
    this.render();
  }
  advance() { this.app.engine.run.tutorialStep++; this.app.engine.save(); this.evaluate(); }

  render() {
    const s = this.step, e = this.app.engine;
    const n = e.run.tutorialStep + 1, total = this.steps.length;
    const key = s.id;
    if (this.root.dataset.step !== key) {
      this.root.dataset.step = key;
      this.root.innerHTML = `<div class="coach" role="dialog" aria-live="polite" aria-label="Tutorial">
        <div class="eyebrow">Prologue · step ${n} of ${total}</div><strong>${esc(s.title)}</strong><p>${esc(s.text)}</p>
        <div class="btn-row">${s.next ? '<button type="button" class="btn primary small" data-coach="next">Next</button>' : ''}<button type="button" class="btn ghost small" data-coach="skip">Skip tutorial</button></div></div>`;
      this.root.querySelector('[data-coach="next"]')?.addEventListener('click', () => this.advance());
      this.root.querySelector('[data-coach="skip"]').addEventListener('click', () => this.app.skipTutorial());
    }
    this.highlight();
  }
  highlight() {
    if (!this.active || !this.step) return;
    $$('.coach-target').forEach(n => n.classList.remove('coach-target'));
    const sels = (this.step.target || '').split(',').map(x => x.trim()).filter(Boolean);
    for (const sel of sels) {
      const el = [...document.querySelectorAll(sel)].find(x => x.offsetParent !== null);
      if (el) { el.classList.add('coach-target'); break; }
    }
  }
}

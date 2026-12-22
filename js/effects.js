// CASEFILE — visual effects: canvas rain, toasts, the contradiction thread, fingerprint loader, case transition.
import { esc, icon, $ } from './navigation.js';

// ---------- Rain ----------
export class Rain {
  constructor(canvas, settings) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.settings = settings;
    this.drops = []; this.splashes = []; this.running = false; this.last = 0;
    this.resize = this.resize.bind(this); this.frame = this.frame.bind(this);
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); else if (this.wanted) this.start(); });
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.c.width = this.w * dpr; this.c.height = this.h * dpr; this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(260, this.w * this.h / 6000));
    this.drops = Array.from({ length: n }, () => this.drop(true));
  }
  drop(init) { const z = Math.random(); return { x: Math.random() * (this.w + 200) - 100, y: init ? Math.random() * this.h : -20 - Math.random() * 100, z, v: 600 + z * 900, l: 10 + z * 22 }; }
  start() {
    this.wanted = true;
    const still = this.settings.reducedMotion() || this.settings.get('animation') === 'off';
    this.c.classList.add('on');
    if (!this.w) this.resize();
    if (still) { this.drawStill(); return; }
    if (this.running) return;
    this.running = true; this.last = performance.now(); requestAnimationFrame(this.frame);
  }
  pause() { this.running = false; }
  stop() { this.wanted = false; this.running = false; this.c.classList.remove('on'); this.ctx.clearRect(0, 0, this.w || 0, this.h || 0); }
  drawStill() { const g = this.ctx; g.clearRect(0, 0, this.w, this.h); g.strokeStyle = 'rgba(170,185,210,.18)'; g.lineWidth = 1; for (const d of this.drops.slice(0, 80)) { g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x - 3, d.y + d.l); g.stroke(); } }
  frame(now) {
    if (!this.running) return;
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now;
    const g = this.ctx, density = this.settings.get('animation') === 'subtle' ? .5 : 1;
    g.clearRect(0, 0, this.w, this.h);
    g.lineCap = 'round';
    const count = Math.floor(this.drops.length * density);
    for (let i = 0; i < count; i++) {
      const d = this.drops[i];
      d.y += d.v * dt; d.x -= d.v * dt * .12;
      if (d.y > this.h) { if (d.z > .6 && this.splashes.length < 60) this.splashes.push({ x: d.x, y: this.h - Math.random() * 40, t: 0 }); this.drops[i] = this.drop(false); continue; }
      g.strokeStyle = `rgba(175,190,215,${.08 + d.z * .22})`; g.lineWidth = .6 + d.z * 1.1;
      g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x + d.l * .12, d.y - d.l); g.stroke();
    }
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i]; s.t += dt;
      if (s.t > .35) { this.splashes.splice(i, 1); continue; }
      g.strokeStyle = `rgba(190,205,225,${.35 * (1 - s.t / .35)})`; g.lineWidth = 1;
      g.beginPath(); g.ellipse(s.x, s.y, 2 + s.t * 30, 1 + s.t * 6, 0, 0, Math.PI * 2); g.stroke();
    }
    requestAnimationFrame(this.frame);
  }
}

// ---------- Toasts ----------
const queue = [];
let showing = 0;
export function toast(title, text = '', kind = 'info', iconName) {
  queue.push({ title, text, kind, iconName });
  pump();
}
function pump() {
  const root = $('#toasts');
  while (showing < 3 && queue.length) {
    const t = queue.shift(); showing++;
    const el = document.createElement('div');
    el.className = `toast ${t.kind}`;
    el.setAttribute('role', 'status');
    el.innerHTML = `<div class="t-title">${icon(t.iconName || (t.kind === 'achievement' ? 'medal' : t.kind === 'good' ? 'check' : 'evidence'))}${esc(t.title)}</div>${t.text ? `<p>${esc(t.text)}</p>` : ''}`;
    root.append(el);
    setTimeout(() => { el.classList.add('leaving'); setTimeout(() => { el.remove(); showing--; pump(); }, 280); }, 4200);
  }
}

// ---------- Contradiction: a red thread snaps tight across the screen ----------
export function threadSnap(settings) {
  return new Promise(res => {
    const root = $('#thread-fx');
    if (settings.reducedMotion() || settings.get('animation') === 'off') { res(); return; }
    const el = document.createElement('div');
    const angle = (Math.random() * 16 - 8).toFixed(1);
    el.style.cssText = `position:fixed;left:-5vw;right:-5vw;top:48%;height:3px;z-index:880;pointer-events:none;transform-origin:left center;background:linear-gradient(90deg,#7a1f24,#c43b42 20%,#ff6b72 50%,#c43b42 80%,#7a1f24);box-shadow:0 0 18px rgba(196,59,66,.8);rotate:${angle}deg;animation:snapThread ${settings.get('animation') === 'subtle' ? 700 : 1100}ms cubic-bezier(.2,.9,.25,1.2) forwards;`;
    root.append(el);
    setTimeout(() => { el.remove(); res(); }, 1150);
  });
}

// ---------- Fingerprint loader ----------
export function buildFingerprint(svg) {
  let paths = '';
  for (let i = 0; i < 14; i++) {
    const rx = 8 + i * 3.6, ry = 10 + i * 4.4, gap = (i % 3) * .35 + .4;
    const a0 = -Math.PI / 2 + gap, a1 = Math.PI * 1.5 - gap;
    const p = a => [60 + Math.cos(a) * rx, 72 + Math.sin(a) * ry * (a > Math.PI * .5 ? .9 : 1)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    paths += `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${rx} ${ry} 0 1 1 ${x1.toFixed(1)} ${y1.toFixed(1)}"/>`;
  }
  svg.innerHTML = paths;
  const els = [...svg.querySelectorAll('path')];
  els.forEach(p => { const L = p.getTotalLength ? p.getTotalLength() : 200; p.style.strokeDasharray = L; p.style.strokeDashoffset = L; p.dataset.len = L; });
  return progress => {
    const per = 1 / els.length;
    els.forEach((p, i) => { const f = Math.max(0, Math.min(1, (progress - i * per) / per)); p.style.strokeDashoffset = (1 - f) * p.dataset.len; });
  };
}

// ---------- Case opening transition (3 s, skippable) ----------
export function caseTransition(meta, settings) {
  return new Promise(res => {
    const el = $('#screen-transition');
    if (settings.reducedMotion() || settings.get('animation') === 'off') { res(); return; }
    const total = settings.get('animation') === 'subtle' ? 1600 : 3000;
    el.innerHTML = `<div class="tr-dark"></div><div class="tr-folder"><div class="back"></div><div class="paper"><div class="cn">CASE <span class="typed"></span><span class="caret"></span></div><div class="ct">${esc(meta.title)}</div></div><div class="front"><span>CASEFILE</span></div></div><div class="tr-skip">Press any key or tap to skip</div>`;
    el.classList.add('is-active');
    const typed = el.querySelector('.typed');
    const num = meta.number;
    let i = 0;
    const typer = setInterval(() => { if (i < num.length) typed.textContent += num[i++]; else clearInterval(typer); }, 260);
    const timers = [setTimeout(() => {}, 0)];
    let done = false;
    const finish = () => { if (done) return; done = true; clearInterval(typer); timers.forEach(clearTimeout); el.classList.remove('is-active'); el.innerHTML = ''; window.removeEventListener('keydown', finish, true); el.removeEventListener('pointerdown', finish); res(); };
    setTimeout(() => { typed.textContent = num; }, 1400 + num.length * 260);
    timers.push(setTimeout(finish, total));
    window.addEventListener('keydown', finish, true);
    el.addEventListener('pointerdown', finish);
  });
}

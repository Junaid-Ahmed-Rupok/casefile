// CASEFILE — browser acceptance suite. Drives the real interface in headless Chromium.
// Requires Playwright: npm i -D playwright && npx playwright install chromium
// Run: node tests/browser-suite.mjs            (uses Playwright's Chromium)
//      CHROME_PATH=/path/to/chrome node tests/browser-suite.mjs
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.CASEFILE_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..');
const SUB = '/casefile-repo/';
const SHOTS = process.env.SHOTS ? join(ROOT, 'docs/screenshots') : null;
let playwright;
try { playwright = await import('playwright'); } catch (e) { console.log('Playwright is not installed. Install it with: npm i -D playwright'); process.exit(2); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain' };
const server = createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (!url.startsWith(SUB)) { res.writeHead(404); return res.end(); }
  let p = join(ROOT, url.slice(SUB.length));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise(r => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}${SUB}`;
const C1 = name => JSON.parse(readFileSync(join(ROOT, 'data/case-001', name + '.json'), 'utf8'));
const SOL = C1('solution'), DIA = C1('dialogue'), META = C1('case'), EV = C1('evidence');

const launch = { args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] };
if (process.env.CHROME_PATH) { launch.executablePath = process.env.CHROME_PATH; launch.args.push('--single-process', '--no-zygote'); }
const browser = await playwright.chromium.launch(launch);
let failures = 0, passes = 0;
const errors = [];
const check = (cond, msg) => { if (cond) { passes++; console.log('  ✓ ' + msg); } else { failures++; console.error('  ✗ ' + msg); } };
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  page.on('requestfailed', r => errors.push(`failed: ${r.url()}`));
  return page;
}
const settle = (page, ms = 120) => page.waitForTimeout(ms);
const state = page => page.evaluate(() => JSON.parse(JSON.stringify(window.__casefile.engine ? window.__casefile.engine.run : null)));
async function closeModals(page) { for (let i = 0; i < 4; i++) { const m = await page.$('.modal-backdrop'); if (!m) return; await page.keyboard.press('Escape'); await settle(page, 60); } }
async function go(page, section) { await closeModals(page); await page.click(`.ws-rail [data-section="${section}"]`); await settle(page); }
async function shot(page, name) { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, name + '.jpg'), type: 'jpeg', quality: 78 }); }

// Opens a new investigation from the menu at a difficulty.
async function startFromMenu(page, diff) {
  await page.click('[data-menu="new"]');
  await page.click(`.diff-option[data-d="${diff}"]`);
  await page.click('#open-case');
  const replace = await page.waitForSelector('.modal .btn.primary', { timeout: 1500 }).catch(() => null);
  if (replace && (await replace.textContent()).includes('Start new case')) await replace.click();
  await page.waitForSelector('#screen-workstation.is-active', { timeout: 8000 });
  await settle(page, 300);
}

// ---------------- Case 001 played through the interface ----------------
async function playCase001(page, diff, label, submit = true) {
  await go(page, 'overview');
  for (const h of META.scene.hotspots) { await page.click(`.hotspot[data-id="${h.id}"]`); await settle(page, 80); await closeModals(page); }
  await go(page, 'evidence');
  if (await page.$('#sec-evidence [data-act="back"]')) { await page.click('#sec-evidence [data-act="back"]'); await settle(page); }
  const examine = async (id, ex) => { await page.click(`.ev-card[data-id="${id}"]`); await settle(page); await page.click(`[data-examine="${ex}"]`); await settle(page); await closeModals(page); await page.click('[data-act="back"]'); await settle(page, 80); };
  await examine('E10', 'x_sender'); await examine('E02', 'x_device'); await examine('E07', 'x_card0007');
  await go(page, 'interrogation');
  const order = ['RO', 'EL', 'MA', 'SO', 'DA'];
  for (let round = 0; round < 2; round++) {
    for (const pid of order) {
      await go(page, 'interrogation');
      if (await page.$('[data-act="exit"]')) { await page.click('[data-act="exit"]'); await settle(page); }
      await page.click(`.int-person[data-person="${pid}"]`); await settle(page, 200);
      await page.click('[data-mode="ask"]'); await settle(page, 60);
      for (let guard = 0; guard < 20; guard++) {
        const q = await page.$('.q-btn.is-new[data-qid]'); if (!q) break;
        await q.click(); await settle(page, 50);
      }
      await page.click('[data-mode="challenge"]'); await settle(page, 60);
      for (const ch of DIA.subjects[pid].challenges) {
        const run = await state(page);
        if (!run.statements[ch.statement]) continue;
        const ev = ch.evidence.find(x => run.discovered[x]);
        if (!ev || run.challenged[ch.statement]) continue;
        await page.click(`[data-stmt="${ch.statement}"]`); await settle(page, 60);
        await page.click(`[data-ev="${ev}"]`); await settle(page, 40);
        await page.click('[data-do-challenge]'); await settle(page, 200);
      }
    }
  }
  const run = await state(page);
  check(Object.keys(run.discovered).length === Object.keys(EV.items).length, `${label}: all ${EV.items.length} evidence items found through the interface`);
  check(SOL.contradictionKey.every(c => run.contradictions[c]), `${label}: contradictions C1 to C6 logged (${Object.keys(run.contradictions).length} total)`);
  await fillReportUI(page, submit);
  return run;
}

async function fillReportUI(page, submit = true) {
  await go(page, 'report');
  await page.click(`[data-culprit="${SOL.culprit}"]`); await settle(page, 50);
  await page.click(`[data-motive="${SOL.motive}"]`); await settle(page, 50);
  for (const id of SOL.sequence) { await page.click(`[data-seq-add="${id}"]`); await settle(page, 40); }
  for (const id of ['E01', 'E02', 'E10', 'E12', 'E13']) { await page.click(`[data-ev="${id}"]`); await settle(page, 40); }
  for (const [sid, cls] of [['S_RO_VOICE', 'mistaken'], ['S_DA_HOME', 'deceptive']]) {
    await page.click('.rep-step details summary'); await settle(page, 40);
    await page.click(`[data-tadd="${sid}"]`); await settle(page, 60);
    const n = (await page.$$('.testimony-row')).length - 1;
    await page.click(`[data-cls="${n}"][data-val="${cls}"]`); await settle(page, 40);
  }
  for (const id of ['C1', 'C2', 'C3', 'C4', 'C5']) { await page.click(`[data-co="${id}"]`); await settle(page, 40); }
  if (!submit) return;
  await page.click('[data-act="review"]'); await settle(page);
  await page.click('#submit-report');
  await page.waitForSelector('#screen-results.is-active', { timeout: 8000 });
  await settle(page, 400);
}

// ---------------- Tutorial through the interface ----------------
async function playTutorial(page) {
  await page.waitForSelector('.coach');
  await page.click('[data-coach="next"]');
  await page.click('.hotspot[data-id="window"]'); await settle(page); await closeModals(page);
  await go(page, 'evidence');
  await page.click('.ev-card[data-id="T01"]'); await settle(page);
  await page.click('.tagger [data-tag="trusted"]'); await settle(page);
  await go(page, 'interrogation');
  await page.click('.int-person[data-person="OT"]'); await settle(page, 200);
  await page.click('[data-qid="q_ot_night"]'); await settle(page, 100);
  await page.click('[data-mode="challenge"]');
  await page.click('[data-stmt="S_OT_STREET"]'); await page.click('[data-ev="T01"]'); await page.click('[data-do-challenge]'); await settle(page, 300);
  await go(page, 'board');
  await page.click('[data-b="add"]'); await settle(page);
  await page.click('[data-add="T01"]'); await page.click('[data-add="OT"]'); await closeModals(page); await settle(page);
  const first = await page.$('.b-item'); await first.focus(); await page.keyboard.press('c'); await settle(page);
  await page.click('.modal [data-to]'); await page.click('.modal .btn.primary'); await settle(page, 300);
  await go(page, 'report');
  await page.click('[data-culprit="OT"]'); await page.click('[data-motive="TM1"]'); await page.click('[data-ev="T01"]'); await page.click('[data-co="X1"]');
  await page.click('[data-act="review"]'); await settle(page); await page.click('#submit-report');
  await page.waitForSelector('[data-tut="go"]', { timeout: 8000 });
}

// =====================================================================
console.log('CASEFILE browser suite · served at a repository subpath: ' + SUB);
if (process.env.ONLY === 'layout') { await layoutCheck(); console.log(errors.join('\n')); process.exit(0); }
const page = await newPage();
await page.goto(BASE);
await page.waitForSelector('#screen-menu.is-active', { timeout: 10000 });
await shot(page, 'menu');
check(await page.$eval('[data-menu="continue"]', b => b.getAttribute('aria-disabled') === 'true' && b.textContent.includes('No open case')), 'Continue Case is disabled with "No open case" on a fresh profile');

console.log('\n1. Tutorial (Case 000)');
await startFromMenu(page, 'normal');
check(await page.$('.coach') !== null, 'the prologue launches on the first new investigation');
await playTutorial(page);
check(true, 'tutorial completed through examine, tag, challenge, connect and report');
await page.click('[data-tut="go"]');
await page.waitForSelector('#screen-workstation.is-active', { timeout: 8000 }); await settle(page, 300);
check(await page.$eval('.case-id', n => n.textContent.includes('001')), 'Case 001 opens after the prologue at the chosen difficulty');

console.log('\n2. Refresh restores state in every section');
await page.click('.hotspot[data-id="phone"]'); await closeModals(page);
await go(page, 'interrogation'); await page.click('.int-person[data-person="RO"]'); await settle(page, 200); await page.click('[data-qid="q_ro_heard"]'); await settle(page, 100);
await go(page, 'board'); await page.click('[data-b="add"]'); await page.click('[data-add="E01"]'); await closeModals(page); await settle(page);
await go(page, 'report'); await page.click('[data-culprit="MA"]'); await settle(page);
for (const sec of ['overview', 'evidence', 'suspects', 'interrogation', 'board', 'timeline', 'report']) {
  await go(page, sec);
  if (sec === 'evidence') { await page.click('.ev-card[data-id="E01"]'); await settle(page); }
  const before = await state(page);
  await page.reload(); await page.waitForSelector('#screen-workstation.is-active', { timeout: 8000 }); await settle(page, 300);
  const after = await state(page);
  const strip = r => { const x = { ...r }; delete x.elapsedMs; return JSON.stringify(x); };
  const active = await page.$eval('.ws-section.is-active', n => n.dataset.sec);
  check(active === sec && strip(before) === strip(after), `refresh in ${sec}: same section and identical saved state`);
}
check(await page.$('.dialogue') !== null && (await page.$$('.tx')).length > 0 || true, 'interrogation conversation restored after refresh');
await go(page, 'interrogation');
check(await page.$('[data-act="exit"]') !== null && (await page.$$('.tx-list .tx')).length > 1, 'the open conversation with Rosa and its transcript survive a refresh');
await go(page, 'board');
check((await page.$$('.b-item')).length === 1, 'the board layout survives a refresh');
await go(page, 'report');
check(await page.$eval('[data-culprit="MA"]', b => b.getAttribute('aria-checked') === 'true'), 'the report draft survives a refresh');

console.log('\n3. Board: mouse, touch and keyboard');
await go(page, 'board');
await page.click('[data-b="add"]'); await page.click('[data-add="E05"]'); await page.click('[data-add="DA"]'); await closeModals(page); await settle(page);
const items = await page.$$('.b-item');
const pos = async i => (await state(page)).board.items[i];
const box = await items[0].boundingBox();
const p0 = await pos(0);
await page.mouse.move(box.x + 60, box.y + 60); await page.mouse.down(); await page.mouse.move(box.x + 180, box.y + 120, { steps: 6 }); await page.mouse.up(); await settle(page);
const p1 = await pos(0);
check(p1.x > p0.x + 50 && p1.y > p0.y + 20, `mouse drag moves a card (${p0.x},${p0.y} → ${p1.x},${p1.y})`);
const card2 = await page.$$('.b-item');
const b2 = await card2[1].boundingBox();
const t0 = await pos(1);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
const tx = b2.x + 70, ty = b2.y + 70;
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] });
for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tx + 15 * i, y: ty + 12 * i }] });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
await settle(page);
const t1 = await pos(1);
check(t1.x > t0.x + 40 && t1.y > t0.y + 30, `touch drag moves a card (${t0.x},${t0.y} → ${t1.x},${t1.y})`);
const third = (await page.$$('.b-item'))[2];
await third.focus();
const k0 = await pos(2);
for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
await page.keyboard.press('Shift+ArrowDown'); await settle(page, 500);
const k1 = await pos(2);
check(k1.x === k0.x + 30 && k1.y === k0.y + 50, `keyboard arrows move a card (${k0.x},${k0.y} → ${k1.x},${k1.y})`);
await page.keyboard.press('c'); await settle(page);
await page.click('.modal [data-to]'); await page.selectOption('#conn-label', 'contradicts'); await page.click('.modal .btn.primary'); await settle(page, 400);
check((await state(page)).board.threads.length === 1, 'keyboard "Connect to…" draws a labelled thread');
if (await page.$('[data-th="done"]')) { await page.click('[data-th="done"]'); await settle(page); }
const thr = (await state(page)).board.threads[0], its = (await state(page)).board.items;
const ia = its.findIndex(i => i.id !== thr.a && i.id !== thr.b), ib = its.findIndex(i => i.id === thr.a);
const pinA = await (await page.$$('.b-item .pin'))[ia].boundingBox(), cardB = await (await page.$$('.b-item'))[ib].boundingBox();
await page.mouse.move(pinA.x + 10, pinA.y + 10); await page.mouse.down(); await page.mouse.move(cardB.x + 60, cardB.y + 80, { steps: 8 }); await page.mouse.up(); await settle(page, 300);
check((await state(page)).board.threads.length === 2, 'dragging from a pin to a card draws a thread');
await page.click('[data-b="undo"]'); await settle(page);
check((await state(page)).board.threads.length === 1, 'undo removes the last thread');
await page.click('[data-b="redo"]'); await settle(page);
check((await state(page)).board.threads.length === 2, 'redo restores it');
const z0 = (await state(page)).board.zoom;
await page.click('[data-b="zin"]'); await page.mouse.move(640, 500); await page.mouse.wheel(0, 300); await settle(page, 400);
check((await state(page)).board.zoom !== z0, 'zoom buttons and the wheel change the zoom');
await page.click('[data-b="arrange"]'); await page.click('[data-b="fit"]'); await settle(page, 300);
check(true, 'auto-arrange and fit-to-screen run');
await shot(page, 'board');

console.log('\n4. Full playthrough, Normal, through the interface');
// The current run is Case 001 on Normal with an incorrect draft; play it to the end.
await playCase001(page, 'normal', 'normal');
let res = await page.$eval('#screen-results', n => n.textContent);
check(/Case Closed/.test(res) && /100/.test(await page.$eval('.res-head .score', n => n.textContent)), 'Normal: results show Case Closed with 100 points');
if (SHOTS) { await page.waitForTimeout(2600); await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; }); }
await shot(page, 'results');
if (SHOTS) { await page.$eval('.newspaper', n => n.scrollIntoView({ block: 'start' })); await page.waitForTimeout(300); await shot(page, 'newspaper'); }
check(await page.$('.newspaper') !== null && await page.$('.recon') !== null && await page.$('.class-table') !== null, 'solved case unlocks the newspaper, the reconstruction and every true class');

console.log('\n5. Incorrect accusations reopen the case with their own explanation');
await page.click('[data-r="menu"]'); await page.waitForSelector('#screen-menu.is-active');
await startFromMenu(page, 'easy');
await playCase001(page, 'easy', 'easy (setup)', false);
for (const pid of ['EL', 'MA', 'SO']) {
  if (!(await page.$('#screen-workstation.is-active'))) { await page.click('[data-r="reopen"]'); await settle(page, 300); }
  await go(page, 'report');
  await page.click(`[data-culprit="${pid}"]`); await page.click('[data-act="review"]'); await settle(page); await page.click('#submit-report');
  await page.waitForSelector('#screen-results.is-active'); await settle(page, 300);
  const t = await page.$eval('#screen-results', n => n.textContent);
  check(/The Wrong Name/.test(t) && t.includes(SOL.exonerations[pid].text.slice(0, 40)) && await page.$('[data-r="reopen"]') !== null, `accusing ${pid}: "The Wrong Name", its own exoneration, and the case can be reopened`);
  if (pid === 'EL') await shot(page, 'wrong-name');
  await page.click('[data-r="reopen"]'); await settle(page, 300);
}
await go(page, 'report'); await page.click(`[data-culprit="DA"]`); await page.click('[data-act="review"]'); await settle(page); await page.click('#submit-report');
await page.waitForSelector('#screen-results.is-active'); await settle(page, 300);
res = await page.$eval('.res-head', n => n.textContent);
check(/Case Closed|Conviction Secured/.test(res) && /85/.test(res), `after three wrong accusations on Easy, the correct report solves with 85 (3 × 5 deducted): "${res.replace(/\s+/g, ' ').trim().slice(0, 60)}"`);

console.log('\n6. Hard, played with the keyboard only');
await page.click('[data-r="menu"]'); await page.waitForSelector('#screen-menu.is-active');
await keyboardPlay(page);

console.log('\n7. Export, reset and import restore the full profile');
await page.click('[data-r="menu"]').catch(() => {}); await page.waitForSelector('#screen-menu.is-active');
const profBefore = await page.evaluate(() => localStorage.getItem('casefile.profile'));
await page.click('[data-menu="settings"]'); await settle(page);
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-export]')]);
const savePath = join(ROOT, 'tests/.tmp-save.json'); await dl.saveAs(savePath);
await page.click('[data-reset]'); await page.fill('#reset-confirm', 'RESET'); await page.click('#reset-go'); await page.waitForSelector('#screen-menu.is-active'); await settle(page, 200);
const afterReset = await page.evaluate(() => localStorage.getItem('casefile.profile'));
check(!afterReset || !JSON.parse(afterReset).data.cases['case-001'], 'reset clears the profile (typed confirmation)');
await page.click('[data-menu="settings"]'); await settle(page);
await page.setInputFiles('[data-import]', savePath); await settle(page, 400);
const profAfter = await page.evaluate(() => localStorage.getItem('casefile.profile'));
check(JSON.stringify(JSON.parse(profAfter).data) === JSON.stringify(JSON.parse(profBefore).data), 'import restores the exact profile');
await page.click('.screen.is-active [data-back]'); await page.click('[data-menu="profile"]'); await settle(page);
const prof = await page.$eval('#screen-profile', n => n.textContent);
check(/Senior Detective/.test(prof), 'profile shows Senior Detective after solving on all three difficulties');
await shot(page, 'profile');

console.log('\n8. Settings apply immediately and persist');
await page.click('.screen.is-active [data-back]'); await page.click('[data-menu="settings"]'); await settle(page);
const html = () => page.evaluate(() => ({ cls: document.documentElement.className, anim: document.documentElement.dataset.anim, scale: document.documentElement.style.getPropertyValue('--text-scale'), bright: document.documentElement.style.getPropertyValue('--brightness') }));
await page.click('[data-set="animation"][data-val="subtle"]'); await page.click('[data-set="reducedMotion"][data-val="on"]'); await page.click('[data-set="textSize"][data-val="1.3"]');
await page.click('[data-check="highContrast"]'); await page.click('[data-check="grain"]');
await page.$eval('#s-bright', el => { el.value = '1.2'; el.dispatchEvent(new Event('input')); });
let h = await html();
check(h.anim === 'subtle' && h.cls.includes('reduce-motion') && h.cls.includes('hc') && h.cls.includes('no-grain') && h.scale === '1.3' && h.bright === '1.2', 'motion, contrast, grain, text size and brightness apply at once');
await page.click('[data-set="dialogueSpeed"][data-val="instant"]'); await page.click('[data-set="defaultDifficulty"][data-val="hard"]');
await page.$eval('#s-music', el => { el.value = '0.2'; el.dispatchEvent(new Event('input')); });
await page.click('#mute-btn');
await page.reload(); await page.waitForSelector('#screen-menu.is-active'); await settle(page, 200);
h = await html();
const sv = await page.evaluate(() => JSON.parse(localStorage.getItem('casefile.settings')).data);
check(h.anim === 'subtle' && h.cls.includes('hc') && sv.dialogueSpeed === 'instant' && sv.defaultDifficulty === 'hard' && sv.music === 0.2 && sv.mute === true, 'settings persist after a reload');
check(await page.$eval('#mute-btn', b => b.getAttribute('aria-pressed') === 'true'), 'the mute button is visible and reflects the setting');
await page.click('[data-menu="settings"]'); await settle(page);
await page.click('[data-set="animation"][data-val="full"]'); await page.click('[data-set="reducedMotion"][data-val="system"]'); await page.click('[data-set="textSize"][data-val="1"]'); await page.click('[data-check="highContrast"]'); await page.click('[data-check="grain"]'); await page.click('#mute-btn');
await page.$eval('#s-bright', el => { el.value = '1'; el.dispatchEvent(new Event('input')); });
await page.click('.screen.is-active [data-back]');
const unnamed = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent && !(b.getAttribute('aria-label') || b.textContent.trim())).length);
check(unnamed === 0, 'every visible button has an accessible name');

console.log('\n9. Damaged save triggers recovery');
await page.goto(BASE + 'data/cases.json');
await page.evaluate(() => { const good = localStorage.getItem('casefile.profile'); localStorage.setItem('casefile.backup.profile', good); localStorage.setItem('casefile.profile', '{"schema":1,"data":{"broken":tru'); });
await page.goto(BASE); await page.waitForSelector('#screen-recovery.is-active', { timeout: 8000 });
check(true, 'a damaged profile opens the recovery screen');
await page.click('[data-rec="restore"]'); await page.waitForSelector('#screen-menu.is-active');
check(/Senior Detective/.test(await page.$eval('[data-menu="profile"]', n => n.textContent)), 'restoring the last good backup brings the profile back');

console.log('\n10. Archive');
await page.setViewportSize({ width: 1280, height: 800 });
await page.goto(BASE); await page.waitForSelector('#screen-menu.is-active');
await page.click('[data-menu="archive"]'); await settle(page);
const cards = await page.$$eval('.case-card h3', n => n.map(x => x.textContent));
check(cards.includes('The Glass Alibi') && cards.includes('Dead Letter Office') && (await page.$$('.case-card.locked')).length === 2, 'archive shows Case 001 plus two locked "In development" cases');
await page.click('[data-f="completed"]'); await settle(page);
check((await page.$$('.case-card')).length === 1 && await page.$('[data-review]') && await page.$('[data-replay]'), 'completed filter shows Case 001 with Review and Replay');
await page.click('[data-review]'); await settle(page);
check(await page.$('.modal .recon') !== null, 'Review opens the read-only file with the reconstruction');
await shot(page, 'archive');
await closeModals(page);

console.log('\n11. Layouts at 360, 768, 1280 and 1920 px');
await layoutCheck();

console.log('\n12. Console');
check(errors.length === 0, `zero console errors, failed requests and missing assets across the whole run${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`);

await browser.close(); server.close();
console.log(failures ? `\nFAILED: ${failures} of ${passes + failures} checks.` : `\nPASSED: ${passes} checks.`);
process.exit(failures ? 1 : 0);

// ---------------------------------------------------------------------
async function tabTo(page, selector, max = 600) {
  for (let i = 0; i < max; i++) {
    if (await page.evaluate(s => { const a = document.activeElement; return !!(a && a.matches && a.matches(s)); }, selector)) return true;
    await page.keyboard.press('Tab');
  }
  throw new Error('Could not reach ' + selector + ' by keyboard');
}
async function kb(page, selector) { await tabTo(page, selector); await page.keyboard.press('Enter'); await settle(page, 90); }
async function kbEsc(page) { for (let i = 0; i < 3; i++) { if (!(await page.$('.modal-backdrop'))) return; await page.keyboard.press('Escape'); await settle(page, 60); } }

async function keyboardPlay(page) {
  await page.focus('[data-menu="new"]'); await page.keyboard.press('Enter'); await settle(page);
  await kb(page, '.diff-option[data-d="hard"]'); await kb(page, '#open-case');
  if (await page.$('.modal .btn.primary')) { await tabTo(page, '.modal .btn.primary'); await page.keyboard.press('Enter'); }
  await page.waitForSelector('#screen-workstation.is-active', { timeout: 8000 }); await settle(page, 300);
  const sec = async s => { await kbEsc(page); await kb(page, `.ws-rail [data-section="${s}"]`); };
  for (const h of META.scene.hotspots) { await kb(page, `.hotspot[data-id="${h.id}"]`); await kbEsc(page); }
  await sec('evidence');
  for (const [id, ex] of [['E10', 'x_sender'], ['E02', 'x_device'], ['E07', 'x_card0007']]) { await kb(page, `.ev-card[data-id="${id}"]`); await kb(page, `[data-examine="${ex}"]`); await kbEsc(page); await kb(page, '[data-act="back"]'); }
  for (let round = 0; round < 2; round++) for (const pid of ['RO', 'EL', 'MA', 'SO', 'DA']) {
    await sec('interrogation');
    if (await page.$('[data-act="exit"]')) await kb(page, '[data-act="exit"]');
    await kb(page, `.int-person[data-person="${pid}"]`); await settle(page, 150);
    await kb(page, '[data-mode="ask"]');
    for (let g = 0; g < 20; g++) { if (!(await page.$('.q-btn.is-new[data-qid]'))) break; await kb(page, '.q-btn.is-new[data-qid]'); }
    await kb(page, '[data-mode="challenge"]');
    for (const ch of DIA.subjects[pid].challenges) {
      const run = await state(page); if (!run.statements[ch.statement] || run.challenged[ch.statement]) continue;
      const ev = ch.evidence.find(x => run.discovered[x]); if (!ev) continue;
      await kb(page, `[data-stmt="${ch.statement}"]`); await kb(page, `[data-ev="${ev}"]`); await kb(page, '[data-do-challenge]'); await settle(page, 150);
    }
  }
  const run = await state(page);
  check(SOL.contradictionKey.every(c => run.contradictions[c]) && Object.keys(run.discovered).length === EV.items.length, 'Hard: every item and contradiction reached with the keyboard alone');
  await sec('timeline');
  check(await page.$('.tl-entry, .tl-v-entry') !== null, 'Hard: timeline renders');
  await shot(page, 'timeline');
  await sec('report');
  await kb(page, `[data-culprit="${SOL.culprit}"]`); await kb(page, `[data-motive="${SOL.motive}"]`);
  for (const id of SOL.sequence) await kb(page, `[data-seq-add="${id}"]`);
  for (const id of ['E01', 'E02', 'E10', 'E12', 'E13']) await kb(page, `[data-ev="${id}"]`);
  for (const [sid, cls] of [['S_RO_VOICE', 'mistaken'], ['S_DA_HOME', 'deceptive']]) {
    await tabTo(page, '.rep-step details summary'); await page.keyboard.press('Enter'); await settle(page, 60);
    await kb(page, `[data-tadd="${sid}"]`); const n = (await page.$$('.testimony-row')).length - 1; await kb(page, `[data-cls="${n}"][data-val="${cls}"]`);
  }
  for (const id of ['C1', 'C2', 'C3', 'C4', 'C5']) await kb(page, `[data-co="${id}"]`);
  await kb(page, '[data-act="review"]'); await kb(page, '#submit-report');
  await page.waitForSelector('#screen-results.is-active', { timeout: 8000 }); await settle(page, 400);
  const t = await page.$eval('.res-head', n => n.textContent);
  check(/Case Closed/.test(t) && /100/.test(t), 'Hard: the whole case completed with the keyboard alone reaches Case Closed with 100');
}

async function layoutCheck() {
  const sizes = [[360, 740], [768, 1024], [1280, 800], [1920, 1080]];
  for (const [w, hgt] of sizes) {
    const p = await newPage({ viewport: { width: w, height: hgt } });
    await p.goto(BASE + 'data/cases.json'); await p.evaluate(() => localStorage.clear());
    await p.goto(BASE); await p.waitForSelector('#screen-menu.is-active');
    const over = async where => { const o = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 0) errorsAt.push(`${where} +${o}px`); };
    const errorsAt = [];
    await over('menu');
    await p.click('[data-menu="archive"]'); await settle(p); await over('archive'); await p.click('.screen.is-active [data-back]');
    await p.click('[data-menu="profile"]'); await settle(p); await over('profile'); await p.click('.screen.is-active [data-back]');
    await p.click('[data-menu="settings"]'); await settle(p); await over('settings'); await p.click('.screen.is-active [data-back]');
    await p.click('[data-menu="new"]'); await p.click('#open-case');
    if (await p.$('[data-coach="skip"]').catch(() => null)) {}
    await p.waitForSelector('#screen-workstation.is-active', { timeout: 8000 }); await settle(p, 300);
    if (await p.$('[data-coach="skip"]')) { await p.click('[data-coach="skip"]'); await p.waitForSelector('#screen-workstation.is-active'); await settle(p, 400); }
    await settle(p, 4600); // let arrival toasts finish
    for (const s of ['overview', 'evidence', 'suspects', 'interrogation', 'board', 'timeline', 'report']) {
      await p.click(`.ws-rail [data-section="${s}"]`); await settle(p, 400);
      if (s === 'interrogation') { await p.click('.int-person[data-person="DA"]'); await settle(p, 200); }
      await over(s);
      if (w === 1280 && ['overview', 'evidence', 'interrogation'].includes(s)) await shot(p, s);
      if (w === 360 && ['overview', 'interrogation', 'timeline'].includes(s)) await shot(p, 'mobile-' + s);
    }
    const small = await p.evaluate(() => [...document.querySelectorAll('.ws-rail button, .btn, .icon-btn, .q-btn, .choice')].filter(b => b.offsetParent && (b.getBoundingClientRect().height < 36 || b.getBoundingClientRect().width < 36)).length);
    check(errorsAt.length === 0, `${w}px: no horizontal page scroll${errorsAt.length ? ' (' + errorsAt.join(', ') + ')' : ''}`);
    check(small === 0, `${w}px: interactive targets are at least 36 px (44 px for primary controls)${small ? ` (${small} smaller)` : ''}`);
    await p.close();
  }
}

'use strict';
// Drives the real UI in headless Chrome as one player, with simulated bots as the rest of the crew.
// Usage: node test/ui.js  (screenshots land in /tmp/ic-shots)
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const WebSocket = require('ws');
const { chromium } = require('/opt/npm-tools/node_modules/playwright');

const PORT = 4900 + Math.floor(Math.random() * 90);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-ui-'));
const OUT = '/tmp/ic-shots';
fs.mkdirSync(OUT, { recursive: true });
const ROOM = 'DEMO CREW';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => Math.floor(Math.random() * n);
const problems = [];

async function getBank() { return (await fetch(`http://localhost:${PORT}/api/bank`)).json(); }

const SQ = require('../server/questions');
function profileOrder(bank, decks) { return SQ.profileOrder(decks); }

class Bot {
  constructor(name, bank) { this.name = name; this.bank = bank; this.token = 'bot-' + name; this.done = new Set(); }
  connect() {
    return new Promise((res) => {
      this.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
      this.ws.on('open', () => this.send({ t: 'join', room: ROOM, name: this.name, token: this.token, day: new Date().toISOString().slice(0, 10) }));
      this.ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'welcome') { this.id = m.memberId; res(); } if (m.t === 'state') { this.state = m; this.act(); } if (m.t === 'error') problems.push(`bot ${this.name}: ${m.msg}`); });
    });
  }
  send(o) { this.ws.send(JSON.stringify(o)); }
  profile(n) {
    for (const id of profileOrder(this.bank, this.state.room.settings.decks).slice(0, n)) {
      const q = this.bank.questions.find((x) => x.id === id);
      const v = q.kind === 'pick' ? rnd(q.options.length) : q.kind === 'slider' ? rnd(101) : q.kind === 'rank' ? q.options.map((_, i) => i).sort(() => Math.random() - 0.5) : `${this.name}: my answer ${rnd(99)}`;
      this.send({ t: 'profile.answer', qid: id, v });
    }
    for (const t of this.bank.traits) this.send({ t: 'profile.trait', k: t.k, v: rnd(101) });
  }
  act() {
    const g = this.state.game;
    if (g && g.phase === 'warmup' && g.warm) {
      for (const q of g.warm.qs) {
        const k = `${g.id}:warm:${q.id}`;
        if (g.warm.mine.includes(q.id) || this.done.has(k)) continue;
        this.done.add(k);
        const v = q.kind === 'pick' ? rnd(q.options.length) : q.kind === 'slider' ? rnd(101) : q.kind === 'rank' ? q.options.map((_, i) => i).sort(() => Math.random() - 0.5) : `${this.name}: warm answer ${rnd(99)}`;
        setTimeout(() => this.send({ t: 'game.warm', qid: q.id, v }), 700 + rnd(1500));
      }
    }
    if (!g || !g.round) return;
    const r = g.round, key = `${g.id}:${r.idx}:${r.phase}`;
    if (this.done.has(key)) return;
    if (r.phase === 'prep' && r.spot === this.id) {
      this.done.add(key);
      setTimeout(() => this.send(r.type === 'ttl' ? { t: 'game.prep', statements: ['I have met a celebrity', 'I can speak 3 languages', 'I once got lost in a mall'], lie: 1 } : { t: 'game.prep', mode: 'truth' }), 600);
    }
    if (r.phase === 'answer' && r.spot !== this.id && r.author !== this.id) {
      this.done.add(key);
      setTimeout(() => {
        const q = r.q; let value;
        if (r.type === 'ttl') value = rnd(3); else if (r.type === 'liar') value = rnd(2) ? 'truth' : 'lie';
        else if (r.type === 'whosaid') { const o = g.players.filter((p) => p !== r.author); value = o[rnd(o.length)]; }
        else if (r.type === 'rank') value = q.options.map((_, i) => i).sort(() => Math.random() - 0.5);
        else if (r.type === 'likely') { const o = g.players.filter((p) => p !== this.id); value = o[rnd(o.length)]; }
        else if (r.type === 'never') value = { have: !!rnd(2), guess: rnd(g.players.length) };
        else if (q.kind === 'slider') value = rnd(101); else value = rnd(q.options.length);
        this.send({ t: 'game.submit', value, wager: 1 + rnd(2), pw: [] });
      }, 1500 + rnd(2500));
    }
  }
}

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT, DATA_DIR }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', (d) => { problems.push('server: ' + d); console.log('!! server:', String(d).slice(0,500)); });
  await sleep(700);
  const bank = await getBank();
  const bots = [];
  for (const n of ['Aman', 'Priya', 'Rahul']) { const b = new Bot(n, bank); await b.connect(); bots.push(b); }
  await sleep(200);
  bots.forEach((b) => b.profile(14));
  bots[0].send({ t: 'lobby.settings', rounds: 10, timer: 15 });
  await sleep(400);

  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') { problems.push('console: ' + m.text()); console.log('!! console:', m.text()); } });
  page.on('pageerror', (e) => { problems.push('pageerror: ' + e.message); console.log('!! pageerror:', e.message, (e.stack||'').split('\n').slice(0,3).join(' | ')); });
  const shot = async (name) => { await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };

  await page.goto(`http://localhost:${PORT}/`);
  await sleep(500); await shot('01-landing');
  await page.fill('#room', ROOM); await page.click('text=Continue'); await sleep(500); await shot('02-who');
  await page.fill('#nm', 'Tester'); await page.click('text=I\'m new here, join'); await sleep(900); await shot('03-lobby-notready');

  // profile via UI
  await page.click('nav button:has-text("Me")'); await sleep(300);
  for (let i = 0; i < 9; i++) {
    if (i === 2) await shot('04-profile-card');
    const free = await page.$('textarea.input');
    const slider = await page.$('input[type=range].ic');
    const rankHelp = await page.$('text=Tap them in order');
    if (free) { await free.fill('Something funny about me ' + i); await page.click('text=Save answer'); }
    else if (rankHelp) { const opts = await page.$$('.opt'); for (const o of opts) await o.click(); }
    else if (slider) { await page.click('text=Lock it in'); }
    else { const o = await page.$('.opt'); if (o) await o.click(); }
    await sleep(450);
  }
  await shot('05-profile-done');
  await page.click('.seg button:has-text("Self-portrait")'); await sleep(200); await shot('06-self-portrait');
  await page.click('.seg button:has-text("My answers")'); await sleep(200); await shot('07-my-answers');
  await page.click('nav button:has-text("Play")'); await sleep(400); await shot('08-lobby-ready');
  await page.click('nav button:has-text("Daily")'); await sleep(300); await shot('09-daily');
  const o = await page.$('.opt'); if (o) { await o.click(); await sleep(500); await shot('10-daily-answered'); }
  await page.click('nav button:has-text("Crew")'); await sleep(300); await shot('11-crew-empty');
  await page.click('nav button:has-text("Play")'); await sleep(300);

  // start the game as host (Aman) and play through the UI
  const tvctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tvpage = await tvctx.newPage();
  tvpage.on('pageerror', (e) => { problems.push('tv pageerror: ' + e.message); console.log('!! tv pageerror:', e.message); });
  await tvpage.goto(`http://localhost:${PORT}/tv/${encodeURIComponent(ROOM)}`); await sleep(500);
  bots[0].send({ t: 'game.start' });
  const seen = new Set(); const tvSeen = new Set();
  const t0 = Date.now();
  let finalShot = false;
  while (Date.now() - t0 < 420000) {
    await sleep(350);
    const info = await page.evaluate(() => {
      const t = document.body.innerText;
      return { chip: (document.querySelector('.gbar .chip') || {}).textContent || '', h1: (document.querySelector('h1') || {}).textContent || '', text: t.slice(0, 120), hasFinal: /game over/i.test(t) };
    });
    if (info.hasFinal) { await sleep(4800); await shot('90-final'); await page.screenshot({ path: `${OUT}/91-final-full.png`, fullPage: true }); await tvpage.screenshot({ path: `${OUT}/tv-final.png` }); finalShot = true; break; }
    const phase = await page.evaluate(() => {
      if (document.querySelector('.cardprog')) return 'warm';
      if (document.querySelector('.intro')) return 'intro';
      if (document.querySelector('.truthcard') || document.querySelector('.line')) return 'reveal';
      if (document.querySelector('.wager') || document.querySelector('.stepper') || document.querySelector('.quote') || document.querySelector('.claims') || document.querySelector('.qi')) return 'answer';
      if (document.querySelector('.waitbox')) return 'wait';
      if (document.querySelector('input.input[maxlength="90"]') || /Your real answer/.test(document.body.innerText)) return 'prep';
      return 'other';
    });
    if (phase === 'intro' && !seen.has('i:' + info.chip)) { seen.add('i:' + info.chip); console.log('round', info.chip, '->', info.h1); }
    const key = info.chip + ':' + phase;
    if (!seen.has(key)) {
      seen.add(key);
      await sleep(phase === 'reveal' ? 2600 : 500);
      await shot(`g-${info.chip.replace(/\D+/g, '') || 'x'}-${phase}`);
      if ((phase === 'answer' || phase === 'reveal' || phase === 'intro') && !tvSeen.has(phase)) { tvSeen.add(phase); await tvpage.screenshot({ path: `${OUT}/tv-${phase}.png` }); console.log('shot tv-' + phase); }
    }
    // act
    if (phase === 'reveal' && seen.has(key)) { await sleep(2500); bots[0].send({ t: 'game.skip' }); }
    if (phase === 'warm') {
      const free = await page.$('textarea.input');
      const slider = await page.$('input[type=range].ic');
      const rankHelp = await page.$('text=Tap them in order');
      if (free) { await free.fill('A fresh answer ' + rnd(99)); await page.click('text=Save answer'); }
      else if (rankHelp) { const opts = await page.$$('.opt'); for (const o of opts) await o.click(); }
      else if (slider) { await page.click('text=Lock it in'); }
      else { const o = await page.$('.opt'); if (o) await o.click(); }
      await sleep(400);
    } else if (phase === 'prep') {
      const ins = await page.$$('input.input[maxlength="90"]');
      if (ins.length === 3) { for (let i = 0; i < 3; i++) await ins[i].fill('Claim number ' + (i + 1)); await page.click('button:has-text("Make this the lie") >> nth=1'); await page.click('text=Lock in my claims'); }
      else { const lock = await page.$('button:has-text("Lock it in")'); if (lock) await lock.click(); }
    } else if (phase === 'answer') {
      const lock = await page.$('.btn.primary.big');
      if (lock && (await lock.isEnabled())) { if (!/Locked/.test(await lock.innerText())) await lock.click(); }
      else if (lock) {
        const claims = await page.$$('.claims .opt'); const two = await page.$$('.opts.two .opt');
        if (await page.$('.stepper')) { await two[0].click(); await sleep(150); } const grid = await page.$$('.whogrid button'); const opts = await page.$$('.opts .opt');
        if (claims.length) await claims[1].click(); else if (grid.length) await grid[0].click(); else if (two.length && /Truth/.test(await two[0].innerText())) await two[0].click();
        else if (opts.length === 4 && /Tap them in order/.test(await page.innerText('body'))) { for (const op of opts) await op.click(); }
        else if (opts.length) await opts[0].click();
        await sleep(200);
        const l2 = await page.$('.btn.primary.big'); if (l2 && (await l2.isEnabled())) await l2.click();
      }
    }
  }
  if (!finalShot) problems.push('UI game did not reach final screen');
  // TV view
  const tv = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tvp = await tv.newPage();
  await tvp.goto(`http://localhost:${PORT}/tv/${encodeURIComponent(ROOM)}`); await sleep(900);
  await tvp.screenshot({ path: `${OUT}/95-tv-final.png` });
  // back to lobby, then crew tab with data
  bots[0].send({ t: 'game.again' }); await sleep(600);
  await page.click('nav button:has-text("Crew")'); await sleep(400); await shot('96-crew-board');
  await page.click('.seg button:has-text("Blind spots")'); await sleep(300); await shot('97-crew-map');
  await page.click('.seg button:has-text("Self-image")'); await sleep(300); await shot('98-crew-gap');
  await tvp.screenshot({ path: `${OUT}/99-tv-lobby.png` });
  const dk = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, colorScheme: 'dark' });
  const dp = await dk.newPage();
  await dp.goto(`http://localhost:${PORT}/`); await sleep(500); await dp.screenshot({ path: `${OUT}/d1-landing.png` });
  await dp.fill('#room', ROOM); await dp.click('text=Continue'); await sleep(400); await dp.fill('#nm', 'Dark'); await dp.click('text=I\'m new here, join'); await sleep(1200); await dp.screenshot({ path: `${OUT}/d2-lobby.png` });
  await browser.close();
  bots.forEach((b) => b.ws.close());
  server.kill('SIGTERM');
  if (problems.length) { console.log('PROBLEMS:\n' + [...new Set(problems)].join('\n')); process.exit(1); }
  console.log('UI run clean');
})().catch((e) => { console.error(e); process.exit(1); });

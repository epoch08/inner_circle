'use strict';
const { spawn } = require('child_process');
const path = require('path'); const os = require('os'); const fs = require('fs');
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 4600 + Math.floor(Math.random() * 90);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-rj-'));
const start = () => spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT, DATA_DIR }, stdio: ['ignore', 'pipe', 'pipe'] });
const problems = [];
(async () => {
  let srv = start(); await sleep(700);
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const A = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await A.newPage();
  p.on('pageerror', (e) => problems.push('pageerror ' + e.message));
  await p.goto(`http://localhost:${PORT}/`);
  await p.fill('#room', 'my crew'); await p.click('text=Continue'); await sleep(300);
  await p.fill('#nm', 'Zed'); await p.click('text=Create room and join'); await sleep(900);
  const inHub = async (pg) => (await pg.locator('.tabbar').count()) > 0;
  console.log('1 joined:', await inHub(p), 'url:', new URL(p.url()).pathname);
  await sleep(1800); console.log('  url after settle:', new URL(p.url()).pathname);
  await p.reload(); await sleep(1000);
  console.log('2 after reload still in hub:', await inHub(p), 'url:', decodeURIComponent(new URL(p.url()).pathname));
  // second device opens invite link
  const B = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const q = await B.newPage(); q.on('pageerror', (e) => problems.push('pageerror B ' + e.message));
  await q.goto(`http://localhost:${PORT}/r/MY%20CREW`); await sleep(600);
  console.log('3 invite link shows room step prefilled:', await q.inputValue('#room'));
  await q.click('text=Continue'); await sleep(500);
  console.log('  who-grid shows Zed disabled (playing):', await q.locator('.whogrid button:has-text("Zed")').isDisabled());
  await q.fill('#nm', 'Mia'); await q.click("text=I'm new here, join"); await sleep(900);
  console.log('  Mia joined hub:', await inHub(q));
  await q.screenshot({ path: '/tmp/ic-shots/rj-dark-lobby.png' });
  // server restarts
  srv.kill('SIGTERM'); await sleep(800);
  const banner = await p.locator('.conn').isVisible().catch(() => false);
  console.log('4 reconnect banner while server down:', banner);
  srv = start(); await sleep(4500);
  console.log('  after server restart, Zed back in hub:', await inHub(p), ' banner hidden:', !(await p.locator('.conn').isVisible()));
  console.log('  Mia back in hub:', await inHub(q));
  await p.screenshot({ path: '/tmp/ic-shots/rj-lobby-2players.png' });
  await browser.close(); srv.kill('SIGTERM');
  if (problems.length) { console.log('PROBLEMS', problems); process.exit(1); }
  console.log('REJOIN OK'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

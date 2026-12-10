'use strict';
// Checks that rooms survive a server restart through the Upstash-style REST store (mocked here).
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const WebSocket = require('ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MOCK = 4700 + Math.floor(Math.random() * 90);
const P1 = 4800 + Math.floor(Math.random() * 90);
const kv = new Map();
const calls = [];
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d));
  req.on('end', () => {
    if (req.headers.authorization !== 'Bearer tok') { res.writeHead(401); return res.end('{"error":"bad token"}'); }
    const a = JSON.parse(b); calls.push(a[0]);
    let result = null;
    if (a[0] === 'SET') { kv.set(a[1], a[2]); result = 'OK'; } else if (a[0] === 'GET') result = kv.get(a[1]) || null;
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ result }));
  });
});
function start(port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-r-'));
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: port, DATA_DIR: dir, UPSTASH_REDIS_REST_URL: `http://localhost:${MOCK}`, UPSTASH_REDIS_REST_TOKEN: 'tok' }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stderr.on('data', (d) => console.log('srv-err', String(d)));
  return p;
}
const peek = async (port) => (await fetch(`http://localhost:${port}/api/room?code=MYCREW`)).json();
(async () => {
  await new Promise((r) => mock.listen(MOCK, r));
  let s1 = start(P1); await sleep(700);
  console.log('before:', JSON.stringify(await peek(P1)));
  const ws = new WebSocket(`ws://localhost:${P1}/ws`);
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'join', room: 'MYCREW', name: 'Zed', token: 'devtoken', day: new Date().toISOString().slice(0, 10) }));
  await sleep(400);
  ws.send(JSON.stringify({ t: 'profile.answer', qid: 'b01', v: 2 }));
  await sleep(3800);
  console.log('mock commands seen:', calls.join(','));
  ws.close(); s1.kill('SIGTERM'); await sleep(600);
  const P2 = P1 + 100;
  const s2 = start(P2); await sleep(700);
  const after = await peek(P2);
  console.log('after restart (fresh disk):', JSON.stringify(after));
  s2.kill('SIGTERM'); mock.close();
  if (!after.exists || after.members[0].name !== 'Zed') { console.log('FAIL'); process.exit(1); }
  console.log('REMOTE OK');
  process.exit(0);
})();

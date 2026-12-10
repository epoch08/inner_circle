'use strict';
// A room saved by an older version should pick up the new decks and settings when it loads.
const { spawn } = require('child_process');
const path = require('path'); const os = require('os'); const fs = require('fs');
const WebSocket = require('ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 4800 + Math.floor(Math.random() * 90);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-mig-'));
const start = () => spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT, DATA_DIR }, stdio: 'ignore' });
const join = (msg) => new Promise((res) => {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  ws.on('open', () => ws.send(JSON.stringify(msg)));
  let wel = null;
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'welcome') wel = m; if (m.t === 'state') { res({ ws, st: m, wel }); } });
});
(async () => {
  let srv = start(); await sleep(700);
  const a = await join({ t: 'join', room: 'OLD ROOM', name: 'Zed', token: 'tok-zed-1' });
  const memberId = a.wel.memberId;
  a.ws.close(); await sleep(300);
  srv.kill('SIGTERM'); await sleep(900);
  const f = path.join(DATA_DIR, 'store.json');
  const db = JSON.parse(fs.readFileSync(f, 'utf8'));
  const rooms = db.rooms || db;
  const R = rooms['OLD ROOM'];
  R.settings = { decks: ['basics', 'guilty', 'hottakes', 'hypo', 'memories', 'hearts'], rounds: 10, timer: 25 };
  delete R.seen;
  fs.writeFileSync(f, JSON.stringify(db));
  srv = start(); await sleep(700);
  const b = await join({ t: 'join', room: 'OLD ROOM', memberId, token: 'tok-zed-1' });
  const s = b.st.room.settings;
  console.log('decks after load:', s.decks.length, 'warmup:', s.warmup, 'spicy included:', s.decks.includes('spicy'), 'has desi:', s.decks.includes('desi'));
  b.ws.close(); srv.kill('SIGTERM');
  if (s.decks.length === 13 && s.warmup === true && !s.decks.includes('spicy') && s.decks.includes('desi')) { console.log('MIGRATE OK'); process.exit(0); }
  console.log('MIGRATE FAILED'); process.exit(1);
})();

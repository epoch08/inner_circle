'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { Store } = require('./store');
const { Hub } = require('./hub');
const { DECKS, QUESTIONS, TRAITS } = require('./questions');
const { TYPE_INFO } = require('./game');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

const store = new Store();
const hub = new Hub(store);

const BANK = JSON.stringify({ decks: DECKS, questions: QUESTIONS, traits: TRAITS, types: TYPE_INFO });

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (url.pathname === '/api/bank') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' }); return res.end(BANK); }
  if (url.pathname === '/api/room') {
    return hub.peek(url.searchParams.get('code')).then((out) => {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(out));
    }).catch(() => { res.writeHead(500); res.end('{}'); });
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel.includes('..')) { res.writeHead(400); return res.end(); }
  let file = path.join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC)) { res.writeHead(400); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) file = path.join(PUBLIC, 'index.html'); // room links like /r/BOYS and /tv/BOYS
    fs.readFile(file, (e2, data) => {
      if (e2) { res.writeHead(404); return res.end('Not found'); }
      const ext = path.extname(file);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300' });
      res.end(data);
    });
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

wss.on('connection', (ws) => {
  const c = { ws, id: null, room: null, role: null, day: null, wantCrew: false, alive: true, bucket: 40, last: Date.now() };
  c.err = (code, msg) => { try { ws.send(JSON.stringify({ t: 'error', code, msg })); } catch (e) { /* closed */ } };
  ws.on('pong', () => { c.alive = true; });
  ws.on('message', (data) => {
    const now = Date.now();
    c.bucket = Math.min(40, c.bucket + (now - c.last) / 50);
    c.last = now;
    if (c.bucket < 1) return; // flood protection
    c.bucket -= 1;
    try { hub.onMessage(c, data.toString()); } catch (e) { console.error('[ws message]', e); }
  });
  ws.on('close', () => { try { hub.leave(c); } catch (e) { console.error(e); } });
  ws.on('error', () => {});
});

// keep connections alive through proxies and drop dead ones
const beat = setInterval(() => {
  wss.clients.forEach((ws) => { try { ws.ping(); } catch (e) { /* ignore */ } });
}, 25000);
beat.unref();

function shutdown() { console.log('[server] saving and exiting'); store.flushAndWait().finally(() => process.exit(0)); setTimeout(() => process.exit(0), 4000).unref(); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

server.listen(PORT, () => console.log(`Inner Circle running on http://localhost:${PORT}`));

'use strict';
// Plays full games with simulated players over real websockets.
// Usage: node test/sim.js [players=4] [rounds=8]
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');
const WebSocket = require('ws');

const N = Number(process.argv[2] || 4);
const ROUNDS = Number(process.argv[3] || 8);
const GAMES = Number(process.argv[4] || 1);
const PORT = 4300 + Math.floor(Math.random() * 500);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-'));
const ROOM = 'SIMROOM';
const NAMES = ['Aman', 'Priya', 'Rahul', 'Sneha', 'Kabir', 'Meera', 'Dev', 'Isha'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => Math.floor(Math.random() * n);
const getJSON = (p) => new Promise((res, rej) => http.get({ port: PORT, path: p }, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => res(JSON.parse(b))); }).on('error', rej));

let server;
const errors = [];
const log = (...a) => console.log(...a);

const SQ = require('../server/questions');
function profileOrder(bank, decks) { return SQ.profileOrder(decks); }

class Bot {
  constructor(name, bank) {
    this.name = name; this.bank = bank; this.state = null; this.token = 'tok-' + name + Math.random().toString(36).slice(2);
    this.seen = new Set(); this.submitted = new Set(); this.prepped = new Set(); this.roundsSeen = new Set(); this.types = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
      this.ws.on('open', () => this.send({ t: 'join', room: ROOM, name: this.name, token: this.token, day: new Date().toISOString().slice(0, 10) }));
      this.ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        if (m.t === 'welcome') { this.id = m.memberId; resolve(); }
        if (m.t === 'error') { errors.push(`${this.name}: ${m.code} ${m.msg}`); }
        if (m.t === 'state') { this.state = m; this.onState(); }
      });
      this.ws.on('error', reject);
    });
  }
  send(o) { this.ws.send(JSON.stringify(o)); }
  fillProfile(count) {
    const decks = this.state.room.settings.decks;
    const ids = profileOrder(this.bank, decks).slice(0, count);
    for (const id of ids) {
      const q = this.bank.questions.find((x) => x.id === id);
      let v;
      if (q.kind === 'pick') v = rnd(q.options.length);
      else if (q.kind === 'slider') v = rnd(101);
      else if (q.kind === 'rank') v = q.options.map((_, i) => i).sort(() => Math.random() - 0.5);
      else v = `${this.name} says answer ${rnd(1000)}`;
      this.send({ t: 'profile.answer', qid: id, v });
    }
    for (const t of this.bank.traits) this.send({ t: 'profile.trait', k: t.k, v: rnd(101) });
  }
  onState() {
    const g = this.state.game;
    if (g && g.phase === 'warmup' && g.warm) {
      for (const q of g.warm.qs) {
        const k = `${g.id}:warm:${q.id}`;
        if (g.warm.mine.includes(q.id) || this.submitted.has(k)) continue;
        this.submitted.add(k);
        let v;
        if (q.kind === 'pick') v = rnd(q.options.length);
        else if (q.kind === 'slider') v = rnd(101);
        else if (q.kind === 'rank') v = q.options.map((_, i) => i).sort(() => Math.random() - 0.5);
        else v = `${this.name} warm answer ${rnd(1000)}`;
        setTimeout(() => this.send(Math.random() < 0.08 ? { t: 'game.warm', qid: q.id, skip: true } : { t: 'game.warm', qid: q.id, v }), 80 + rnd(300));
      }
    }
    if (!g || !g.round) return;
    const r = g.round;
    const key = `${g.id}:${r.idx}`;
    this.roundsSeen.add(key);
    if (r.phase === 'prep' && r.spot === this.id && !this.prepped.has(key)) {
      this.prepped.add(key);
      setTimeout(() => {
        if (r.type === 'ttl') this.send({ t: 'game.prep', statements: ['I once ate 12 mangoes', 'I can juggle', 'I have never seen a movie'], lie: rnd(3) });
        else {
          const lie = Math.random() < 0.5;
          const options = r.q.options.length;
          const truth = r.truth;
          if (lie) { let c = rnd(options); if (c === truth) c = (c + 1) % options; this.send({ t: 'game.prep', mode: 'lie', claim: c }); }
          else this.send({ t: 'game.prep', mode: 'truth' });
        }
      }, 100 + rnd(300));
    }
    if (r.phase === 'answer' && r.spot !== this.id && r.author !== this.id && !this.submitted.has(key)) {
      this.submitted.add(key);
      setTimeout(() => {
        const q = r.q; let value;
        if (r.type === 'ttl') value = rnd(3);
        else if (r.type === 'liar') value = Math.random() < 0.5 ? 'truth' : 'lie';
        else if (r.type === 'whosaid') { const others = g.players.filter((p) => p !== r.author && p !== this.id); value = others[rnd(others.length)]; }
        else if (r.type === 'rank') value = q.options.map((_, i) => i).sort(() => Math.random() - 0.5);
        else if (r.type === 'likely') { const others = g.players.filter((p) => p !== this.id); value = others[rnd(others.length)]; }
        else if (r.type === 'never') value = { have: Math.random() < 0.5, guess: rnd(g.players.length) };
        else if (q.kind === 'slider') value = rnd(101);
        else value = rnd(q.options.length);
        const msg = { t: 'game.submit', value };
        if (['mind', 'majority', 'rank', 'trait', 'likely'].includes(r.type)) {
          msg.wager = 1 + rnd(3);
          msg.pw = Math.random() < 0.3 ? ['double'] : Math.random() < 0.3 ? ['shield'] : [];
          if (r.type !== 'likely' && Math.random() < 0.2) this.send({ t: 'game.peek' });
        }
        this.send(msg);
      }, 100 + rnd(400));
    }
    if (r.phase === 'reveal' && !this.types.some((x) => x.key === key)) this.types.push({ key, type: r.type, qid: (r.q && r.q.id) || null, reveal: r.reveal });
  }
  close() { this.ws.close(); }
}

async function main() {
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT, DATA_DIR }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (d) => process.stdout.write('[srv] ' + d));
  server.stderr.on('data', (d) => { errors.push('server stderr: ' + d); process.stderr.write('[srv-err] ' + d); });
  await sleep(700);
  const bank = await getJSON('/api/bank');
  log(`bank: ${bank.questions.length} questions, ${Object.keys(bank.decks).length} decks`);
  const peek0 = await getJSON('/api/room?code=' + ROOM);
  log('peek before:', JSON.stringify(peek0));

  const bots = [];
  for (let i = 0; i < N; i++) { const b = new Bot(NAMES[i], bank); await b.connect(); bots.push(b); await sleep(60); }
  await sleep(200);
  for (const b of bots) b.fillProfile(i0(b));
  function i0() { return 14; }
  await sleep(500);
  const host = bots[0];
  const st = host.state;
  log('members:', st.room.members.map((m) => `${m.name}(${m.answered}${m.ready ? ' ready' : ''})`).join(', '));
  host.send({ t: 'lobby.settings', rounds: ROUNDS, timer: 10 });
  await sleep(200);
  const perGame = [];
  const typeCount = {};
  for (let gi = 0; gi < GAMES; gi++) {
    host.types = [];
    host.send({ t: 'game.start' });
    const t0 = Date.now();
    let sawWarm = false;
    while (Date.now() - t0 < 600000) {
      await sleep(400);
      const s = host.state;
      if (s.game && s.game.phase === 'warmup') sawWarm = true;
      if (s.game && s.game.phase === 'final') break;
      if (s.game && s.game.round && s.game.round.phase === 'reveal') host.send({ t: 'game.skip' }); // speed things up
      if (Date.now() - t0 > 3000 && s.game && s.game.round && s.game.round.phase === 'intro') host.send({ t: 'game.skip' });
    }
    const s = host.state;
    if (!s.game || s.game.phase !== 'final') { errors.push(`game ${gi + 1} did not reach final`); break; }
    const f = s.game.final;
    log(`GAME ${gi + 1} warm-up seen: ${sawWarm}. FINAL ranked:`, f.ranked.map((r) => `${s.room.members.find((m) => m.id === r.id).name}:${r.score}`).join(', '));
    if (gi === GAMES - 1) {
      log('awards:', f.awards.map((a) => `${a.title}=${s.room.members.find((m) => m.id === a.id).name}`).join(', '));
      log('rounds played:', f.roundsPlayed, 'crew board:', JSON.stringify(s.crew.board.map((b) => [b.games, b.points, b.acc])));
    }
    if (f.roundsPlayed !== ROUNDS) errors.push(`game ${gi + 1} played ${f.roundsPlayed} rounds, expected ${ROUNDS}`);
    const ids = host.types.map((t) => t.qid || ('T:' + t.type)).filter((x) => !x.startsWith('T:'));
    perGame.push(ids);
    log(`  types: ${host.types.map((t) => t.type).join(' ')}`);
    for (const t of host.types) typeCount[t.type] = (typeCount[t.type] || 0) + 1;
    if (gi === 0) for (const t of host.types.slice(0, 3)) log('sample reveal', t.type, JSON.stringify(t.reveal).slice(0, 300));
    if (gi < GAMES - 1) { host.send({ t: 'game.again' }); await sleep(400); }
  }
  log('round types seen by host:', JSON.stringify(typeCount));
  if (GAMES > 1) {
    const all = perGame.flat();
    const dups = all.filter((x, i) => all.indexOf(x) !== i);
    log(`questions used across ${GAMES} games: ${all.length}, repeated: ${dups.length}`, dups.length ? JSON.stringify([...new Set(dups)]) : '');
  }

  // daily
  const q = host.state.daily && host.state.daily.q;
  if (!q) errors.push('no daily'); else {
    host.send({ t: 'daily.answer', v: q.kind === 'slider' ? 40 : 0 });
    await sleep(300);
    log('daily after answering:', JSON.stringify(host.state.daily).slice(0, 200));
  }
  // play again
  host.send({ t: 'game.again' });
  await sleep(300);
  if (host.state.room.phase !== 'lobby') errors.push('did not return to lobby');
  // reconnect test: new bot with same token resumes
  const again = new Bot(NAMES[1], bank); again.token = bots[1].token; again.name = NAMES[1];
  await new Promise((res) => { again.ws = new WebSocket(`ws://localhost:${PORT}/ws`); again.ws.on('open', () => again.send({ t: 'join', room: ROOM, memberId: bots[1].id, token: bots[1].token })); again.ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.t === 'welcome') { log('resume ok as', m.memberId === bots[1].id); res(); } }); });

  bots.forEach((b) => b.close());
  again.close();
  await sleep(300);
  server.kill('SIGTERM');
  await sleep(300);
  const saved = fs.existsSync(path.join(DATA_DIR, 'store.json'));
  log('store.json saved:', saved);
  if (errors.length) { console.error('ERRORS:\n' + errors.join('\n')); process.exit(1); }
  log('OK');
}
main().catch((e) => { console.error(e); try { server.kill(); } catch (x) { /* */ } process.exit(1); });

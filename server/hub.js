'use strict';
const crypto = require('crypto');
const { BY_ID, DECKS, TRAITS, TRAIT_BY_KEY, DAILY_POOL, validAnswer, setAnswer } = require('./questions');
const { Game } = require('./game');

const MIN_READY = 8;
const MIN_READY_WARM = 4; // with fresh cards on, a short profile is enough to start
const MAX_MEMBERS = 12;
const DEFAULT_DECKS = Object.keys(DECKS).filter((d) => d !== 'spicy');
const rid = () => crypto.randomBytes(4).toString('hex').slice(0, 6);
const rtoken = () => crypto.randomBytes(12).toString('hex');

function normCode(s) {
  return String(s || '').normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24);
}
function normName(s) { return String(s || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16); }

const BADGES = [
  { id: 'rookie', name: 'First Blood', emoji: '🩸', desc: 'Played a game', test: (S) => (S.games || 0) >= 1 },
  { id: 'regular', name: 'Regular', emoji: '🔁', desc: 'Played 5 games', test: (S) => (S.games || 0) >= 5 },
  { id: 'veteran', name: 'Veteran', emoji: '🎖️', desc: 'Played 15 games', test: (S) => (S.games || 0) >= 15 },
  { id: 'champ', name: 'Champion', emoji: '👑', desc: 'Won a game', test: (S) => (S.wins || 0) >= 1 },
  { id: 'dynasty', name: 'Dynasty', emoji: '🏰', desc: 'Won 5 games', test: (S) => (S.wins || 0) >= 5 },
  { id: 'sharp', name: 'Sharp Eye', emoji: '🎯', desc: '70%+ accuracy over 25 guesses', test: (S) => (S.accN || 0) >= 25 && S.accSum / S.accN >= 70 },
  { id: 'roller', name: 'High Roller', emoji: '🎰', desc: '10 all-in bets', test: (S) => (S.allin || 0) >= 10 },
  { id: 'silver', name: 'Silver Tongue', emoji: '🐍', desc: 'Fooled 15 people', test: (S) => (S.fooled || 0) >= 15 },
  { id: 'detective', name: 'Lie Detector', emoji: '🔍', desc: 'Caught 15 lies', test: (S) => (S.caught || 0) >= 15 },
  { id: 'streaker', name: 'Streaker', emoji: '🔥', desc: '7-day daily streak', test: (S) => (S.bestDaily || 0) >= 7 },
  { id: 'open', name: 'Open Book', emoji: '📖', desc: 'Easy to read (75%+ over 8 spotlights)', test: (S) => (S.spotN || 0) >= 8 && S.readN && S.readSum / S.readN >= 75 },
  { id: 'enigma', name: 'Enigma', emoji: '🌫️', desc: 'Hard to read (40% or less over 8 spotlights)', test: (S) => (S.spotN || 0) >= 8 && S.readN && S.readSum / S.readN <= 40 },
];

function dayOk(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return false;
  const t = Date.parse(d + 'T12:00:00Z');
  return Math.abs(t - Date.now()) < 3 * 86400000;
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function yesterday(d) { return new Date(Date.parse(d + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10); }


// Rooms saved by an older version get the newer decks and settings the first time they load.
function migrate(R) {
  const s = R.settings || (R.settings = { decks: DEFAULT_DECKS.slice(), rounds: 10, timer: 25 });
  if (typeof s.warmup !== 'boolean') s.warmup = true;
  const known = Array.isArray(s.knownDecks) ? s.knownDecks : ['basics', 'guilty', 'hottakes', 'hypo', 'memories', 'hearts', 'spicy'];
  for (const d of Object.keys(DECKS)) {
    if (!known.includes(d) && d !== 'spicy' && !s.decks.includes(d)) s.decks.push(d);
  }
  s.knownDecks = Object.keys(DECKS);
  s.decks = s.decks.filter((d) => DECKS[d]);
  if (!s.decks.length) s.decks = DEFAULT_DECKS.slice();
  if (!R.seen || typeof R.seen !== 'object') R.seen = {};
}

class Room {
  constructor(R, hub) {
    this.R = R;
    this.hub = hub;
    this.store = hub.store;
    this.conns = new Set();
    this.game = null;
    this.flushQueued = false;
    this.idleTimer = null;
  }

  // ----- members and presence -----
  isConnected(id) { for (const c of this.conns) if (c.id === id && c.ws.readyState === 1) return true; return false; }
  hostId() {
    const R = this.R;
    if (R.hostId && R.members[R.hostId] && this.isConnected(R.hostId)) return R.hostId;
    const alive = R.order.find((id) => this.isConnected(id));
    return alive || R.hostId;
  }
  decks() { return this.R.settings.decks; }
  answeredIn(M) { return Object.keys(M.answers).filter((k) => BY_ID[k] && this.decks().includes(BY_ID[k].deck)).length; }
  minReady() { return this.R.settings.warmup === false ? MIN_READY : MIN_READY_WARM; }
  ready(M) { return this.answeredIn(M) >= this.minReady(); }
  phase() { return this.game ? (this.game.phase === 'final' ? 'final' : 'game') : 'lobby'; }

  broadcast() {
    if (this.flushQueued) return;
    this.flushQueued = true;
    setImmediate(() => { this.flushQueued = false; this.flush(); });
  }
  flush() {
    for (const c of this.conns) {
      if (c.ws.readyState !== 1) continue;
      try { c.ws.send(JSON.stringify(this.snapshotFor(c))); } catch (e) { /* closed */ }
    }
  }
  send(c, obj) { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(obj)); }
  emitAll(obj) { for (const c of this.conns) this.send(c, obj); }

  // ----- snapshot -----
  snapshotFor(c) {
    const R = this.R;
    const host = this.hostId();
    const members = R.order.map((id) => {
      const M = R.members[id];
      return { id, name: M.name, color: M.color, connected: this.isConnected(id), answered: this.answeredIn(M), traits: Object.keys(M.traits || {}).length, ready: this.ready(M), host: id === host };
    });
    const me = c.id ? R.members[c.id] : null;
    const out = {
      t: 'state', now: Date.now(),
      room: { code: R.code, phase: this.phase(), hostId: host, settings: R.settings, members, tvs: [...this.conns].filter((x) => x.role === 'tv').length, minReady: this.minReady() },
      me: me ? { id: me.id, name: me.name, color: me.color, answers: Object.fromEntries(Object.entries(me.answers).map(([k, a]) => [k, { v: a.v, ts: a.ts, n: (a.prev || []).length }])), traits: me.traits || {}, stats: me.stats || {} } : null,
      game: this.game ? this.game.viewFor(c.id) : null,
      daily: this.dailyFor(c),
    };
    if (c.wantCrew || this.phase() === 'final') out.crew = this.crewData();
    return out;
  }

  dailyFor(c) {
    const day = c.day;
    if (!day) return null;
    const R = this.R;
    const qid = DAILY_POOL[hashStr(R.code + day) % DAILY_POOL.length].id;
    const q = BY_ID[qid];
    const d = (R.daily && R.daily[day]) || { qid, answers: {} };
    const mine = c.id ? d.answers[c.id] : null;
    const out = { day, q: { id: q.id, kind: q.kind, text: q.you + '?', options: q.options, lo: q.lo, hi: q.hi, pair: !!q.pair }, answered: !!mine, mine: mine ? mine.v : null, total: Object.keys(d.answers).length, members: R.order.length };
    const S = c.id ? (R.members[c.id].stats || {}) : {};
    out.streak = S.dailyStreak || 0;
    out.best = S.bestDaily || 0;
    if (mine) {
      out.results = Object.entries(d.answers).map(([id, a]) => ({ id, v: a.v }));
    }
    return out;
  }

  badgesFor(M) { const S = M.stats || {}; return BADGES.filter((b) => { try { return !!b.test(S); } catch (e) { return false; } }).map((b) => b.id); }

  crewData() {
    const R = this.R;
    const season = new Date().toISOString().slice(0, 7);
    const board = R.order.map((id) => {
      const M = R.members[id], S = M.stats || {};
      return { id, points: S.points || 0, season: (S.seasons || {})[season] || 0, wins: S.wins || 0, games: S.games || 0, acc: S.accN ? Math.round(S.accSum / S.accN) : null, read: S.readN ? Math.round(S.readSum / S.readN) : null, badges: this.badgesFor(M), streak: S.dailyStreak || 0, answers: Object.keys(M.answers).length };
    });
    const matrix = {};
    for (const [g, row] of Object.entries(R.matrix || {})) {
      if (!R.members[g]) continue;
      for (const [s, c] of Object.entries(row)) {
        if (!R.members[s] || !c.n) continue;
        (matrix[g] = matrix[g] || {})[s] = { avg: Math.round(c.s / c.n), n: c.n };
      }
    }
    const gap = {};
    for (const id of R.order) {
      const M = R.members[id];
      const per = (R.perceived || {})[id] || {};
      const arr = [];
      for (const t of TRAITS) {
        const self = (M.traits || {})[t.k];
        const c = per[t.k];
        if (typeof self === 'number' || (c && c.n)) arr.push({ k: t.k, self: typeof self === 'number' ? self : null, others: c && c.n ? Math.round(c.s / c.n) : null, n: c ? c.n : 0 });
      }
      gap[id] = arr;
    }
    const history = (R.games || []).slice(-8).reverse().map((g) => ({ ts: g.ts, rounds: g.rounds, ranked: Object.entries(g.scores).sort((a, b) => b[1] - a[1]).map(([id, score]) => ({ id, name: (R.members[id] ? R.members[id].name : g.names[id]), score })) }));
    return { season, board, matrix, gap, history, badges: BADGES.map(({ id, name, emoji, desc }) => ({ id, name, emoji, desc })) };
  }

  // ----- lifecycle -----
  afterGame() { this.broadcast(); }

  attach(c) { this.conns.add(c); if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; } }
  detach(c) {
    this.conns.delete(c);
    if (!this.conns.size) {
      this.idleTimer = setTimeout(() => {
        if (this.game) { this.game.destroy(); this.game = null; }
        this.hub.live.delete(this.R.code);
      }, 20 * 60 * 1000);
    }
    this.broadcast();
  }

  // ----- messages -----
  handle(c, m) {
    const R = this.R;
    const id = c.id;
    const M = id ? R.members[id] : null;
    const isHost = id && id === this.hostId();
    switch (m.t) {
      case 'react': {
        const e = String(m.e || '').slice(0, 4);
        if (!e || !M) return;
        this.emitAll({ t: 'react', from: id, e, k: Math.random() });
        return;
      }
      case 'crew.watch': c.wantCrew = !!m.on; this.broadcast(); return;
      case 'me.rename': {
        if (!M) return;
        const nm = normName(m.name);
        if (!nm || R.order.some((x) => x !== id && R.members[x].name.toLowerCase() === nm.toLowerCase())) return this.send(c, { t: 'error', code: 'name_taken', msg: 'That name is already used in this room.' });
        M.name = nm; this.store.touch(R); this.broadcast(); return;
      }
      case 'profile.answer': {
        if (!M) return;
        const q = BY_ID[m.qid];
        const v = validAnswer(q, m.v);
        if (v === undefined) return;
        setAnswer(M, q, v);
        this.store.touch(R); this.broadcast(); return;
      }
      case 'profile.clear': {
        if (!M) return;
        delete M.answers[m.qid]; this.store.touch(R); this.broadcast(); return;
      }
      case 'profile.trait': {
        if (!M || !TRAIT_BY_KEY[m.k]) return;
        const v = Number(m.v);
        if (!(v >= 0 && v <= 100)) return;
        (M.traits = M.traits || {})[m.k] = Math.round(v);
        this.store.touch(R); this.broadcast(); return;
      }
      case 'profile.sync': {
        if (!M) return;
        this.mergeSync(M, m);
        this.store.touch(R); this.broadcast(); return;
      }
      case 'lobby.settings': {
        if (!isHost || this.game) return;
        const s = R.settings;
        if (Array.isArray(m.decks)) {
          const d = m.decks.filter((x) => DECKS[x]);
          if (d.length) s.decks = d;
        }
        if (Number.isInteger(m.rounds) && m.rounds >= 4 && m.rounds <= 24) s.rounds = m.rounds;
        if (Number.isInteger(m.timer) && m.timer >= 10 && m.timer <= 60) s.timer = m.timer;
        if (typeof m.warmup === 'boolean') s.warmup = m.warmup;
        this.store.touch(R); this.broadcast(); return;
      }
      case 'game.start': {
        if (!isHost || this.game) return;
        const players = R.order.filter((x) => this.isConnected(x) && this.ready(R.members[x]));
        if (players.length < 2) return this.send(c, { t: 'error', code: 'not_enough', msg: 'You need at least 2 players with finished profiles.' });
        this.game = new Game(this, players, R.settings);
        this.game.start();
        this.broadcast(); return;
      }
      case 'game.submit': if (this.game && M) { this.game.submit(id, m); this.broadcast(); } return;
      case 'game.prep': if (this.game && M) { this.game.prepSubmit(id, m); this.broadcast(); } return;
      case 'game.peek': if (this.game && M) { this.game.peek(id); this.broadcast(); } return;
      case 'game.warm': if (this.game && M) { this.game.warmSubmit(id, m); this.broadcast(); } return;
      case 'game.skip': if (this.game && isHost && this.game.phase !== 'final') { this.game.hostSkip(); this.broadcast(); } return;
      case 'game.end': if (this.game && isHost && this.game.phase !== 'final') { this.game.finish(); this.broadcast(); } return;
      case 'game.again': if (this.game && isHost && this.game.phase === 'final') { this.game.destroy(); this.game = null; this.broadcast(); } return;
      case 'daily.answer': {
        if (!M || !c.day) return;
        const day = c.day;
        const snap = this.dailyFor(c);
        if (snap.answered) return;
        const q = BY_ID[snap.q.id];
        const v = validAnswer(q, m.v);
        if (v === undefined) return;
        const d = (R.daily = R.daily || {});
        const rec = d[day] || (d[day] = { qid: q.id, answers: {} });
        rec.answers[id] = { v, ts: Date.now() };
        const keys = Object.keys(d).sort();
        while (keys.length > 21) delete d[keys.shift()];
        const S = M.stats || (M.stats = {});
        if (S.dailyLast === day) { /* already counted */ } else {
          S.dailyStreak = S.dailyLast === yesterday(day) ? (S.dailyStreak || 0) + 1 : 1;
          S.bestDaily = Math.max(S.bestDaily || 0, S.dailyStreak);
          S.dailyLast = day;
          S.points = (S.points || 0) + 10;
          S.seasons = S.seasons || {};
          const season = new Date().toISOString().slice(0, 7);
          S.seasons[season] = (S.seasons[season] || 0) + 10;
        }
        this.store.touch(R); this.broadcast(); return;
      }
      default: return;
    }
  }

  mergeSync(M, m) {
    if (m.answers && typeof m.answers === 'object') {
      let n = 0;
      for (const [qid, a] of Object.entries(m.answers)) {
        if (++n > 200) break;
        const q = BY_ID[qid];
        if (!q || M.answers[qid] || !a) continue;
        const v = validAnswer(q, a.v);
        if (v === undefined) continue;
        M.answers[qid] = { v, ts: Number(a.ts) > 0 && Number(a.ts) <= Date.now() ? Number(a.ts) : Date.now(), prev: [] };
      }
    }
    if (m.traits && typeof m.traits === 'object') {
      M.traits = M.traits || {};
      for (const [k, v] of Object.entries(m.traits)) {
        if (TRAIT_BY_KEY[k] && typeof M.traits[k] !== 'number' && Number(v) >= 0 && Number(v) <= 100) M.traits[k] = Math.round(Number(v));
      }
    }
  }
}

class Hub {
  constructor(store) { this.store = store; this.live = new Map(); }

  room(code, create) {
    let room = this.live.get(code);
    if (room) return room;
    let R = this.store.get(code);
    if (!R) {
      if (!create) return null;
      R = { code, created: Date.now(), last: Date.now(), hostId: null, order: [], members: {}, settings: { decks: DEFAULT_DECKS.slice(), rounds: 10, timer: 25, warmup: true, knownDecks: Object.keys(DECKS) }, games: [], daily: {}, matrix: {}, perceived: {}, seen: {} };
      this.store.put(R);
    }
    migrate(R);
    room = new Room(R, this);
    this.live.set(code, room);
    return room;
  }

  async peek(rawCode) {
    const code = normCode(rawCode);
    if (!code) return { ok: false };
    await this.store.ensure(code);
    const live = this.live.get(code);
    const R = live ? live.R : this.store.get(code);
    if (!R) return { ok: true, code, exists: false, members: [] };
    return { ok: true, code, exists: true, phase: live ? live.phase() : 'lobby', members: R.order.map((id) => ({ id, name: R.members[id].name, color: R.members[id].color, connected: live ? live.isConnected(id) : false, answered: Object.keys(R.members[id].answers).length })) };
  }

  async join(c, m) {
    const code = normCode(m.room);
    if (!code) return c.err('bad_room', 'Enter a room name.');
    await this.store.ensure(code);
    if (c.ws.readyState !== 1) return;
    const room = this.room(code, true);
    const R = room.R;
    c.day = dayOk(m.day) ? m.day : null;
    if (m.role === 'tv') {
      c.role = 'tv'; c.id = null; c.room = room; room.attach(c);
      room.send(c, { t: 'welcome', code, role: 'tv' });
      room.broadcast();
      return;
    }
    let M = null;
    const token = String(m.token || '').slice(0, 64);
    if (!token) return c.err('bad_token', 'Missing device token.');
    if (m.memberId && R.members[m.memberId] && R.members[m.memberId].token === token) M = R.members[m.memberId];
    else if (m.claimId && R.members[m.claimId]) {
      const cand = R.members[m.claimId];
      if (cand.token !== token && room.isConnected(cand.id)) return c.err('taken', `${cand.name} is playing right now.`);
      cand.token = token; M = cand;
    } else {
      const name = normName(m.name);
      if (!name) return c.err('bad_name', 'Pick a name.');
      if (R.order.some((x) => R.members[x].name.toLowerCase() === name.toLowerCase())) return c.err('name_taken', 'That name is already used in this room. Pick it from the list or choose another.');
      if (R.order.length >= MAX_MEMBERS) return c.err('full', 'This room is full.');
      const used = new Set(R.order.map((x) => R.members[x].color));
      let color = 0;
      for (let i = 0; i < 12; i++) if (!used.has(i)) { color = i; break; }
      if (used.size >= 12) color = R.order.length % 12;
      M = { id: rid(), name, token, color, created: Date.now(), answers: {}, traits: {}, stats: {} };
      R.members[M.id] = M; R.order.push(M.id);
      if (!R.hostId) R.hostId = M.id;
    }
    // a second tab for the same member replaces the first
    for (const o of [...room.conns]) if (o !== c && o.id === M.id) { try { o.ws.close(4001, 'replaced'); } catch (e) { /* noop */ } room.conns.delete(o); }
    c.id = M.id; c.role = 'player'; c.room = room;
    if (m.sync) room.mergeSync(M, m.sync);
    room.attach(c);
    this.store.touch(R);
    room.send(c, { t: 'welcome', code, role: 'player', memberId: M.id, token: M.token });
    room.broadcast();
  }

  leave(c) { if (c.room) { c.room.detach(c); c.room = null; } }

  onMessage(c, raw) {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'join') { this.join(c, m).catch((e) => { console.error('[join]', e); c.err('join_failed', 'Could not join. Try again.'); }); return; }
    if (m.t === 'ping') return c.ws.send('{"t":"pong"}');
    if (!c.room) return;
    if (m.t === 'day') { c.day = dayOk(m.day) ? m.day : c.day; return; }
    if (c.role === 'tv') { if (m.t === 'crew.watch') { c.wantCrew = !!m.on; c.room.broadcast(); } return; }
    c.room.handle(c, m);
  }
}

module.exports = { Hub, normCode, BADGES };

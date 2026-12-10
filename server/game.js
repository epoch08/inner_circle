'use strict';
const { BY_ID, DECKS, TRAIT_BY_KEY, TRAITS, QUESTIONS, LIKELY, NEVER, validAnswer, setAnswer } = require('./questions');

const INTRO_MS = 3400;
const REVEAL_MS = 17000;
const PREP_TTL_MS = 60000;
const PREP_LIAR_MS = 30000;
const VOTE_MS = 22000;
const GUESS_TYPES = ['mind', 'majority', 'rank', 'trait'];
const WAGER_TYPES = ['mind', 'majority', 'rank', 'trait', 'likely'];
const SPOT_TYPES = ['mind', 'rank', 'trait', 'ttl', 'liar'];
// How often each round type tends to come up. Types are drawn at random each round, so no two games share a rhythm.
const TYPE_WEIGHT = { mind: 3, likely: 2.6, majority: 2, never: 2.2, rank: 1.6, whosaid: 1.6, ttl: 1.6, liar: 1.6, trait: 1.1 };
const WARM_MS_PER_CARD = 12000;

const rnd = (n) => Math.floor(Math.random() * n);
const pickOne = (a) => a[rnd(a.length)];
const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

const TYPE_INFO = {
  mind: { name: 'Mind Reader', emoji: '🔮', how: 'Guess how the spotlight player answered.' },
  majority: { name: 'Majority Report', emoji: '📊', how: 'Guess what most of the crew picked.' },
  whosaid: { name: 'Who Said It', emoji: '🕵️', how: 'An answer appears with no name. Who wrote it?' },
  rank: { name: 'Rank Me', emoji: '🏅', how: 'Put the four things in the spotlight player’s order.' },
  ttl: { name: 'Two Truths, One Lie', emoji: '🤥', how: 'The spotlight player wrote three claims. Find the lie.' },
  liar: { name: 'The Liar', emoji: '🎭', how: 'The spotlight player states an answer. Truth or lie?' },
  trait: { name: 'Trait Check', emoji: '🪞', how: 'Rate the spotlight player. How do you see them?' },
  likely: { name: 'Most Likely To', emoji: '🏆', how: 'Vote for the friend who fits. Match the crowd to score.' },
  never: { name: 'Never Have I Ever', emoji: '🙋', how: 'Own up in secret, then guess how many others have done it too.' },
};

// ---------- banter ----------
const LINES = {
  allright: ['Scary. You people know each other too well.', 'Everyone nailed it. Nobody has secrets here.', 'A perfect round. Suspiciously perfect.', 'Kya baat hai. This crew has no secrets left.'],
  noneright: ['Not a single correct answer. {s} is a mystery wrapped in a riddle.', 'Zero for everyone. {s} has been playing you all.', 'Nobody got it. Friendship is a lie.', 'Sab moh maya hai. Nobody knows {s}.'],
  most: ['Most of you read {s} well.', 'The crew knows {s}. Respect.', '{s} is an open book, apparently.'],
  few: ['Only a few of you really know {s}.', '{s} stays mysterious to most of you.', 'Plenty of you got {s} wrong. Awkward.'],
  mid: ['A mixed bag. Some friends are closer than others.', 'Half of you were right. The other half have homework.'],
  fooled: ['{s} fooled the room.', 'What a poker face on {s}.', 'Nobody saw it coming from {s}.'],
  caught: ['{s} got caught. Everybody saw through it.', 'Terrible liar, {s}. Truly.'],
  split: ['The room was split on {s}.', 'Half believed, half did not. Spicy.'],
  majority: ['That is what the crew thinks. Care to dispute it?', 'The crew has spoken.'],
  whosaid: ['Now we know who wrote that one.', 'The author reveals themself.'],
  skipped: ['{s} froze up, so we move on.', 'Round skipped. {s} was not ready.'],
  likelyTie: ['A tie! The group cannot agree on one culprit.', 'Votes all over the place. Everyone is a suspect.'],
  likelyOne: ['The crowd has spoken. {s} cannot deny it now.', 'Unanimous. {s} did not stand a chance.', 'Arre wah, {s}. Own it.'],
  likelyMany: ['The votes are in. Some people are going to be annoyed.', 'The crowd has spoken. Nobody is surprised.'],
  neverAll: ['Everyone has done it. Nobody gets to judge.', 'Full house. Shared guilt is the best guilt.'],
  neverNone: ['Not a single one of you. Saints, or very good liars.', 'Zero. Either pure souls here or a lot of lying.'],
  neverSome: ['Some hands went up. The rest of you are suspiciously quiet.', 'A few confessions. The room will remember this.', 'Interesting. Very interesting.'],
};
const line = (k, s) => (pickOne(LINES[k]) || '').replace('{s}', s || 'that player');

// ---------- scoring ----------
function sliderBase(guess, truth) { return Math.round(Math.max(0, 100 - 2 * Math.abs(guess - truth))); }
function rankBase(guess, truth) {
  const pos = (arr, i) => arr.indexOf(i);
  let d = 0;
  for (let i = 0; i < truth.length; i++) d += Math.abs(pos(truth, i) - pos(guess, i));
  const max = truth.length === 4 ? 8 : Math.floor((truth.length * truth.length) / 2);
  return Math.round(100 * (1 - d / max));
}
function wagerPoints(base, mult) {
  if (mult <= 1) return base;
  if (base >= 50) return base * mult;
  return -(mult - 1) * 50;
}

class Game {
  constructor(room, players, settings) {
    this.room = room;
    this.R = room.R;
    this.players = players.slice();
    this.settings = { decks: settings.decks.slice(), rounds: settings.rounds, timer: settings.timer, warmup: settings.warmup !== false };
    this.id = Math.random().toString(36).slice(2, 8);
    this.scores = Object.fromEntries(players.map((p) => [p, 0]));
    this.pu = Object.fromEntries(players.map((p) => [p, { double: 1, shield: 1, peek: 1 }]));
    this.streak = Object.fromEntries(players.map((p) => [p, 0]));
    this.tally = Object.fromEntries(players.map((p) => [p, { accSum: 0, accN: 0, bold: 0, allin: 0, fooled: 0, caught: 0, lieTries: 0, readSum: 0, readN: 0, spotN: 0, crowned: 0 }]));
    this.history = []; // per round summaries for the recap
    this.used = new Set();
    this.spotQueue = [];
    this.lastSpot = null;
    this.traitsUsed = {};
    this.idx = -1;
    this.total = settings.rounds;
    this.round = null;
    this.phase = this.settings.warmup ? 'warmup' : 'round'; // warmup | round | final
    this.warm = null;
    this.fresh = new Set(); // question ids answered in this game's warm-up
    this.typeCount = {};
    this.recentTypes = [];
    this.usedPrompts = new Set();
    this.final = null;
    this.timer = null;
    this.startedAt = Date.now();
  }

  // ----- helpers -----
  member(id) { return this.R.members[id]; }
  name(id) { return this.R.members[id] ? this.R.members[id].name : 'Someone'; }
  connected(id) { return this.room.isConnected(id); }
  after(ms, fn) { this.clear(); this.timer = setTimeout(() => { this.timer = null; try { fn(); } catch (e) { console.error('[game timer]', e); } this.room.broadcast(); }, ms); }
  clear() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }
  destroy() { this.clear(); }

  nextSpot() {
    for (let tries = 0; tries < this.players.length + 2; tries++) {
      if (!this.spotQueue.length) {
        this.spotQueue = shuffle(this.players);
        if (this.lastSpot && this.spotQueue.length > 1 && this.spotQueue[0] === this.lastSpot) this.spotQueue.push(this.spotQueue.shift());
      }
      const s = this.spotQueue.shift();
      if (this.connected(s)) { this.lastSpot = s; return s; }
    }
    const alive = this.players.filter((p) => this.connected(p));
    return alive.length ? pickOne(alive) : this.players[0];
  }

  deckOn(q) { return this.settings.decks.includes(q.deck); }
  // Prefer questions this room has seen the least, and ones answered in this game's warm-up.
  pickQ(cands) {
    let best = null, bestScore = Infinity;
    for (const q of cands) {
      const sc = this.seenCount(q.id) * 5 - (this.fresh.has(q.id) ? 8 : 0) + Math.random() * 3;
      if (sc < bestScore) { bestScore = sc; best = q; }
    }
    return best;
  }
  pickPrompt(bank) {
    const spicyOn = this.settings.decks.includes('spicy');
    const ok = bank.filter((x) => !this.usedPrompts.has(x.id) && (x.tag !== 'spicy' || spicyOn));
    let best = null, bestScore = Infinity;
    for (const x of ok) {
      const sc = this.seenCount(x.id) * 5 + Math.random() * 3;
      if (sc < bestScore) { bestScore = sc; best = x; }
    }
    return best;
  }
  answerKeys(id, kinds) {
    const M = this.member(id);
    if (!M) return [];
    return Object.keys(M.answers)
      .map((k) => BY_ID[k])
      .filter((q) => q && kinds.includes(q.kind) && this.deckOn(q) && !this.used.has(q.id));
  }

  // ----- round planning -----
  buildSpec(type, spot) {
    const n = this.players.length;
    if (type === 'likely') { if (n < 3) return null; const prompt = this.pickPrompt(LIKELY); return prompt ? { type, prompt } : null; }
    if (type === 'never') { if (n < 2) return null; const prompt = this.pickPrompt(NEVER); return prompt ? { type, prompt } : null; }
    if (type === 'mind') { const c = this.answerKeys(spot, ['pick', 'slider']); return c.length ? { type, spot, q: this.pickQ(c) } : null; }
    if (type === 'rank') { const c = this.answerKeys(spot, ['rank']); return c.length ? { type, spot, q: this.pickQ(c) } : null; }
    if (type === 'liar') { const c = this.answerKeys(spot, ['pick']); return c.length ? { type, spot, q: this.pickQ(c) } : null; }
    if (type === 'trait') {
      const M = this.member(spot);
      const done = this.traitsUsed[spot] || (this.traitsUsed[spot] = new Set());
      const c = TRAITS.filter((t) => typeof (M.traits || {})[t.k] === 'number' && !done.has(t.k));
      return c.length ? { type, spot, trait: pickOne(c) } : null;
    }
    if (type === 'ttl') return n >= 2 ? { type, spot } : null;
    if (type === 'majority' || type === 'whosaid') {
      if (n < 3) return null;
      const kind = type === 'majority' ? 'pick' : 'free';
      const byQ = {};
      for (const p of this.players) {
        const M = this.member(p);
        for (const k of Object.keys(M.answers || {})) {
          const q = BY_ID[k];
          if (q && q.kind === kind && this.deckOn(q) && !this.used.has(q.id)) (byQ[k] = byQ[k] || []).push(p);
        }
      }
      const opts = Object.keys(byQ).filter((k) => byQ[k].length >= 3);
      if (!opts.length) return null;
      if (type === 'majority') {
        const split = opts.filter((k) => new Set(byQ[k].map((p) => this.member(p).answers[k].v)).size > 1);
        const q = this.pickQ((split.length ? split : opts).map((k) => BY_ID[k]));
        return { type, q };
      }
      const q = this.pickQ(opts.map((k) => BY_ID[k]));
      return { type, q, author: pickOne(byQ[q.id]) };
    }
    return null;
  }

  // Draw the order in which round types are tried: weighted random, with types that just ran or ran a lot pushed down.
  typeOrder() {
    const last = this.recentTypes[this.recentTypes.length - 1];
    const prev = this.recentTypes[this.recentTypes.length - 2];
    const keyed = Object.keys(TYPE_WEIGHT).map((t) => {
      let w = TYPE_WEIGHT[t] / (1 + 1.4 * (this.typeCount[t] || 0));
      if (t === last) w *= 0.04; else if (t === prev) w *= 0.35;
      if (this.idx === 0 && ['ttl', 'liar', 'trait'].includes(t)) w *= 0.1;
      return { t, k: -Math.log(Math.random()) / w };
    });
    const order = keyed.sort((x, y) => x.k - y.k).map((x) => x.t);
    // never the same type twice in a row unless nothing else can be built
    return last ? order.filter((t) => t !== last).concat([last]) : order;
  }

  planNext() {
    for (const t of this.typeOrder()) {
      if (SPOT_TYPES.includes(t)) {
        // try the queue's next spotlight, then everyone else
        const cand = [this.nextSpot(), ...shuffle(this.players)];
        for (const s of cand) {
          if (!this.connected(s) && this.players.some((p) => this.connected(p))) continue;
          const sp = this.buildSpec(t, s);
          if (sp) return sp;
        }
        continue;
      }
      const sp = this.buildSpec(t, null);
      if (sp) return sp;
    }
    return { type: 'ttl', spot: this.nextSpot() };
  }

  // ----- fresh cards: everyone answers the same few brand-new questions before round one -----
  seenCount(id) { return (this.R.seen && this.R.seen[id]) || 0; }
  bumpSeen(id) { const sn = this.R.seen || (this.R.seen = {}); sn[id] = (sn[id] || 0) + 1; }

  chooseWarmDeck() {
    const K = clamp(Math.round(this.total * 0.8), 6, 12);
    const quota = { free: K >= 10 ? 2 : 1, rank: K >= 10 ? 2 : 1, slider: Math.round(K * 0.25) };
    quota.pick = K - quota.free - quota.rank - quota.slider;
    const chosen = [];
    const deckCount = {};
    for (const kind of ['pick', 'slider', 'rank', 'free']) {
      for (let i = 0; i < quota[kind]; i++) {
        let best = null, bestScore = Infinity;
        for (const q of QUESTIONS) {
          if (q.kind !== kind || !this.deckOn(q) || chosen.includes(q.id)) continue;
          const answered = this.players.filter((p) => this.member(p) && this.member(p).answers[q.id]).length;
          let sc = this.seenCount(q.id) * 5 + answered * 3 + (deckCount[q.deck] || 0) * 4 + Math.random() * 4;
          if (answered === this.players.length) sc += 100; // everybody already answered this one
          if (sc < bestScore) { bestScore = sc; best = q; }
        }
        if (best) { chosen.push(best.id); deckCount[best.deck] = (deckCount[best.deck] || 0) + 1; }
      }
    }
    // shuffle, but keep the order of kinds loose so cards feel varied
    return shuffle(chosen);
  }

  beginWarmup() {
    const qids = this.chooseWarmDeck();
    if (!qids.length) { this.phase = 'round'; return this.startRound(); }
    const ms = clamp(qids.length * WARM_MS_PER_CARD, 60000, 130000);
    this.warm = { qids, endsAt: Date.now() + ms, ms, done: Object.fromEntries(this.players.map((p) => [p, []])), closing: false };
    for (const id of qids) this.bumpSeen(id);
    this.room.store.touch(this.R);
    this.after(ms, () => this.endWarmup());
  }

  warmSubmit(pid, msg) {
    const w = this.warm;
    if (this.phase !== 'warmup' || !w || !this.players.includes(pid)) return;
    const qid = String(msg.qid || '');
    if (!w.qids.includes(qid)) return;
    if (!w.done[pid].includes(qid)) w.done[pid].push(qid);
    if (!msg.skip) {
      const q = BY_ID[qid];
      const v = validAnswer(q, msg.v);
      if (v === undefined) { w.done[pid] = w.done[pid].filter((x) => x !== qid); return; }
      setAnswer(this.member(pid), q, v);
      this.fresh.add(qid);
      this.room.store.touch(this.R);
    }
    this.checkWarmDone();
  }

  checkWarmDone() {
    const w = this.warm;
    if (!w || w.closing || this.phase !== 'warmup') return;
    const live = this.players.filter((p) => this.connected(p));
    const allDone = live.length === 0 || live.every((p) => w.done[p].length >= w.qids.length);
    if (allDone) { w.closing = true; this.after(900, () => this.endWarmup()); }
  }

  endWarmup() {
    if (this.phase !== 'warmup') return;
    this.clear();
    this.phase = 'round';
    this.startRound();
  }

  warmView(pid) {
    const w = this.warm;
    if (!w) return null;
    const qs = w.qids.map((id) => {
      const q = BY_ID[id];
      return { id: q.id, kind: q.kind, text: q.you, options: q.options, lo: q.lo, hi: q.hi, pair: !!q.pair, deck: DECKS[q.deck].name, emoji: DECKS[q.deck].emoji };
    });
    return { qs, endsAt: w.endsAt, ms: w.ms, mine: w.done[pid] || [], progress: Object.fromEntries(this.players.map((p) => [p, w.done[p].length])), total: w.qids.length };
  }

  start() { if (this.phase === 'warmup') this.beginWarmup(); else this.startRound(); }

  startRound() {
    this.idx++;
    if (this.idx >= this.total) return this.finish();
    const spec = this.planNext();
    const r = { idx: this.idx, type: spec.type, spot: spec.spot || null, q: spec.q || null, trait: spec.trait || null, author: spec.author || null, prompt: spec.prompt || null, phase: 'intro', endsAt: Date.now() + INTRO_MS, subs: {}, hints: {}, data: {}, reveal: null };
    this.typeCount[spec.type] = (this.typeCount[spec.type] || 0) + 1;
    this.recentTypes.push(spec.type);
    if (spec.q) { this.used.add(spec.q.id); this.bumpSeen(spec.q.id); }
    if (spec.prompt) { this.usedPrompts.add(spec.prompt.id); this.bumpSeen(spec.prompt.id); }
    if (spec.trait) (this.traitsUsed[spec.spot] = this.traitsUsed[spec.spot] || new Set()).add(spec.trait.k);
    this.round = r;
    if (r.spot) this.tally[r.spot].spotN++;
    this.after(INTRO_MS, () => this.afterIntro());
  }

  afterIntro() {
    const r = this.round;
    if (r.type === 'ttl') return this.enterPrep(PREP_TTL_MS);
    if (r.type === 'liar') {
      const M = this.member(r.spot);
      r.data.truth = M.answers[r.q.id].v;
      return this.enterPrep(PREP_LIAR_MS);
    }
    this.enterAnswer();
  }

  enterPrep(ms) {
    const r = this.round;
    r.phase = 'prep';
    r.endsAt = Date.now() + ms;
    this.after(ms, () => this.endPrep());
  }

  endPrep() {
    const r = this.round;
    if (r.type === 'ttl') {
      if (!r.data.statements) return this.resolveSkipped();
    } else if (r.type === 'liar') {
      if (r.data.claim === undefined) { r.data.claim = r.data.truth; }
    }
    this.enterAnswer();
  }

  enterAnswer() {
    const r = this.round;
    r.phase = 'answer';
    const ms = (r.type === 'ttl' || r.type === 'liar') ? VOTE_MS : this.settings.timer * 1000;
    r.endsAt = Date.now() + ms;
    // spotlight data that must exist for guess rounds
    if (r.type === 'mind') r.data.truth = this.member(r.spot).answers[r.q.id].v;
    if (r.type === 'rank') r.data.truth = this.member(r.spot).answers[r.q.id].v;
    if (r.type === 'trait') r.data.truth = this.member(r.spot).traits[r.trait.k];
    if (r.type === 'whosaid') r.data.text = this.member(r.author).answers[r.q.id].v;
    if (r.type === 'majority') {
      const counts = r.q.options.map(() => []);
      for (const p of this.players) {
        const a = this.member(p).answers[r.q.id];
        if (a && typeof a.v === 'number' && counts[a.v]) counts[a.v].push(p);
      }
      r.data.dist = counts;
      const max = Math.max(...counts.map((c) => c.length));
      r.data.top = counts.map((c, i) => (c.length === max ? i : -1)).filter((i) => i >= 0);
    }
    this.after(ms, () => this.resolve());
    this.checkAllIn();
  }

  eligible() {
    const r = this.round;
    return this.players.filter((p) => p !== r.spot && p !== r.author);
  }

  checkAllIn() {
    const r = this.round;
    if (!r || r.phase !== 'answer') return;
    if (r.closing) return; // early finish already scheduled; late edits still count until it fires
    const live = this.eligible().filter((p) => this.connected(p) || r.subs[p]);
    if (live.length && live.every((p) => r.subs[p])) {
      r.closing = true;
      this.after(1400, () => this.resolve());
    } else if (!live.length) {
      r.closing = true;
      this.after(800, () => this.resolve());
    }
  }

  // ----- inputs -----
  prepSubmit(pid, msg) {
    const r = this.round;
    if (!r || r.phase !== 'prep' || pid !== r.spot) return;
    if (r.type === 'ttl') {
      const st = Array.isArray(msg.statements) ? msg.statements.slice(0, 3).map((s) => String(s || '').trim().slice(0, 90)) : [];
      const lie = Number(msg.lie);
      if (st.length !== 3 || st.some((s) => !s) || !(lie >= 0 && lie <= 2)) return;
      r.data.statements = st;
      r.data.lie = lie;
      this.enterAnswer();
    } else if (r.type === 'liar') {
      const q = r.q;
      if (msg.mode === 'lie') {
        const claim = Number(msg.claim);
        if (!Number.isInteger(claim) || claim < 0 || claim >= q.options.length || claim === r.data.truth) return;
        r.data.claim = claim;
        this.tally[pid].lieTries++;
      } else {
        r.data.claim = r.data.truth;
      }
      this.enterAnswer();
    }
  }

  submit(pid, msg) {
    const r = this.round;
    if (!r || r.phase !== 'answer' || !this.eligible().includes(pid)) return;
    const q = r.q;
    let v = msg.value;
    switch (r.type) {
      case 'mind':
        if (q.kind === 'slider') { v = Number(v); if (!(v >= 0 && v <= 100)) return; v = Math.round(v); }
        else { v = Number(v); if (!Number.isInteger(v) || v < 0 || v >= q.options.length) return; }
        break;
      case 'trait': v = Number(v); if (!(v >= 0 && v <= 100)) return; v = Math.round(v); break;
      case 'majority': v = Number(v); if (!Number.isInteger(v) || v < 0 || v >= q.options.length) return; break;
      case 'rank': {
        if (!Array.isArray(v) || v.length !== q.options.length) return;
        const set = new Set(v.map(Number));
        if (set.size !== q.options.length || [...set].some((x) => !Number.isInteger(x) || x < 0 || x >= q.options.length)) return;
        v = v.map(Number);
        break;
      }
      case 'whosaid': if (!this.players.includes(v) || v === r.author || v === pid) return; break;
      case 'ttl': v = Number(v); if (!Number.isInteger(v) || v < 0 || v > 2) return; break;
      case 'likely': if (!this.players.includes(v) || v === pid) return; break;
      case 'never': {
        const g = Number(v && v.guess);
        if (!v || typeof v.have !== 'boolean' || !Number.isInteger(g) || g < 0 || g > this.players.length - 1) return;
        v = { have: v.have, guess: g };
        break;
      }
      case 'liar': if (v !== 'truth' && v !== 'lie') return; break;
      default: return;
    }
    const sub = { v, wager: 1, pw: [], ts: Date.now() };
    if (WAGER_TYPES.includes(r.type)) {
      sub.wager = clamp(Number(msg.wager) || 1, 1, 3);
      const pw = Array.isArray(msg.pw) ? msg.pw : [];
      for (const k of ['double', 'shield']) if (pw.includes(k) && this.pu[pid][k] > 0) sub.pw.push(k);
    }
    r.subs[pid] = sub;
    this.checkAllIn();
  }

  peek(pid) {
    const r = this.round;
    if (!r || r.phase !== 'answer' || !GUESS_TYPES.includes(r.type) || !this.eligible().includes(pid)) return;
    if (this.pu[pid].peek < 1 || r.hints[pid]) return;
    if (r.q && r.q.pair) return;
    let h = null;
    if (r.type === 'mind' && r.q.kind === 'pick') {
      const wrong = r.q.options.map((_, i) => i).filter((i) => i !== r.data.truth);
      h = { kind: 'elim', idx: pickOne(wrong) };
    } else if (r.type === 'majority') {
      const wrong = r.q.options.map((_, i) => i).filter((i) => !r.data.top.includes(i));
      if (!wrong.length) return;
      h = { kind: 'elim', idx: pickOne(wrong) };
    } else if (r.type === 'rank') {
      h = { kind: 'first', idx: r.data.truth[0] };
    } else if ((r.type === 'mind' && r.q.kind === 'slider') || r.type === 'trait') {
      const t = r.data.truth;
      const lo = clamp(t - 10 - rnd(31), 0, 50);
      h = { kind: 'range', lo, hi: lo + 50 };
    } else return;
    this.pu[pid].peek--;
    r.hints[pid] = h;
  }

  // ----- resolve -----
  label(q, v) {
    if (q.kind === 'pick') return q.options[v];
    if (q.kind === 'rank') return v.map((i) => q.options[i]).join(' › ');
    return String(v);
  }

  applyGuess(r, pid, base, row) {
    const sub = r.subs[pid];
    const T = this.tally[pid];
    row.id = pid;
    if (!sub) { row.missed = true; row.base = 0; row.points = 0; row.mult = 1; row.pw = []; return 0; }
    row.base = base;
    row.mult = sub.wager;
    let p = wagerPoints(base, sub.wager);
    const used = [];
    if (sub.pw.includes('double') && p > 0 && this.pu[pid].double > 0) { p *= 2; this.pu[pid].double--; used.push('double'); }
    if (sub.pw.includes('shield') && p < 0 && this.pu[pid].shield > 0) { p = 0; this.pu[pid].shield--; used.push('shield'); }
    row.pw = used;
    row.points = p;
    T.accSum += base; T.accN++;
    if (sub.wager === 2) T.bold++;
    if (sub.wager === 3) T.allin++;
    if (base >= 70) this.streak[pid]++; else this.streak[pid] = 0;
    if (this.streak[pid] >= 3) {
      const k = pickOne(['double', 'shield', 'peek']);
      this.pu[pid][k]++;
      this.streak[pid] = 0;
      row.earned = k;
    }
    this.scores[pid] += p;
    return p;
  }

  bumpMatrix(g, s, base) {
    const m = this.R.matrix || (this.R.matrix = {});
    const row = m[g] || (m[g] = {});
    const c = row[s] || (row[s] = { s: 0, n: 0 });
    c.s += base; c.n++;
  }

  resolveSkipped() {
    const r = this.round;
    this.clear();
    r.phase = 'reveal';
    r.endsAt = Date.now() + 6000;
    r.reveal = { skipped: true, line: line('skipped', this.name(r.spot)), rows: [] };
    this.history.push({ type: r.type, spot: r.spot, skipped: true });
    this.after(6000, () => this.next());
  }

  resolve() {
    const r = this.round;
    if (!r || r.phase !== 'answer') return;
    this.clear();
    r.phase = 'reveal';
    const q = r.q;
    const rows = [];
    let reveal = { rows };
    const spotName = r.spot ? this.name(r.spot) : '';
    const els = this.eligible();

    if (r.type === 'mind' || r.type === 'trait' || r.type === 'rank' || r.type === 'majority') {
      const truth = r.data.truth;
      let avg = 0, right = 0;
      for (const pid of els) {
        const sub = r.subs[pid];
        let base = 0;
        const row = {};
        if (sub) {
          if (r.type === 'mind') base = q.kind === 'slider' ? sliderBase(sub.v, truth) : (sub.v === truth ? 100 : 0);
          else if (r.type === 'trait') base = sliderBase(sub.v, truth);
          else if (r.type === 'rank') base = rankBase(sub.v, truth);
          else base = r.data.top.includes(sub.v) ? 100 : 0;
          row.v = sub.v;
          row.label = r.type === 'trait' ? String(sub.v) : this.label(q, sub.v);
        }
        this.applyGuess(r, pid, base, row);
        rows.push(row);
        avg += base;
        if (base >= 70) right++;
        if (sub && r.spot) this.bumpMatrix(pid, r.spot, base);
        if (sub && r.type === 'trait') {
          const per = (this.R.perceived || (this.R.perceived = {}));
          const pp = per[r.spot] || (per[r.spot] = {});
          const c = pp[r.trait.k] || (pp[r.trait.k] = { s: 0, n: 0 });
          c.s += sub.v; c.n++;
        }
      }
      const n = els.length || 1;
      avg = Math.round(avg / n);
      reveal.truth = { v: truth, label: r.type === 'trait' ? String(truth) : r.type === 'majority' ? r.data.top.map((i) => q.options[i]).join(' / ') : this.label(q, truth) };
      if (r.type === 'majority') { reveal.dist = r.data.dist.map((ids) => ids.map((id) => this.name(id))); reveal.top = r.data.top; }
      if (r.spot) {
        const bonus = Math.min(100, right * 25);
        if (bonus) this.scores[r.spot] += bonus;
        reveal.spotBonus = { id: r.spot, points: bonus };
        this.tally[r.spot].readSum += avg; this.tally[r.spot].readN++;
      }
      reveal.avg = avg;
      if (r.type === 'majority') reveal.line = line('majority');
      else if (right === n) reveal.line = line('allright');
      else if (right === 0) reveal.line = line('noneright', spotName);
      else reveal.line = right / n >= 0.6 ? line('most', spotName) : right / n >= 0.3 ? line('mid', spotName) : line('few', spotName);
    } else if (r.type === 'likely') {
      const votes = Object.fromEntries(this.players.map((p) => [p, []]));
      for (const pid of els) { const sub = r.subs[pid]; if (sub) votes[sub.v].push(pid); }
      const max = Math.max(0, ...Object.values(votes).map((a) => a.length));
      const winners = max > 0 ? this.players.filter((p) => votes[p].length === max) : [];
      for (const pid of els) {
        const sub = r.subs[pid];
        const row = {};
        let base = 0;
        if (sub) { base = winners.includes(sub.v) ? 100 : 0; row.v = sub.v; row.label = this.name(sub.v); }
        this.applyGuess(r, pid, base, row);
        rows.push(row);
      }
      const bonuses = winners.map((id) => { this.scores[id] += 50; this.tally[id].crowned++; return { id, points: 50 }; });
      reveal.votes = this.players.map((p) => ({ id: p, voters: votes[p] })).sort((a, b) => b.voters.length - a.voters.length);
      reveal.winners = winners;
      reveal.bonuses = bonuses;
      const first = winners.length === 1 ? this.name(winners[0]) : '';
      reveal.line = !winners.length ? line('likelyMany') : winners.length > 1 ? line('likelyTie') : (votes[winners[0]].length >= Math.max(2, els.length - 1) ? line('likelyOne', first) : line('likelyMany'));
    } else if (r.type === 'never') {
      const answered = this.players.filter((p) => r.subs[p]);
      const have = answered.filter((p) => r.subs[p].v.have);
      const never = answered.filter((p) => !r.subs[p].v.have);
      for (const pid of els) {
        const sub = r.subs[pid];
        const row = {};
        let base = 0;
        if (sub) {
          const others = have.filter((p) => p !== pid).length;
          base = Math.max(0, 100 - 40 * Math.abs(sub.v.guess - others));
          row.v = sub.v;
          row.actual = others;
          row.label = `${sub.v.have ? 'Have' : 'Never'}. Guessed ${sub.v.guess}, actual ${others}`;
        }
        this.applyGuess(r, pid, base, row);
        rows.push(row);
      }
      reveal.have = have;
      reveal.never = never;
      reveal.line = !answered.length ? line('neverSome') : have.length === answered.length ? line('neverAll') : !have.length ? line('neverNone') : line('neverSome');
    } else if (r.type === 'whosaid') {
      let wrong = 0;
      for (const pid of els) {
        const sub = r.subs[pid];
        const row = { id: pid, pw: [], mult: 1 };
        if (!sub) { row.missed = true; row.base = 0; row.points = 0; } else {
          row.v = sub.v; row.label = this.name(sub.v);
          row.base = sub.v === r.author ? 100 : 0;
          row.points = row.base;
          this.scores[pid] += row.points;
          this.tally[pid].accSum += row.base; this.tally[pid].accN++;
          if (!row.base) wrong++;
        }
        rows.push(row);
      }
      const bonus = wrong * 50;
      this.scores[r.author] += bonus;
      this.tally[r.author].fooled += wrong;
      reveal.truth = { v: r.author, label: this.name(r.author), text: r.data.text };
      reveal.spotBonus = { id: r.author, points: bonus };
      reveal.line = line('whosaid');
    } else if (r.type === 'ttl' || r.type === 'liar') {
      const isLie = r.type === 'ttl' ? null : r.data.claim !== r.data.truth;
      let fooled = 0, believers = 0;
      for (const pid of els) {
        const sub = r.subs[pid];
        const row = { id: pid, pw: [], mult: 1 };
        if (!sub) { row.missed = true; row.base = 0; row.points = 0; } else {
          let ok;
          if (r.type === 'ttl') { ok = sub.v === r.data.lie; row.label = `Claim ${sub.v + 1}`; }
          else { ok = (sub.v === 'lie') === isLie; row.label = sub.v === 'lie' ? 'Lie' : 'Truth'; if (sub.v === 'truth') believers++; }
          row.v = sub.v;
          row.base = ok ? 100 : 0; row.points = row.base;
          this.scores[pid] += row.points;
          this.tally[pid].accSum += row.base; this.tally[pid].accN++;
          if (ok) this.tally[pid].caught++; else fooled++;
          if (r.type === 'ttl' || isLie) { /* caught counts only meaningful on lies */ }
          if (!ok && !(r.type === 'liar' && !isLie)) {/* fooled */}
          if (r.spot) this.bumpMatrix(pid, r.spot, row.base);
        }
        rows.push(row);
      }
      let bonus = 0;
      if (r.type === 'ttl') bonus = fooled * 75;
      else bonus = isLie ? fooled * 75 : believers * 40;
      this.scores[r.spot] += bonus;
      if (r.type === 'ttl' || isLie) this.tally[r.spot].fooled += fooled;
      reveal.spotBonus = { id: r.spot, points: bonus };
      if (r.type === 'ttl') { reveal.truth = { v: r.data.lie, label: r.data.statements[r.data.lie] }; reveal.statements = r.data.statements; }
      else { reveal.truth = { v: r.data.truth, label: q.options[r.data.truth] }; reveal.claim = { v: r.data.claim, label: q.options[r.data.claim] }; reveal.isLie = isLie; }
      const nGuess = els.length || 1;
      const lieCaught = r.type === 'ttl' ? fooled === 0 : isLie && fooled === 0;
      reveal.line = (r.type === 'liar' && !isLie) ? line('split', spotName) : lieCaught ? line('caught', spotName) : (fooled >= nGuess ? line('fooled', spotName) : line('split', spotName));
    }

    rows.sort((a, b) => (b.points || 0) - (a.points || 0));
    reveal.scores = { ...this.scores };
    r.reveal = reveal;
    r.endsAt = Date.now() + REVEAL_MS;
    this.history.push({ type: r.type, spot: r.spot, avg: reveal.avg });
    this.after(REVEAL_MS, () => this.next());
  }

  next() {
    if (!this.round) return;
    if (this.round.phase === 'intro' || this.round.phase === 'prep' || this.round.phase === 'answer') return;
    this.startRound();
  }

  hostSkip() {
    const r = this.round;
    if (this.phase === 'warmup') return this.endWarmup();
    if (!r || this.phase !== 'round') return;
    if (r.phase === 'reveal') return this.startRound();
    if (r.phase === 'answer') return this.resolve();
    if (r.phase === 'prep') return this.endPrep();
    if (r.phase === 'intro') { this.clear(); return this.afterIntro(); }
  }

  // ----- finish -----
  finish() {
    this.clear();
    this.phase = 'final';
    const ranked = this.players.slice().sort((a, b) => this.scores[b] - this.scores[a]);
    const top = this.scores[ranked[0]];
    const season = new Date().toISOString().slice(0, 7);
    for (const pid of this.players) {
      const M = this.member(pid);
      if (!M) continue;
      const S = M.stats || (M.stats = {});
      const T = this.tally[pid];
      S.games = (S.games || 0) + 1;
      if (top > 0 && this.scores[pid] === top) S.wins = (S.wins || 0) + 1;
      S.points = (S.points || 0) + this.scores[pid];
      S.seasons = S.seasons || {};
      S.seasons[season] = (S.seasons[season] || 0) + this.scores[pid];
      for (const k of ['accSum', 'accN', 'bold', 'allin', 'fooled', 'caught', 'lieTries', 'readSum', 'readN', 'spotN', 'crowned']) S[k] = (S[k] || 0) + (T[k] || 0);
    }
    const games = this.R.games || (this.R.games = []);
    games.push({ ts: Date.now(), scores: { ...this.scores }, rounds: this.total, names: Object.fromEntries(this.players.map((p) => [p, this.name(p)])) });
    if (games.length > 40) games.splice(0, games.length - 40);
    this.final = { ranked: ranked.map((id) => ({ id, score: this.scores[id] })), awards: this.awards(ranked), roundsPlayed: this.history.length };
    this.room.store.touch(this.R);
    this.room.afterGame();
  }

  awards(ranked) {
    const out = [];
    const P = this.players;
    const best = (fn, min) => {
      let id = null, v = -Infinity;
      for (const p of P) { const x = fn(p); if (x !== null && x > v) { v = x; id = p; } }
      return id !== null && v >= min ? { id, v } : null;
    };
    const avg = (p) => { const t = this.tally[p]; return t.accN >= 3 ? t.accSum / t.accN : null; };
    const read = (p) => { const t = this.tally[p]; return t.readN >= 1 ? t.readSum / t.readN : null; };
    const add = (key, title, emoji, res, desc) => { if (res) out.push({ key, title, emoji, id: res.id, desc }); };
    if (ranked.length) out.push({ key: 'mvp', title: 'Champion', emoji: '👑', id: ranked[0], desc: 'Highest score of the night.' });
    add('mind', 'Mind Reader', '🔮', best(avg, 1), 'Most accurate guesser.');
    add('open', 'Open Book', '📖', best(read, 1), 'The easiest to read. Everyone knows them.');
    const enigma = (() => { let id = null, v = Infinity; for (const p of P) { const x = read(p); if (x !== null && x < v) { v = x; id = p; } } return id !== null ? { id } : null; })();
    if (enigma && !out.some((o) => o.key === 'open' && o.id === enigma.id)) add('enigma', 'The Enigma', '🌫️', enigma, 'Nobody could read them.');
    add('gambler', 'High Roller', '🎰', best((p) => this.tally[p].bold + this.tally[p].allin * 2, 2), 'Bet big, often.');
    add('silver', 'Silver Tongue', '🐍', best((p) => this.tally[p].fooled, 2), 'Fooled the most people.');
    add('detect', 'Lie Detector', '🔍', best((p) => this.tally[p].caught, 2), 'Caught the most lies.');
    add('usual', 'Usual Suspect', '🦹', best((p) => this.tally[p].crowned, 2), 'Crowned by the crowd the most.');
    return out;
  }

  // ----- views -----
  pubQ(r) {
    const spotName = r.spot ? this.name(r.spot) : '';
    const info = TYPE_INFO[r.type];
    if (r.type === 'trait') {
      const t = r.trait;
      return { kind: 'slider', text: `How ${t.name.toLowerCase()} is ${spotName}?`, lo: t.lo, hi: t.hi, emoji: t.emoji, deck: 'Trait Check' };
    }
    if (r.type === 'ttl') return { kind: 'ttl', text: `Two truths and a lie from ${spotName}` };
    if (r.type === 'likely') return { kind: 'likely', id: r.prompt.id, text: `Who is most likely to ${r.prompt.text}?`, emoji: '🏆', deck: r.prompt.tag === 'desi' ? 'Desi' : r.prompt.tag === 'spicy' ? 'Spicy' : 'Classic' };
    if (r.type === 'never') return { kind: 'never', id: r.prompt.id, text: `Never have I ever ${r.prompt.text}`, emoji: '🙋', deck: r.prompt.tag === 'desi' ? 'Desi' : r.prompt.tag === 'spicy' ? 'Spicy' : 'Classic', max: this.players.length - 1 };
    const q = r.q;
    const base = { id: q.id, kind: q.kind, deck: DECKS[q.deck].name, emoji: DECKS[q.deck].emoji, options: q.options, lo: q.lo, hi: q.hi, pair: !!q.pair };
    if (r.type === 'majority') base.text = q.you + '?';
    else if (r.type === 'whosaid') base.text = q.you;
    else if (r.type === 'liar') base.text = q.them.replace('{n}', spotName) + '?';
    else base.text = q.them.replace('{n}', spotName) + '?';
    return base;
  }

  viewFor(pid) {
    const out = { id: this.id, idx: this.idx, total: this.total, players: this.players, scores: this.scores, phase: this.phase, pu: this.pu[pid] || null, streak: this.streak[pid] || 0, settings: this.settings, final: this.final };
    const r = this.round;
    if (this.phase === 'warmup') out.warm = this.warmView(pid);
    if (!r || this.phase !== 'round') { out.round = null; return out; }
    const rr = {
      idx: r.idx, type: r.type, info: TYPE_INFO[r.type], spot: r.spot, author: r.author, phase: r.phase, endsAt: r.endsAt,
      q: this.pubQ(r),
      submitted: Object.keys(r.subs),
      mine: r.subs[pid] ? { v: r.subs[pid].v, wager: r.subs[pid].wager, pw: r.subs[pid].pw } : null,
      hint: r.hints[pid] || null,
      reveal: r.phase === 'reveal' ? r.reveal : null,
    };
    if (r.type === 'whosaid' && (r.phase === 'answer' || r.phase === 'reveal')) rr.text = r.data.text;
    if (r.type === 'ttl' && r.data.statements && (r.phase === 'answer' || r.phase === 'reveal')) rr.statements = r.data.statements;
    if (r.type === 'liar') {
      if (r.phase === 'prep' && pid === r.spot) rr.truth = r.data.truth;
      if ((r.phase === 'answer' || r.phase === 'reveal') && r.data.claim !== undefined) rr.claim = r.data.claim;
    }
    if (r.type === 'majority' || r.type === 'mind') rr.eligible = this.eligible();
    out.round = rr;
    return out;
  }
}

module.exports = { Game, TYPE_INFO };

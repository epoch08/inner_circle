// Shared app state, storage and the websocket connection.
import { toast, h, avatar, sfx } from './ui.js';

export const A = {
  bank: null, code: null, role: null, st: null, offset: 0, tab: 'play',
  status: 'idle', joined: false, joinMsg: null, onJoinError: null, onChange: null, onReact: null,
};

// ----- storage (never throws) -----
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } },
};
export const storage = {
  device() {
    let d = ls.get('ic.dev');
    if (!d) { d = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); ls.set('ic.dev', d); }
    return d;
  },
  rooms() { return ls.get('ic.rooms', {}); },
  room(code) { return this.rooms()[code] || null; },
  saveRoom(code, data) { const r = this.rooms(); r[code] = { ...(r[code] || {}), ...data, ts: Date.now() }; ls.set('ic.rooms', r); },
  forget(code) { const r = this.rooms(); delete r[code]; ls.set('ic.rooms', r); },
  backup(code) { return ls.get('ic.bak.' + code); },
  saveBackup(code, data) { ls.set('ic.bak.' + code, data); },
};

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const now = () => Date.now() + A.offset;
export const members = () => (A.st ? A.st.room.members : []);
export const member = (id) => members().find((m) => m.id === id) || null;
export const meId = () => (A.st && A.st.me ? A.st.me.id : null);
export const isHost = () => !!(A.st && A.st.me && A.st.room.hostId === A.st.me.id);
export const Q = (id) => A.bank.questions.find((q) => q.id === id);

// Order in which profile cards are offered: kinds are mixed and decks rotate, so everyone answers the
// same early questions and every round type becomes available quickly.
export function profileOrder(decks) {
  const ds = Object.keys(A.bank.decks).filter((d) => decks.includes(d));
  const queues = {};
  let total = 0;
  for (const d of ds) {
    queues[d] = { pick: [], slider: [], rank: [], free: [] };
    for (const q of A.bank.questions) if (q.deck === d) { queues[d][q.kind].push(q.id); total++; }
  }
  const pattern = ['pick', 'pick', 'slider', 'rank', 'pick', 'free', 'slider', 'pick', 'rank', 'slider'];
  const out = [];
  let di = 0;
  for (let step = 0; out.length < total && step < 5000; step++) {
    const kind = pattern[step % pattern.length];
    for (let t = 0; t < ds.length; t++) {
      const d = ds[(di + t) % ds.length];
      if (queues[d][kind].length) { out.push(queues[d][kind].shift()); di = (di + t + 1) % ds.length; break; }
    }
  }
  return out;
}

// ----- network -----
let ws = null, retry = 0, retryTimer = null, pingTimer = null, closedByUs = false;

export const net = {
  send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); },
  connect(joinMsg) {
    A.joinMsg = joinMsg;
    closedByUs = false;
    open();
  },
  close() {
    closedByUs = true;
    clearTimeout(retryTimer); clearInterval(pingTimer);
    if (ws) { try { ws.close(); } catch (e) { /* noop */ } }
    ws = null; A.status = 'idle'; A.joined = false; A.st = null;
  },
};
export const send = (o) => net.send(o);

function open() {
  clearTimeout(retryTimer);
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  A.status = 'connecting';
  ws.onopen = () => {
    A.status = 'open'; retry = 0;
    const m = { ...A.joinMsg, day: today() };
    net.send(m);
    clearInterval(pingTimer);
    pingTimer = setInterval(() => net.send({ t: 'ping' }), 20000);
    A.onChange && A.onChange();
  };
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.t === 'welcome') {
      A.joined = true; A.code = m.code; A.role = m.role;
      if (m.role === 'player') {
        // from now on resume by identity
        A.joinMsg = { t: 'join', room: m.code, memberId: m.memberId, token: m.token, name: A.joinMsg.name, role: 'player' };
        storage.saveRoom(m.code, { memberId: m.memberId, token: m.token, name: A.joinMsg.name });
      } else {
        A.joinMsg = { t: 'join', room: m.code, role: 'tv' };
      }
      return;
    }
    if (m.t === 'state') {
      A.offset = m.now - Date.now();
      A.st = m;
      if (m.me) {
        A.joinMsg.name = m.me.name;
        storage.saveRoom(A.code, { name: m.me.name });
        storage.saveBackup(A.code, { memberId: m.me.id, answers: m.me.answers, traits: m.me.traits });
      }
      A.onChange && A.onChange();
      return;
    }
    if (m.t === 'react') { A.onReact && A.onReact(m); return; }
    if (m.t === 'error') {
      if (!A.joined && A.onJoinError) { A.onJoinError(m); return; }
      toast(m.msg || 'Something went wrong.', 'bad');
      return;
    }
  };
  ws.onclose = (ev) => {
    clearInterval(pingTimer);
    if (closedByUs) return;
    if (ev.code === 4001) { A.status = 'replaced'; A.onChange && A.onChange(); return; }
    A.status = 'reconnecting';
    A.onChange && A.onChange();
    const wait = Math.min(8000, 500 * Math.pow(1.7, retry++));
    retryTimer = setTimeout(open, wait);
  };
  ws.onerror = () => { /* onclose handles it */ };
}

// Build the join message, restoring this device's own saved profile if the server lost it.
export function joinRoom(code, { claimId, name, role } = {}) {
  const saved = storage.room(code);
  const msg = { t: 'join', room: code, token: storage.device(), name: name || (saved && saved.name) || '', role: role || 'player' };
  if (msg.role === 'player') {
    if (saved && saved.memberId && !claimId) msg.memberId = saved.memberId;
    if (claimId) msg.claimId = claimId;
    const bak = storage.backup(code);
    if (bak && (!claimId || claimId === bak.memberId)) msg.sync = { answers: bak.answers, traits: bak.traits };
  }
  A.code = code;
  net.connect(msg);
}

export function leaveRoom() {
  const code = A.code;
  net.close();
  if (code) storage.forget(code);
  A.code = null; A.role = null;
}

// ----- floating reactions -----
export function showReaction(m) {
  const mem = member(m.from);
  const left = 8 + Math.random() * 78;
  const el = h('div', { class: 'floater', style: { left: left + '%' } }, h('span', { class: 'e' }, m.e), mem ? avatar(mem, 28) : null);
  document.body.append(el);
  setTimeout(() => el.remove(), 2700);
  sfx.tap();
}
export function reactionBar() {
  const bar = h('div', { class: 'reacts', 'aria-label': 'Send a reaction' });
  for (const e of ['😂', '😱', '🔥', '👏', '💀', '❤️']) bar.append(h('button', { type: 'button', 'aria-label': 'React ' + e, onclick: () => send({ t: 'react', e }) }, e));
  return bar;
}

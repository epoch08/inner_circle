import { h, toast } from './ui.js';
import { A, joinRoom, storage, meId, showReaction } from './core.js';
import { landing } from './views/landing.js';
import { hubScreen } from './views/hub.js';
import { gameScreen } from './views/game.js';
import { finalScreen } from './views/final.js';
import { tvScreen } from './views/tv.js';

const root = document.getElementById('app');
let cur = null, curKey = null;
const banner = h('div', { class: 'conn hidden', role: 'status' });
document.body.append(banner);

function loading() {
  return { el: h('div', { class: 'screen' }, h('div', { class: 'wrap' }, h('div', { class: 'card waitbox' }, h('div', { class: 'dots' }, h('span'), h('span'), h('span')), h('p', { style: { fontWeight: 800 } }, 'Connecting…')))), update() {}, destroy() {} };
}

function choose() {
  if (!A.joined) return { key: 'landing', make: () => landing(A.prefill) };
  const st = A.st;
  if (!st) return { key: 'loading', make: loading };
  if (A.role === 'tv') return { key: 'tv', make: tvScreen };
  const g = st.game, phase = st.room.phase;
  if (phase === 'game' && g) return { key: 'game', make: () => gameScreen({ watch: !g.players.includes(meId()) }) };
  if (phase === 'final' && g) return { key: 'final:' + g.id, make: () => finalScreen() };
  return { key: 'hub', make: () => { const s = hubScreen(); A.hub = s; return s; } };
}

function render() {
  // connection banner
  const bad = A.joined && (A.status === 'reconnecting' || A.status === 'connecting');
  banner.classList.toggle('hidden', !(bad || A.status === 'replaced'));
  banner.textContent = A.status === 'replaced' ? 'This room was opened in another tab. Close this one or reload.' : 'Reconnecting…';

  const { key, make } = choose();
  if (key !== curKey) {
    curKey = key;
    if (cur && cur.destroy) cur.destroy();
    if (key !== 'hub') A.hub = null;
    cur = make();
    root.replaceChildren(cur.el);
    window.scrollTo(0, 0);
  }
  if (A.st) cur.update(A.st);
}

A.onChange = () => { try { render(); } catch (e) { console.error(e); } };
A.onReact = showReaction;

async function boot() {
  try { A.bank = await (await fetch('/api/bank')).json(); } catch (e) {
    root.replaceChildren(h('div', { class: 'wrap' }, h('div', { class: 'card' }, 'Could not load the game. Check your connection and reload.')));
    return;
  }
  const path = decodeURIComponent(location.pathname);
  const tvm = path.match(/^\/tv\/(.+)$/);
  const rm = path.match(/^\/r\/(.+)$/);
  if (tvm) { joinRoom(tvm[1].toUpperCase(), { role: 'tv' }); render(); return; }
  if (rm) {
    const code = rm[1].normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24);
    A.prefill = code;
    const saved = storage.room(code);
    if (saved && saved.memberId) joinRoom(code); // already known on this device: go straight in
  }
  render();
}
boot();

// keep the URL shareable once inside a room
setInterval(() => {
  if (A.joined && A.code && A.role === 'player' && !location.pathname.startsWith('/r/')) history.replaceState(null, '', '/r/' + encodeURIComponent(A.code));
}, 1500);

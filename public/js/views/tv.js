// TV mode: a big, read-only screen for the room. Open it on a laptop connected to a TV.
import { h, avatar, fmtPts } from '../ui.js';
import { A, member, send } from '../core.js';
import { gameScreen } from './game.js';
import { finalScreen } from './final.js';

export function tvScreen() {
  const el = h('div', { class: 'tv', style: { flex: 1, display: 'flex', flexDirection: 'column' } });
  let cur = null, curKey = null;
  send({ t: 'crew.watch', on: true });

  function lobby(st) {
    const room = st.room;
    const box = h('div', { class: 'screen' }, h('div', { class: 'wrap' },
      h('div', { class: 'card sun stack center' }, h('p', { class: 'eyebrow' }, `Go to ${location.host} and join room`), h('div', { class: 'code' }, room.code), h('p', { style: { fontWeight: 700 } }, 'Or open the invite link on your phone. No sign-up needed.')),
      h('div', { class: 'players' }, ...room.members.map((m) => h('div', { class: 'pl' + (!m.connected ? ' off' : ''), style: { animation: 'none' } }, m.host ? h('span', { class: 'crown' }, '👑') : null, avatar(m, 84), h('b', { style: { fontSize: '1.2rem' } }, m.name), h('span', { class: 'st' }, !m.connected ? 'Offline' : m.ready ? 'Ready ✓' : 'Building profile…')))),
      st.crew && st.crew.board.some((b) => b.games) ? h('div', { class: 'card stack' }, h('h3', {}, 'All-time leaders'), ...st.crew.board.slice().sort((a, b) => b.points - a.points).slice(0, 3).map((b, i) => h('div', { class: 'row' }, h('b', { class: 'num' }, i + 1), avatar(member(b.id), 40), h('b', { class: 'grow' }, member(b.id).name), h('b', { class: 'num' }, fmtPts(b.points))))) : null));
    return { el: box, update() {} };
  }

  return {
    el,
    update(st) {
      const phase = st.room.phase;
      const k = phase === 'lobby' ? 'lobby' : `${phase}:${st.game ? st.game.id : ''}`;
      if (k !== curKey) {
        curKey = k;
        cur && cur.destroy && cur.destroy();
        cur = phase === 'lobby' ? lobby(st) : phase === 'game' ? gameScreen({ watch: true, tv: true }) : finalScreen({ tv: true });
        el.replaceChildren(cur.el);
      }
      cur.update(st);
    },
    destroy() { cur && cur.destroy && cur.destroy(); },
  };
}

import { h, avatar, sfx, confetti, fmtPts } from '../ui.js';
import { A, send, member, meId, isHost, reactionBar } from '../core.js';
import { heatmap, mapInsights } from '../parts.js';

export function finalScreen({ tv = false } = {}) {
  const el = h('div', { class: 'screen' + (tv ? ' tv' : '') });
  let built = false;
  let gid = null;

  function build(st) {
    const g = st.game, f = g.final;
    const ranked = f.ranked;
    const name = (id) => (member(id) ? member(id).name : '?');
    const pod = (r, cls, i) => {
      if (!r) return null;
      const m = member(r.id);
      return h('div', { class: 'pod ' + cls, style: { animationDelay: [0.9, 0.5, 1.3][i] + 's' } }, cls === 'p1' ? h('span', { class: 'crown' }, '👑') : null, avatar(m, cls === 'p1' ? 84 : 64), h('b', {}, r.id === meId() ? m.name + ' (you)' : m.name),
        h('div', { class: 'blk' }, cls === 'p1' ? '1' : cls === 'p2' ? '2' : '3', h('span', { class: 'sc num' }, fmtPts(r.score))));
    };
    const winner = ranked[0];
    const ids = ranked.map((r) => r.id);
    const content = h('div', { class: 'wrap' },
      h('div', { class: 'center stack', style: { gap: '4px' } }, h('p', { class: 'eyebrow' }, 'Game over'), h('h1', { style: { fontSize: 'clamp(2.2rem, 9vw, 3.4rem)' } }, `${name(winner.id)} wins!`)),
      h('div', { class: 'podium' }, pod(ranked[1], 'p2', 0), pod(ranked[0], 'p1', 1), pod(ranked[2], 'p3', 2)),
      ranked.length > 3 ? h('div', { class: 'card flat stack' }, ...ranked.slice(3).map((r, i) => h('div', { class: 'row' }, h('b', { class: 'num', style: { width: '1.4em' } }, i + 4), avatar(member(r.id), 32), h('span', { class: 'grow', style: { fontWeight: 800 } }, name(r.id)), h('b', { class: 'num' }, fmtPts(r.score))))) : null,
      h('h2', { style: { marginTop: '8px' } }, 'Awards'),
      h('div', { class: 'awards' }, ...f.awards.map((a, i) => h('div', { class: 'card award ' + ['sun', 'mint', 'sky', 'grape', 'accent', 'sun', 'mint'][i % 7], style: { animationDelay: 1.6 + i * 0.15 + 's' } },
        h('span', { class: 'em' }, a.emoji), h('h4', {}, a.title), avatar(member(a.id), 40), h('b', {}, name(a.id)), h('p', {}, a.desc)))),
      st.crew ? h('div', { class: 'stack' }, h('h2', { style: { marginTop: '8px' } }, 'Who knows whom'), h('p', { class: 'muted', style: { fontWeight: 600 } }, 'Rows are guessers, columns are who they guessed about. Greener means they know them better. This builds up over every game your crew plays.'),
        h('div', { class: 'card' }, heatmap(st.crew, ids)),
        mapInsights(st.crew, ids).length ? h('div', { class: 'card soft stack' }, ...mapInsights(st.crew, ids).map((t) => h('p', { style: { fontWeight: 700 } }, t))) : null) : null,
      tv ? null : reactionBar(),
      tv ? null : (isHost() ? h('button', { class: 'btn primary big block', type: 'button', onclick: () => { sfx.lock(); send({ t: 'game.again' }); } }, 'Back to the lobby') : h('p', { class: 'center muted', style: { fontWeight: 700 } }, 'The host can start another game from the lobby.')));
    el.replaceChildren(content);
    sfx.fanfare();
    setTimeout(() => confetti(160), 700);
  }

  return {
    el,
    update(st) {
      const g = st.game;
      if (!g || !g.final) return;
      if (gid !== g.id) { gid = g.id; built = false; }
      if (!built) { built = true; build(st); }
      else if (st.crew && !el.querySelector('.heat')) { build(st); }
    },
    destroy() {},
  };
}

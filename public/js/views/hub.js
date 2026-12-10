// The home area: Play (lobby), Me (profile), Crew (stats) and Daily.
import { h, avatar, toast, sfx, sound, confetti, fmtPts, ago, buzz } from '../ui.js';
import { A, send, member, members, meId, isHost, profileOrder, Q, leaveRoom, reactionBar, today } from '../core.js';
import { questionInput, describeAnswer, heatmap, mapInsights, gapView } from '../parts.js';

const THROWBACK_DAYS = 14;
const TABS = [['play', '🎉', 'Play'], ['me', '🧑‍🎤', 'Me'], ['crew', '🏆', 'Crew'], ['daily', '📅', 'Daily']];

function copyText(text) {
  return (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject()).catch(() => {
    const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } }); ta.value = text; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ } ta.remove();
  });
}
function openModal(node) {
  const m = h('div', { class: 'modal', onclick: (e) => { if (e.target === m) close(); } }, h('div', { class: 'card stack', role: 'dialog', 'aria-modal': 'true' }, node));
  const close = () => m.remove();
  document.body.append(m);
  return { close };
}
const roomLink = () => `${location.origin}/r/${encodeURIComponent(A.code)}`;

export function hubScreen() {
  const el = h('div', { class: 'screen' });
  const content = h('div', { class: 'tabcontent' });
  const nav = h('nav', { 'aria-label': 'Sections' });
  const bar = h('div', { class: 'tabbar' }, nav);
  let sub = null;
  let curTab = null;

  send({ t: 'crew.watch', on: true });

  const muteBtn = h('button', { class: 'btn icon small', type: 'button', 'aria-label': 'Toggle sound', onclick: () => { sound.toggle(); paintTop(); } });
  const menuBtn = h('button', { class: 'btn icon small', type: 'button', 'aria-label': 'Menu', onclick: openMenu }, '⋯');
  const roomTag = h('div', { class: 'roomtag grow' });
  const top = h('div', { class: 'topbar' }, roomTag, muteBtn, menuBtn);
  function paintTop() { muteBtn.textContent = sound.muted ? '🔇' : '🔊'; roomTag.replaceChildren(h('span', {}, 'Room'), h('b', {}, A.code)); }
  paintTop();

  function openMenu() {
    const me = A.st.me;
    const name = h('input', { class: 'input', value: me.name, maxlength: 16, 'aria-label': 'Your name' });
    const m = openModal(h('div', { class: 'stack' },
      h('h3', {}, 'Your settings'),
      h('div', { class: 'field' }, h('label', {}, 'Display name'), name),
      h('button', { class: 'btn primary', type: 'button', onclick: () => { send({ t: 'me.rename', name: name.value }); m.close(); } }, 'Save name'),
      h('button', { class: 'btn', type: 'button', onclick: () => { document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; } }, 'Switch light and dark'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => { m.close(); leaveRoom(); location.href = '/'; } }, 'Leave this room on this device'),
      h('button', { class: 'linkbtn', type: 'button', onclick: () => m.close() }, 'Close')));
  }

  const tabs = { play: lobbyTab, me: profileTab, crew: crewTab, daily: dailyTab };
  function show(t) {
    A.tab = t;
    if (sub) sub.destroy && sub.destroy();
    sub = tabs[t]();
    content.replaceChildren(sub.el);
    curTab = t;
    paintNav();
    window.scrollTo(0, 0);
  }
  function paintNav() {
    const st = A.st;
    const meM = st && member(meId());
    nav.replaceChildren(...TABS.map(([k, ic, label]) => {
      const dot = (k === 'me' && meM && !meM.ready) || (k === 'daily' && st.daily && !st.daily.answered);
      return h('button', { type: 'button', 'aria-current': curTab === k ? 'page' : null, onclick: () => { sfx.tap(); show(k); } }, h('span', { class: 'ic' }, ic), label, dot ? h('i', { class: 'dot' }) : null);
    }));
  }

  show(A.tab || 'play');
  el.append(top, content, bar);
  return {
    el,
    update(st) { paintNav(); paintTop(); sub && sub.update(st); },
    destroy() { send({ t: 'crew.watch', on: false }); sub && sub.destroy && sub.destroy(); },
    goto: show,
  };
}

/* ======================= LOBBY ======================= */
function lobbyTab() {
  const root = h('div', { class: 'wrap pad-nav' });
  const seen = new Set();
  let prevPhaseMembers = 0;

  function build(st) {
    const room = st.room, me = st.me;
    const mem = room.members;
    const host = mem.find((m) => m.id === room.hostId);
    const meM = mem.find((m) => m.id === me.id);
    const amHost = isHost();
    const readyLive = mem.filter((m) => m.connected && m.ready);
    const out = [];

    out.push(h('div', { class: 'card sun stack' },
      h('p', { class: 'eyebrow' }, 'Invite your friends'),
      h('div', { class: 'code' }, room.code),
      h('p', { style: { fontWeight: 700 } }, 'They open this site and type the room name, or just tap your link.'),
      h('div', { class: 'row wrap-r' },
        h('button', { class: 'btn small', type: 'button', onclick: () => copyText(roomLink()).then(() => toast('Link copied')) }, '🔗 Copy link'),
        navigator.share ? h('button', { class: 'btn small', type: 'button', onclick: () => navigator.share({ title: 'Inner Circle', text: `Join room ${room.code} on Inner Circle`, url: roomLink() }).catch(() => {}) }, '📤 Share') : null,
        h('a', { class: 'btn small', href: `/tv/${encodeURIComponent(room.code)}`, target: '_blank', rel: 'noopener' }, '📺 TV screen'))));

    if (!meM.ready) {
      const need = Math.max(0, room.minReady - meM.answered);
      out.push(h('div', { class: 'card accent stack' },
        h('h3', {}, 'Finish your profile to play'),
        h('p', { style: { fontWeight: 700 } }, `Answer ${need} more question${need === 1 ? '' : 's'}. Your answers stay secret until a round uses them.`),
        h('button', { class: 'btn big', style: { background: '#fff', color: '#17132B' }, type: 'button', onclick: () => A.hub.goto('me') }, 'Answer questions →')));
    }

    out.push(h('div', { class: 'stack' },
      h('div', { class: 'row' }, h('h3', { class: 'grow' }, `In the room (${mem.filter((m) => m.connected).length} online)`)),
      h('div', { class: 'players' }, ...mem.map((m) => {
        const fresh = !seen.has(m.id); seen.add(m.id);
        const status = !m.connected ? 'Offline' : m.ready ? 'Ready ✓' : `Needs ${Math.max(0, room.minReady - m.answered)} more answers`;
        return h('div', { class: 'pl' + (m.id === me.id ? ' me' : '') + (!m.connected ? ' off' : '') + (fresh ? ' new' : '') },
          m.host ? h('span', { class: 'crown', title: 'Host' }, '👑') : null, avatar(m, 60), h('b', {}, m.id === me.id ? m.name + ' (you)' : m.name), h('span', { class: 'st' }, status));
      }))));

    // settings
    const s = room.settings;
    const decks = Object.entries(A.bank.decks);
    const setDecks = (next) => { if (next.length) send({ t: 'lobby.settings', decks: next }); };
    out.push(h('div', { class: 'card stack' },
      h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Game settings'), amHost ? null : h('span', { class: 'chip' }, `Host: ${host ? host.name : '?'}`)),
      h('div', { class: 'settings-grid' },
        h('div', { class: 'stack', style: { gap: '8px' } }, h('p', { class: 'eyebrow' }, 'Question decks'),
          h('div', { class: 'row wrap-r', style: { gap: '8px' } }, ...decks.map(([k, d]) => {
            const on = s.decks.includes(k);
            return h('button', { class: 'chip deckchip', type: 'button', 'aria-pressed': String(on), title: d.blurb, disabled: !amHost, onclick: () => { sfx.tap(); setDecks(on ? s.decks.filter((x) => x !== k) : [...s.decks, k]); } }, `${d.emoji} ${d.name}`);
          }))),
        h('div', { class: 'stack', style: { gap: '8px' } }, h('p', { class: 'eyebrow' }, 'Rounds'),
          segmented([6, 10, 14, 20], s.rounds, (v) => send({ t: 'lobby.settings', rounds: v }), !amHost, (v) => `${v}`)),
        h('div', { class: 'stack', style: { gap: '8px' } }, h('p', { class: 'eyebrow' }, 'Seconds to answer'),
          segmented([15, 25, 40], s.timer, (v) => send({ t: 'lobby.settings', timer: v }), !amHost, (v) => `${v}s`)),
        h('div', { class: 'stack', style: { gap: '8px' } }, h('p', { class: 'eyebrow' }, 'Fresh cards before the game'),
          segmented([true, false], s.warmup !== false, (v) => send({ t: 'lobby.settings', warmup: v }), !amHost, (v) => (v ? 'On' : 'Off')),
          h('p', { class: 'muted', style: { fontSize: '.8rem', fontWeight: 600 } }, 'Everyone answers a few new questions first, so no two games feel the same.')))));

    // start
    const notReady = mem.filter((m) => m.connected && !m.ready);
    if (amHost) {
      const go = h('button', { class: 'btn primary big block', type: 'button', disabled: readyLive.length < 2, onclick: () => { sfx.lock(); send({ t: 'game.start' }); } }, readyLive.length < 2 ? 'Need 2 ready players' : `Start game · ${readyLive.length} players`);
      out.push(h('div', { class: 'stack' }, go,
        notReady.length ? h('p', { class: 'muted center', style: { fontWeight: 700 } }, `Not ready yet: ${notReady.map((m) => m.name).join(', ')}. They will watch this game.`) : null));
    } else {
      out.push(h('div', { class: 'card soft waitbox' }, h('div', { class: 'dots' }, h('span'), h('span'), h('span')), h('p', { style: { fontWeight: 800 } }, `Waiting for ${host ? host.name : 'the host'} to start`)));
    }

    out.push(reactionBar());
    if (st.crew && st.crew.history.length) {
      const g = st.crew.history[0];
      out.push(h('div', { class: 'card soft flat stack' }, h('p', { class: 'eyebrow' }, 'Last game'),
        h('p', { style: { fontWeight: 800 } }, `${g.ranked[0].name} won with ${fmtPts(g.ranked[0].score)} points`)));
    }
    return out;
  }

  function paint(st) { root.replaceChildren(...build(st)); }
  paint(A.st);
  return { el: root, update: paint, destroy() {} };
}

function segmented(vals, cur, onPick, disabled, label) {
  const seg = h('div', { class: 'seg', role: 'group' });
  for (const v of vals) seg.append(h('button', { type: 'button', 'aria-pressed': String(v === cur), disabled, onclick: () => { sfx.tap(); onPick(v); } }, label(v)));
  return seg;
}

/* ======================= PROFILE ======================= */
function profileTab() {
  const root = h('div', { class: 'wrap pad-nav' });
  let seg = 'answer';
  let skipped = new Set();
  const localDone = new Set();
  const head = h('div');
  const body = h('div', { class: 'stack' });
  const tabs = h('div', { class: 'seg', role: 'group' });
  root.append(head, tabs, body);
  let curQid = null;
  let sliderBusy = false;

  const mine = () => A.st.me;
  const decks = () => A.st.room.settings.decks;
  const answered = () => new Set([...Object.keys(mine().answers), ...localDone]);

  function paintHead() {
    const st = A.st, m = member(meId());
    const n = m ? m.answered : 0, need = st.room.minReady;
    const pct = Math.min(100, Math.round((n / need) * 100));
    head.replaceChildren(h('div', { class: 'row' },
      h('div', { class: 'ring', style: { '--p': pct } }, h('span', { class: 'num' }, `${Math.min(n, need)}/${need}`)),
      h('div', { class: 'grow' }, h('h2', {}, m && m.ready ? 'Profile ready ✓' : 'Build your profile'),
        h('p', { class: 'muted', style: { fontWeight: 600 } }, m && m.ready ? 'Keep answering. More answers means more varied rounds.' : `Answer ${Math.max(0, need - n)} more to join games.`))));
  }
  function paintTabs() {
    const T = [['answer', 'Answer'], ['mine', 'My answers'], ['self', 'Self-portrait'], ['back', 'Throwback']];
    tabs.replaceChildren(...T.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(seg === k), onclick: () => { seg = k; sfx.tap(); paintTabs(); paintBody(); } }, l)));
  }

  function commit(q, v) {
    send({ t: 'profile.answer', qid: q.id, v });
    localDone.add(q.id);
    sfx.good(); buzz(15);
    setTimeout(() => paintBody(), 220);
  }

  function answerView() {
    const todo = profileOrder(decks()).filter((id) => !answered().has(id) && !skipped.has(id));
    curQid = todo[0] || null;
    if (!curQid) {
      const left = profileOrder(decks()).filter((id) => !answered().has(id));
      return [h('div', { class: 'card mint stack center' },
        h('div', { style: { fontSize: '3rem' } }, '🎉'),
        h('h2', {}, left.length ? 'You skipped a few' : 'You answered everything!'),
        h('p', { style: { fontWeight: 700 } }, left.length ? 'Come back to them whenever you like.' : 'New questions show up when the host switches on more decks.'),
        left.length ? h('button', { class: 'btn', type: 'button', onclick: () => { skipped = new Set(); paintBody(); } }, 'Show skipped questions') : null)];
    }
    const q = Q(curQid), d = A.bank.decks[q.deck];
    const prompt = q.you;
    let lockBtn = null;
    const input = questionInput(q, {
      onCommit: q.kind === 'pick' || q.kind === 'rank' ? (v) => commit(q, v) : undefined,
      onChange: (v) => { if (lockBtn) lockBtn.disabled = v == null || v === ''; },
      placeholder: 'Keep it short and honest',
    });
    if (q.kind === 'slider' || q.kind === 'free') {
      lockBtn = h('button', { class: 'btn primary big block', type: 'button', disabled: q.kind === 'free', onclick: () => { const v = input.get(); if (v == null) return; commit(q, v); } }, q.kind === 'free' ? 'Save answer' : 'Lock it in');
    }
    return [h('div', { class: 'card qcard' },
      h('div', { class: 'row' }, h('span', { class: 'chip' }, `${d.emoji} ${d.name}`), h('span', { class: 'grow' }), h('span', { class: 'muted', style: { fontWeight: 800, fontSize: '.8rem' } }, q.kind === 'free' ? 'Write it' : q.kind === 'slider' ? 'Slide it' : q.kind === 'rank' ? 'Rank it' : 'Pick one')),
      h('div', { class: 'qtext' }, prompt),
      input.el, lockBtn),
    h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'linkbtn', type: 'button', onclick: () => { skipped.add(curQid); paintBody(); } }, 'Skip this one')),
    h('p', { class: 'center muted', style: { fontSize: '.85rem', fontWeight: 600 } }, '🔒 Only you can see these until a round uses one.')];
  }

  function editModal(q) {
    const cur = mine().answers[q.id];
    let lock = null;
    const input = questionInput(q, { value: cur ? cur.v : null, onChange: (v) => { if (lock) lock.disabled = v == null || v === ''; } });
    const m = openModal(h('div', { class: 'stack' },
      h('p', { class: 'eyebrow' }, `${A.bank.decks[q.deck].emoji} ${A.bank.decks[q.deck].name}`),
      h('h3', {}, q.you), input.el,
      h('button', { class: 'btn primary', type: 'button', onclick: () => { const v = input.get(); if (v == null) return; send({ t: 'profile.answer', qid: q.id, v }); sfx.good(); m.close(); } }, 'Save change'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => { send({ t: 'profile.clear', qid: q.id }); localDone.delete(q.id); m.close(); } }, 'Delete this answer'),
      h('button', { class: 'linkbtn', type: 'button', onclick: () => m.close() }, 'Cancel')));
  }

  function mineView() {
    const a = mine().answers;
    const ids = Object.keys(a).filter((k) => Q(k));
    if (!ids.length) return [h('div', { class: 'card soft center' }, 'No answers yet. Start on the Answer tab.')];
    const groups = {};
    for (const id of ids) (groups[Q(id).deck] = groups[Q(id).deck] || []).push(id);
    return Object.entries(groups).map(([dk, list]) => h('div', { class: 'stack', style: { gap: '8px' } },
      h('p', { class: 'eyebrow' }, `${A.bank.decks[dk].emoji} ${A.bank.decks[dk].name}`),
      ...list.map((id) => { const q = Q(id); return h('button', { class: 'listrow', type: 'button', style: { textAlign: 'left', cursor: 'pointer' }, onclick: () => editModal(q) }, h('div', { class: 'grow' }, h('div', { class: 'q' }, q.you), h('div', { class: 'a' }, describeAnswer(q, a[id].v))), h('span', { class: 'muted' }, '✎')); })));
  }

  function selfView() {
    const t = mine().traits || {};
    return [h('p', { class: 'muted', style: { fontWeight: 600 } }, 'How do you see yourself? In Trait Check rounds, your friends rate you, and we show where you and the crew disagree.'),
      ...A.bank.traits.map((tr) => {
        const set = typeof t[tr.k] === 'number';
        const val = h('span', { class: 'num' }, set ? String(t[tr.k]) : 'tap to set');
        const input = h('input', { type: 'range', min: 0, max: 100, value: set ? t[tr.k] : 50, class: 'ic', 'aria-label': tr.name, style: { opacity: set ? 1 : 0.55 } });
        const paint = () => input.style.setProperty('--p', input.value + '%');
        paint();
        input.addEventListener('input', () => { paint(); val.textContent = input.value; input.style.opacity = 1; });
        input.addEventListener('change', () => { send({ t: 'profile.trait', k: tr.k, v: Number(input.value) }); sfx.pick(); });
        return h('div', { class: 'card flat traitrow' }, h('div', { class: 't' }, h('span', {}, `${tr.emoji} ${tr.name}`), val), input, h('div', { class: 'slider-ends' }, h('span', {}, tr.lo), h('span', {}, tr.hi)));
      })];
  }

  function backView() {
    const a = mine().answers, cutoff = Date.now() - THROWBACK_DAYS * 86400000;
    const old = Object.keys(a).filter((k) => Q(k) && a[k].ts < cutoff).sort((x, y) => a[x].ts - a[y].ts);
    if (!old.length) return [h('div', { class: 'card soft stack center' }, h('div', { style: { fontSize: '2.4rem' } }, '⏳'), h('h3', {}, 'Time capsule'), h('p', { class: 'muted', style: { fontWeight: 600 } }, `Answers older than ${THROWBACK_DAYS} days show up here so you can check if they are still true. Nothing is old enough yet.`))];
    return [h('p', { class: 'muted', style: { fontWeight: 600 } }, 'People change. Is this still you?'), ...old.slice(0, 8).map((id) => {
      const q = Q(id);
      return h('div', { class: 'card stack' }, h('p', { class: 'eyebrow' }, `You said ${ago(a[id].ts)}`), h('div', { class: 'q', style: { fontWeight: 700 } }, q.you), h('div', { style: { fontSize: '1.3rem', fontWeight: 800 } }, describeAnswer(q, a[id].v)),
        h('div', { class: 'row' }, h('button', { class: 'btn mint grow', type: 'button', onclick: () => { send({ t: 'profile.answer', qid: id, v: a[id].v }); sfx.good(); } }, 'Still true'), h('button', { class: 'btn grow', type: 'button', onclick: () => editModal(q) }, 'It changed')));
    })];
  }

  function paintBody() {
    const view = { answer: answerView, mine: mineView, self: selfView, back: backView }[seg]();
    body.replaceChildren(...view);
    paintHead();
  }
  paintHead(); paintTabs(); paintBody();
  return {
    el: root,
    update() {
      paintHead();
      if (seg === 'mine' || seg === 'back') paintBody();
      if (seg === 'answer' && !curQid) paintBody();
    },
    destroy() {},
  };
}

/* ======================= CREW ======================= */
function crewTab() {
  const root = h('div', { class: 'wrap pad-nav' });
  let seg = 'board', scope = 'all', pick = null;

  function build(st) {
    const crew = st.crew;
    if (!crew) return [h('div', { class: 'card waitbox' }, h('div', { class: 'dots' }, h('span'), h('span'), h('span')), 'Loading the crew…')];
    const ids = crew.board.map((b) => b.id);
    const T = [['board', 'Leaderboard'], ['map', 'Blind spots'], ['gap', 'Self-image'], ['badges', 'Badges'], ['hist', 'History']];
    const out = [h('div', { class: 'seg', role: 'group', style: { overflowX: 'auto' } }, ...T.map(([k, l]) => h('button', { type: 'button', style: { whiteSpace: 'nowrap', padding: '9px 12px' }, 'aria-pressed': String(seg === k), onclick: () => { seg = k; sfx.tap(); paint(); } }, l)))];
    if (seg === 'board') {
      const key = scope === 'all' ? 'points' : 'season';
      const rows = crew.board.slice().sort((a, b) => b[key] - a[key]);
      out.push(h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Crew leaderboard'),
        h('div', { class: 'seg', style: { width: 'auto' } }, ...[['all', 'All time'], ['season', 'This month']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(scope === k), onclick: () => { scope = k; paint(); } }, l)))));
      if (!rows.some((r) => r.games > 0 || r.points)) out.push(h('div', { class: 'card soft center' }, 'No games played yet. The first one starts the leaderboard.'));
      out.push(h('div', { class: 'stack' }, ...rows.map((r, i) => {
        const m = member(r.id) || { id: r.id, name: '?', color: 0 };
        return h('div', { class: 'card flat stack', style: r.id === meId() ? { background: 'var(--sun)', color: '#17132B' } : {} },
          h('div', { class: 'row' }, h('b', { style: { fontSize: '1.4rem', width: '1.4em' }, class: 'num' }, i + 1), avatar(m, 44), h('div', { class: 'grow' }, h('b', {}, m.name), h('div', { style: { fontSize: '.8rem', fontWeight: 700, opacity: .75 } }, `${r.games} ${r.games === 1 ? 'game' : 'games'} · ${r.wins} ${r.wins === 1 ? 'win' : 'wins'}${r.streak ? ` · 🔥${r.streak}` : ''}`)), h('b', { class: 'num', style: { fontSize: '1.3rem' } }, fmtPts(r[key]))),
          h('div', { class: 'row wrap-r', style: { gap: '6px' } }, r.acc != null ? h('span', { class: 'chip' }, `🎯 ${r.acc}% accuracy`) : null, r.read != null ? h('span', { class: 'chip' }, `📖 ${r.read}% readable`) : null, ...r.badges.slice(0, 4).map((b) => { const bd = crew.badges.find((x) => x.id === b); return h('span', { class: 'chip', title: bd.desc }, `${bd.emoji} ${bd.name}`); })));
      })));
    } else if (seg === 'map') {
      out.push(h('h2', {}, 'Blind-spot map'), h('p', { class: 'muted', style: { fontWeight: 600 } }, 'Each row is someone guessing. Each column is who they were guessing about. Greener means they know them better.'),
        h('div', { class: 'card' }, heatmap(crew, ids)));
      const ins = mapInsights(crew, ids);
      if (ins.length) out.push(h('div', { class: 'card soft stack' }, ...ins.map((t) => h('p', { style: { fontWeight: 700 } }, t))));
    } else if (seg === 'gap') {
      pick = pick && ids.includes(pick) ? pick : meId();
      out.push(h('h2', {}, 'How others see you'), h('div', { class: 'row wrap-r', style: { gap: '8px' } }, ...ids.map((id) => h('button', { class: 'chip deckchip', type: 'button', 'aria-pressed': String(pick === id), onclick: () => { pick = id; paint(); } }, avatar(member(id), 22), member(id).name))),
        h('div', { class: 'card' }, gapView(crew, pick)));
    } else if (seg === 'badges') {
      out.push(h('h2', {}, 'Badges'), h('div', { class: 'stack' }, ...crew.badges.map((b) => {
        const who = crew.board.filter((r) => r.badges.includes(b.id));
        return h('div', { class: 'card flat row' }, h('span', { style: { fontSize: '2rem' } }, b.emoji), h('div', { class: 'grow' }, h('b', {}, b.name), h('div', { class: 'muted', style: { fontSize: '.85rem', fontWeight: 600 } }, b.desc)),
          who.length ? h('div', { class: 'row', style: { gap: 0 } }, ...who.map((r) => h('span', { style: { marginLeft: '-8px' } }, avatar(member(r.id), 30)))) : h('span', { class: 'muted', style: { fontWeight: 700, fontSize: '.8rem' } }, 'Nobody yet'));
      })));
    } else {
      out.push(h('h2', {}, 'Recent games'));
      if (!crew.history.length) out.push(h('div', { class: 'card soft center' }, 'Nothing yet.'));
      for (const g of crew.history) out.push(h('div', { class: 'card flat stack' }, h('p', { class: 'eyebrow' }, `${new Date(g.ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${g.rounds} rounds`),
        ...g.ranked.map((r, i) => h('div', { class: 'row' }, h('b', { class: 'num', style: { width: '1.3em' } }, i + 1), h('span', { class: 'grow', style: { fontWeight: 700 } }, r.name), h('b', { class: 'num' }, fmtPts(r.score))))));
    }
    return out;
  }
  function paint() { root.replaceChildren(...build(A.st)); }
  paint();
  return { el: root, update: paint, destroy() {} };
}

/* ======================= DAILY ======================= */
function dailyTab() {
  const root = h('div', { class: 'wrap pad-nav' });
  let lastKey = null;
  function build(st) {
    const d = st.daily;
    if (!d) return [h('div', { class: 'card soft center' }, 'Daily question unavailable.')];
    const q = d.q;
    const out = [h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Today’s question'),
      d.streak ? h('span', { class: 'chip sun' }, `🔥 ${d.streak} day streak`) : null)];
    if (!d.answered) {
      let btn = null;
      const input = questionInput(q, { onChange: (v) => { if (btn) btn.disabled = v == null; }, onCommit: q.kind === 'pick' ? (v) => { send({ t: 'daily.answer', v }); sfx.good(); } : undefined });
      if (q.kind !== 'pick') btn = h('button', { class: 'btn primary big block', type: 'button', onclick: () => { send({ t: 'daily.answer', v: input.get() }); sfx.good(); } }, 'Lock it in');
      out.push(h('div', { class: 'card qcard' }, h('div', { class: 'qtext' }, q.text), input.el, btn),
        h('p', { class: 'center muted', style: { fontWeight: 600 } }, `${d.total} of ${d.members} have answered. Answer to see what the crew said.`));
    } else {
      out.push(h('div', { class: 'card stack' }, h('div', { class: 'qtext', style: { fontSize: '1.5rem', fontWeight: 800 } }, q.text), results(d)),
        h('p', { class: 'center muted', style: { fontWeight: 600 } }, `${d.total} of ${d.members} have answered today. Come back tomorrow for a new one. Best streak: ${d.best}.`));
    }
    return out;
  }
  function results(d) {
    const q = d.q, res = d.results || [];
    if (q.kind === 'pick') {
      const max = Math.max(1, ...q.options.map((_, i) => res.filter((r) => r.v === i).length));
      return h('div', { class: 'dist' }, ...q.options.map((o, i) => {
        const who = res.filter((r) => r.v === i);
        return h('div', { class: 'drow' + (who.length === max ? ' top' : '') },
          h('div', { class: 'row', style: { gap: '6px' } }, h('b', {}, o), d.mine === i ? h('span', { class: 'chip sun' }, 'you') : null),
          h('div', { class: 'row', style: { gap: 0 } }, ...who.map((r) => h('span', { style: { marginLeft: '-6px' } }, avatar(member(r.id), 24)))),
          h('div', { class: 'bar' }, h('i', { style: { width: (who.length / max) * 100 + '%' } })));
      }));
    }
    const track = h('div', { style: { position: 'relative', height: '90px', margin: '10px 12px 0' } },
      h('div', { style: { position: 'absolute', left: 0, right: 0, top: '50px', height: '12px', border: '3px solid var(--edge)', borderRadius: '99px', background: 'var(--card)' } }));
    res.forEach((r, i) => track.append(h('span', { style: { position: 'absolute', left: r.v + '%', top: (i % 2 ? 4 : 20) + 'px', transform: 'translateX(-50%)' } }, avatar(member(r.id), 32))));
    return h('div', {}, track, h('div', { class: 'slider-ends' }, h('span', {}, q.lo), h('span', {}, q.hi)));
  }
  function paint() {
    const key = A.st.daily ? `${A.st.daily.day}:${A.st.daily.answered}:${A.st.daily.total}:${A.st.daily.streak}` : 'none';
    if (key === lastKey) return;
    lastKey = key;
    root.replaceChildren(...build(A.st));
  }
  paint();
  return { el: root, update: paint, destroy() {} };
}

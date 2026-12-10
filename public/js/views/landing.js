import { h, avatar, toast, sfx } from '../ui.js';
import { A, storage, joinRoom } from '../core.js';

const normCode = (s) => String(s || '').normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24);

export function landing(initialCode) {
  const el = h('div', { class: 'screen' });
  let step = 'room';
  let code = normCode(initialCode || '');
  let peek = null;
  let busy = false;

  A.onJoinError = (m) => { busy = false; toast(m.msg || 'Could not join.', 'bad'); draw(); };

  const logo = () => h('div', { class: 'hero' },
    h('div', { class: 'faces' }, ...['aman', 'priya', 'rahul', 'sneha', 'kabir'].map((n, i) => avatar({ id: n, name: n, color: [0, 1, 2, 3, 4][i] * 2 % 12 }, 52))),
    h('div', { class: 'logo', 'aria-label': 'Inner Circle' }, h('span', { class: 'a' }, 'Inner'), h('span', { class: 'b' }, 'Circle')),
    h('p', { class: 'tagline' }, 'How well do your friends really know you? Find out, live, on your phones.'));

  function roomStep() {
    const input = h('input', { class: 'input', id: 'room', placeholder: 'Room name, like BOYS TRIP', maxlength: 24, autocomplete: 'off', autocapitalize: 'characters', value: code, 'aria-describedby': 'roomhelp' });
    const go = h('button', { class: 'btn primary big block', type: 'button' }, 'Continue');
    const submit = async () => {
      const c = normCode(input.value);
      if (!c) { toast('Type a room name first.', 'bad'); input.focus(); return; }
      code = c; sfx.tap();
      go.disabled = true;
      try { peek = await (await fetch('/api/room?code=' + encodeURIComponent(c))).json(); } catch (e) { peek = { exists: false, members: [] }; }
      step = 'who'; draw();
    };
    go.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    const recent = Object.entries(storage.rooms()).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0)).slice(0, 5);
    return h('div', { class: 'wrap' }, logo(),
      h('div', { class: 'card stack' },
        h('div', { class: 'field' }, h('label', { for: 'room' }, 'Room name'), input,
          h('p', { id: 'roomhelp', class: 'muted', style: { fontSize: '.85rem', fontWeight: 600 } }, 'Everyone types the same room name to meet up. New name? It becomes a new room.')),
        go),
      recent.length ? h('div', { class: 'stack' }, h('p', { class: 'eyebrow center' }, 'Jump back in'), h('div', { class: 'rooms' }, ...recent.map(([c, d]) => h('button', { class: 'chip deckchip', type: 'button', onclick: () => { busy = true; joinRoom(c); } }, `${c}`, d.name ? h('span', { class: 'muted' }, `· ${d.name}`) : null)))) : null,
      h('div', { class: 'card soft stack' },
        h('h3', {}, 'How it plays'),
        h('p', {}, h('b', {}, '1. Fill in your profile. '), 'Quick questions about you, kept secret until a round uses them.'),
        h('p', {}, h('b', {}, '2. Guess your friends. '), 'Read minds, spot lies, bet your points, use power-ups.'),
        h('p', {}, h('b', {}, '3. See who is closest. '), 'Blind-spot maps, awards, and a crew leaderboard that remembers every game.')),
      h('p', { class: 'center muted', style: { fontSize: '.85rem' } }, 'No sign-up. No app. Just a room name.'));
  }

  function whoStep() {
    const saved = storage.room(code);
    const exists = peek && peek.exists && peek.members.length;
    const name = h('input', { class: 'input', id: 'nm', placeholder: 'Your name', maxlength: 16, autocomplete: 'off', value: (saved && saved.name) || '' });
    const join = h('button', { class: 'btn primary big block', type: 'button' }, exists ? "I'm new here, join" : 'Create room and join');
    const doJoin = () => {
      const n = name.value.trim();
      if (!n) { toast('Add your name.', 'bad'); name.focus(); return; }
      if (busy) return;
      busy = true; join.disabled = true; sfx.tap();
      joinRoom(code, { name: n });
    };
    join.addEventListener('click', doJoin);
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(); });
    const tiles = exists ? h('div', { class: 'whogrid' }, ...peek.members.map((m) => {
      const mine = saved && saved.memberId === m.id;
      const dis = m.connected && !mine;
      return h('button', { type: 'button', disabled: dis, onclick: () => { if (busy) return; busy = true; sfx.tap(); joinRoom(code, { claimId: m.id, name: m.name }); } },
        avatar(m, 56, dis ? 'off' : ''), m.name, h('small', {}, dis ? 'Playing now' : mine ? 'That was you' : 'Tap if this is you'));
    })) : null;
    return h('div', { class: 'wrap' },
      h('div', { class: 'row' }, h('button', { class: 'btn icon small', type: 'button', 'aria-label': 'Back', onclick: () => { step = 'room'; draw(); } }, '←'),
        h('div', { class: 'grow' }, h('p', { class: 'eyebrow' }, exists ? 'Room' : 'New room'), h('h2', {}, code))),
      exists ? h('div', { class: 'card stack' }, h('h3', {}, 'Who are you?'), h('p', { class: 'muted' }, `${peek.members.length} ${peek.members.length === 1 ? 'person has' : 'people have'} played here before. Tap yourself to pick up where you left off.`), tiles) : null,
      h('div', { class: 'card stack' }, exists ? h('h3', {}, 'Or join as someone new') : h('h3', {}, 'Nobody is here yet. You will be the host.'),
        h('div', { class: 'field' }, h('label', { for: 'nm' }, 'Your name'), name), join),
      h('p', { class: 'center' }, h('a', { class: 'linkbtn', href: '/tv/' + encodeURIComponent(code) }, 'Open this room on a TV screen instead')));
  }

  function draw() { el.replaceChildren(step === 'room' ? roomStep() : whoStep()); const i = el.querySelector('input'); if (i && step === 'room' && !code) i.focus(); }
  draw();
  return { el, update() {}, destroy() { A.onJoinError = null; } };
}

// In-game screens: intro, prep, answer, reveal. Also used (read-only) by spectators and the TV.
import { h, avatar, toast, sfx, buzz, addTicker, countUp, fmtPts, signed, confetti } from '../ui.js';
import { A, send, member, members, meId, isHost, now, reactionBar } from '../core.js';
import { questionInput, leaderboard } from '../parts.js';

const GUESS = ['mind', 'majority', 'rank', 'trait', 'likely'];
const WAGERS = [[1, 'Safe', 'Keep what you earn'], [2, 'Bold ×2', 'Lose 50 if you miss'], [3, 'All in ×3', 'Lose 100 if you miss']];

export function gameScreen({ watch = false, tv = false } = {}) {
  const el = h('div', { class: 'screen' + (tv ? ' tv' : '') });
  const bar = h('div', { class: 'gbar' });
  const body = h('div');
  const side = tv ? h('div') : null;
  let key = null, view = null, prevScores = null, stopTick = null;
  const roundChip = h('span', { class: 'chip' });
  const timer = h('div', { class: 'timer' }, h('i'));
  const timerLabel = h('span', { class: 'timerlabel num' });
  bar.append(roundChip, timer, timerLabel);
  if (watch && !tv) el.append(h('div', { class: 'watching' }, 'You are watching this game. Finish your profile to play the next one.'));
  if (tv) {
    const grid = h('div', { class: 'wrap tvgrid' }, body, side);
    el.append(bar, grid);
  } else el.append(bar, body);

  let endsAt = 0, total = 1, lastSec = -1;
  stopTick = addTicker(() => {
    if (!endsAt) return;
    const left = Math.max(0, endsAt - now());
    timer.firstChild.style.transform = `scaleX(${Math.min(1, left / total)})`;
    timer.classList.toggle('low', left < 6000);
    const s = Math.ceil(left / 1000);
    timerLabel.textContent = s > 0 ? s : '';
    if (s !== lastSec) { lastSec = s; if (view && view.tick) view.tick(left, s); }
  });

  function setTimer(r, ms) { endsAt = r.endsAt; total = ms; }

  function update(st) {
    const g = st.game;
    if (g && g.phase === 'warmup' && g.warm) {
      roundChip.textContent = 'Fresh cards';
      const wk = `${g.id}:warm`;
      if (wk !== key) {
        key = wk;
        if (view && view.destroy) view.destroy();
        const spectating = watch || !g.players.includes(meId());
        view = warmupView(st, g, { watch: spectating || tv, tv });
        body.replaceChildren(...view.nodes);
        if (!tv) window.scrollTo(0, 0);
      }
      setTimer({ endsAt: g.warm.endsAt }, g.warm.ms);
      view.update && view.update(st, g);
      return;
    }
    if (!g || !g.round) return;
    const r = g.round;
    roundChip.textContent = `Round ${r.idx + 1}/${g.total}`;
    const k = `${g.id}:${r.idx}:${r.phase}`;
    const durations = { intro: 3400, prep: r.type === 'ttl' ? 60000 : 30000, answer: (r.type === 'ttl' || r.type === 'liar') ? 22000 : g.settings.timer * 1000, reveal: 17000 };
    if (k !== key) {
      key = k;
      if (view && view.destroy) view.destroy();
      const iAm = meId();
      const spectating = watch || !g.players.includes(iAm);
      const builders = { intro: introView, prep: prepView, answer: answerView, reveal: revealView };
      view = builders[r.phase](st, g, r, { watch: spectating || tv, tv });
      body.replaceChildren(...(Array.isArray(view.nodes) ? view.nodes : [view.el]));
      if (!tv) window.scrollTo(0, 0);
    }
    setTimer(r, durations[r.phase] || 20000);
    view && view.update && view.update(st, g, r);
    if (tv && side) { side.replaceChildren(h('div', { class: 'card stack' }, h('h3', {}, 'Scores'), leaderboard(g.scores, g.players, { prev: prevScores || {} }))); }
  }

  return { el, update, destroy() { stopTick && stopTick(); view && view.destroy && view.destroy(); } };
}

/* ---------- shared bits ---------- */
function spotBadge(r) {
  if (!r.spot) return null;
  const m = member(r.spot);
  return m ? h('div', { class: 'spot' }, avatar(m, 44), h('div', {}, h('div', { class: 'eyebrow' }, r.type === 'ttl' || r.type === 'liar' ? 'Telling the story' : 'In the spotlight'), h('b', {}, m.id === meId() ? `${m.name} (you)` : m.name))) : null;
}
function lockedStrip(g, r) {
  const els = g.players.filter((p) => p !== r.spot && p !== r.author);
  return h('div', { class: 'locked', 'aria-label': 'Who has locked in' }, ...els.map((id) => { const a = avatar(member(id), 34, r.submitted.includes(id) ? 'in' : ''); a.title = member(id).name + (r.submitted.includes(id) ? ' is in' : ''); return a; }),
    h('span', { class: 'muted', style: { fontWeight: 800, marginLeft: '6px' } }, `${r.submitted.length}/${els.length} locked in`));
}

/* ---------- fresh cards (warm-up before round one) ---------- */
function warmupView(st, g, o) {
  const W = g.warm;
  const local = new Set(W.mine);
  const stage = h('div', { class: 'stack' });
  const crew = h('div', { class: 'stack' });
  const head = h('div', { class: 'stack center', style: { gap: '4px' } },
    h('div', { style: { fontSize: '2.6rem' } }, '🃏'),
    h('h1', {}, 'Fresh cards'),
    h('p', { class: 'muted', style: { fontWeight: 700 } }, o.tv ? 'Everyone is answering new questions on their phones.' : 'Brand new questions for tonight. Answer honestly. Your friends will have to guess.'));
  const wrap = h('div', { class: 'wrap' }, head, stage, crew);

  function paintStage() {
    const q = W.qs.find((x) => !local.has(x.id));
    if (o.watch || !q) {
      const finished = !o.watch;
      stage.replaceChildren(h('div', { class: 'card waitbox' },
        finished ? h('div', { style: { fontSize: '2.6rem' } }, '✅') : null,
        h('h2', {}, finished ? 'All done!' : 'Waiting for the answers'),
        h('p', { class: 'muted', style: { fontWeight: 700 } }, finished ? 'Waiting for the others. Your answers are saved to your profile.' : 'The first round starts when everyone has answered.'),
        h('div', { class: 'dots' }, h('span'), h('span'), h('span'))));
      return;
    }
    const idx = W.qs.findIndex((x) => x.id === q.id);
    const prog = h('div', { class: 'cardprog', 'aria-label': `Card ${idx + 1} of ${W.qs.length}` }, ...W.qs.map((x, i) => h('i', { class: local.has(x.id) ? 'done' : i === idx ? 'cur' : '' })));
    const advance = (v) => { send({ t: 'game.warm', qid: q.id, v }); local.add(q.id); sfx.good(); buzz(15); setTimeout(paintStage, 220); };
    let lock = null;
    const input = questionInput(q, {
      onCommit: q.kind === 'pick' || q.kind === 'rank' ? advance : undefined,
      onChange: (v) => { if (lock) lock.disabled = v == null || v === ''; },
      placeholder: 'Keep it short and honest',
    });
    if (q.kind === 'slider' || q.kind === 'free') {
      lock = h('button', { class: 'btn primary big block', type: 'button', disabled: q.kind === 'free', onclick: () => { const v = input.get(); if (v == null) return; advance(v); } }, q.kind === 'free' ? 'Save answer' : 'Lock it in');
    }
    stage.replaceChildren(prog, h('div', { class: 'card qcard' },
      h('div', { class: 'row' }, h('span', { class: 'chip' }, `${q.emoji} ${q.deck}`), h('span', { class: 'grow' }), h('span', { class: 'muted', style: { fontWeight: 800, fontSize: '.8rem' } }, `Card ${idx + 1} of ${W.qs.length}`)),
      h('div', { class: 'qtext' }, q.text),
      input.el, lock),
    h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'linkbtn', type: 'button', onclick: () => { send({ t: 'game.warm', qid: q.id, skip: true }); local.add(q.id); paintStage(); } }, 'Skip this one')),
    h('p', { class: 'center muted', style: { fontSize: '.85rem', fontWeight: 600 } }, '🔒 Only you can see your answers until a round uses one.'));
  }

  function paintCrew(g2) {
    const W2 = g2.warm;
    const done = g2.players.filter((id) => (W2.progress[id] || 0) >= W2.total).length;
    crew.replaceChildren(...[
      h('div', { class: 'locked', 'aria-label': 'Who has finished' }, ...g2.players.map((id) => { const a = avatar(member(id), 34, (W2.progress[id] || 0) >= W2.total ? 'in' : ''); a.title = member(id).name; return a; }),
        h('span', { class: 'muted', style: { fontWeight: 800, marginLeft: '6px' } }, `${done}/${g2.players.length} finished`)),
      isHost() && !o.watch ? h('button', { class: 'linkbtn', type: 'button', style: { alignSelf: 'center' }, onclick: () => send({ t: 'game.skip' }) }, 'Start the game now') : null,
      !o.tv ? reactionBar() : null].filter(Boolean));
  }

  paintStage();
  paintCrew(g);
  return { nodes: [wrap], update(s2, g2) { if (g2.warm) paintCrew(g2); } };
}

/* ---------- intro ---------- */
function introView(st, g, r, o) {
  sfx.intro();
  const spot = r.spot ? member(r.spot) : null;
  const nodes = [h('div', { class: 'intro' },
    h('div', { class: 'big' }, r.info.emoji),
    h('h1', {}, r.info.name),
    h('p', {}, r.info.how),
    spot ? h('div', { class: 'spotbig' }, avatar(spot, 84), h('span', {}, spot.id === meId() ? 'That’s you!' : spot.name)) : null)];
  return { nodes, update() {} };
}

/* ---------- prep (spotlight player writes their part) ---------- */
function prepView(st, g, r, o) {
  const iAmSpot = r.spot === meId() && !o.watch;
  const spot = member(r.spot);
  if (!iAmSpot) {
    return { nodes: [h('div', { class: 'wrap' }, h('div', { class: 'card waitbox' }, avatar(spot, 80), h('h2', {}, `${spot.name} is ${r.type === 'ttl' ? 'writing three claims' : 'choosing how to answer'}`), h('div', { class: 'dots' }, h('span'), h('span'), h('span')), h('p', { class: 'muted', style: { fontWeight: 600 } }, r.type === 'ttl' ? 'Two true things and one lie. Get ready to spot it.' : 'They might tell the truth. They might not.')), reactionBar())], update() {} };
  }
  if (r.type === 'ttl') {
    let lie = null;
    const inputs = [0, 1, 2].map((i) => h('input', { class: 'input', maxlength: 90, placeholder: i === 2 ? 'A third claim' : i === 1 ? 'Another claim' : 'Something about you', 'aria-label': `Claim ${i + 1}` }));
    const radios = [0, 1, 2].map((i) => h('button', { type: 'button', class: 'btn small', 'aria-pressed': 'false', onclick: () => { lie = i; sfx.pick(); paint(); } }, 'This is the lie'));
    const go = h('button', { class: 'btn primary big block', type: 'button', disabled: true, onclick: () => { send({ t: 'game.prep', statements: inputs.map((x) => x.value), lie }); sfx.lock(); } }, 'Lock in my claims');
    const paint = () => { radios.forEach((b, i) => { b.style.background = lie === i ? 'var(--accent)' : ''; b.style.color = lie === i ? '#fff' : ''; b.textContent = lie === i ? '🤥 The lie' : 'Make this the lie'; }); go.disabled = lie === null || inputs.some((x) => !x.value.trim()); };
    inputs.forEach((x) => x.addEventListener('input', paint));
    return { nodes: [h('div', { class: 'wrap' }, h('div', { class: 'card stack' }, h('p', { class: 'eyebrow' }, 'Your turn'), h('h2', {}, 'Write two truths and one lie about yourself'),
      ...[0, 1, 2].map((i) => h('div', { class: 'stack', style: { gap: '6px' } }, inputs[i], radios[i])), go))], update() {} };
  }
  // liar
  const q = r.q;
  let mode = 'truth', claim = null;
  const wrap = h('div', { class: 'stack' });
  const go = h('button', { class: 'btn primary big block', type: 'button', onclick: () => { send({ t: 'game.prep', mode, claim }); sfx.lock(); } }, 'Lock it in');
  const paint = () => {
    go.disabled = mode === 'lie' && claim === null;
    wrap.replaceChildren(
      h('div', { class: 'seg', role: 'group' }, h('button', { type: 'button', 'aria-pressed': String(mode === 'truth'), onclick: () => { mode = 'truth'; claim = null; paint(); } }, 'Tell the truth'), h('button', { type: 'button', 'aria-pressed': String(mode === 'lie'), onclick: () => { mode = 'lie'; paint(); } }, 'Lie')),
      mode === 'lie' ? h('div', { class: 'opts' }, ...q.options.map((t, i) => i === r.truth ? null : h('button', { class: 'opt', type: 'button', 'aria-pressed': String(claim === i), onclick: () => { claim = i; sfx.pick(); paint(); } }, h('span', { class: 'k' }, 'ABCD'[i]), t))) : h('p', { class: 'muted', style: { fontWeight: 700 } }, 'You will state your real answer. The room has to decide if they believe you.'));
  };
  paint();
  return { nodes: [h('div', { class: 'wrap' }, h('div', { class: 'card stack' }, h('p', { class: 'eyebrow' }, 'Your turn'), h('h2', {}, q.text),
    h('div', { class: 'card soft flat' }, h('p', { class: 'eyebrow' }, 'Your real answer'), h('b', { style: { fontSize: '1.3rem' } }, q.options[r.truth])), wrap, go))], update() {} };
}

/* ---------- answer ---------- */
function answerView(st, g, r, o) {
  const iAm = meId();
  const isGuesser = !o.watch && g.players.includes(iAm) && iAm !== r.spot && iAm !== r.author;
  const q = r.q;
  const head = [spotBadge(r), h('div', { class: 'row', style: { gap: '8px' } }, h('span', { class: 'chip sun' }, `${r.info.emoji} ${r.info.name}`), q.deck ? h('span', { class: 'chip' }, `${q.emoji || ''} ${q.deck}`) : null)];
  const title = h('div', { class: 'qtext', style: { fontSize: 'clamp(1.5rem, 6.4vw, 2.1rem)', fontWeight: 800, lineHeight: 1.08, letterSpacing: '-.02em' } }, q.text);
  const locked = h('div');
  const paintLocked = (g2, r2) => locked.replaceChildren(lockedStrip(g2, r2));

  // spectators, the spotlight player and the author just watch
  if (!isGuesser) {
    const showing = [];
    if (r.type === 'whosaid') showing.push(h('div', { class: 'quote' }, r.text));
    else if (r.type === 'ttl') showing.push(h('div', { class: 'claims' }, ...(r.statements || []).map((s, i) => h('div', { class: 'opt', style: { pointerEvents: 'none' } }, h('span', { class: 'k' }, i + 1), s))));
    else if (r.type === 'liar') showing.push(h('div', { class: 'quote' }, q.options[r.claim] || '…'), h('p', { class: 'center', style: { fontWeight: 800, fontSize: '1.2rem' } }, 'Truth or lie?'));
    else if (r.type === 'likely') showing.push(h('div', { class: 'whogrid' }, ...g.players.map((id) => h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', fontWeight: 800 } }, avatar(member(id), 48), member(id).name))));
    else if (r.type === 'never') showing.push(h('p', { class: 'center muted', style: { fontWeight: 800, fontSize: '1.1rem' } }, 'Everyone is confessing in secret…'));
    else if (q.options) showing.push(h('div', { class: 'opts' + (q.options.length === 2 ? ' two' : '') }, ...q.options.map((t, i) => h('div', { class: 'opt', style: { pointerEvents: 'none' } }, h('span', { class: 'k' }, 'ABCD'[i]), t))));
    else showing.push(h('div', { class: 'slider-ends', style: { fontSize: '1.1rem' } }, h('span', {}, q.lo), h('span', {}, q.hi)));
    const note = r.spot === iAm && !o.watch ? h('div', { class: 'card sun center' }, h('h3', {}, 'You are in the spotlight 🔦'), h('p', { style: { fontWeight: 700 } }, 'Everyone is guessing about you. Try to keep a straight face.'))
      : r.author === iAm && !o.watch ? h('div', { class: 'card sun center' }, h('h3', {}, 'That one is yours ✍️'), h('p', { style: { fontWeight: 700 } }, 'Everyone is trying to work out who wrote it.')) : null;
    const wrap = h('div', { class: 'wrap' }, ...head, note, title, ...showing, locked, !o.tv ? reactionBar() : null);
    paintLocked(g, r);
    return { nodes: [wrap], update(s2, g2, r2) { paintLocked(g2, r2); } };
  }

  // guesser
  let value = r.mine ? r.mine.v : null;
  let wager = r.mine ? r.mine.wager : 1;
  let pw = new Set(r.mine ? r.mine.pw : []);
  let didLock = !!r.mine;
  let autoSent = false;
  const isGuess = GUESS.includes(r.type);
  const body = [];
  let input = null;
  const lockBtn = h('button', { class: 'btn primary big block', type: 'button', onclick: () => doLock(false) });
  const markDirty = () => { didLock && (lockBtn.textContent = 'Update my answer'); refreshBtn(); };
  const refreshBtn = () => { lockBtn.disabled = value == null; if (!didLock) lockBtn.textContent = 'Lock it in'; };

  if (r.type === 'whosaid') {
    body.push(h('div', { class: 'quote' }, r.text));
    const grid = h('div', { class: 'whogrid' });
    const cands = g.players.filter((p) => p !== r.author && p !== iAm);
    const paint = () => grid.replaceChildren(...cands.map((id) => h('button', { type: 'button', style: value === id ? { background: 'var(--sun)', color: '#17132B' } : {}, onclick: () => { value = id; sfx.pick(); paint(); markDirty(); } }, avatar(member(id), 52), member(id).name)));
    paint(); body.push(h('p', { class: 'eyebrow' }, 'Who wrote it?'), grid);
  } else if (r.type === 'likely') {
    const grid = h('div', { class: 'whogrid' });
    const cands = g.players.filter((p) => p !== iAm);
    const paint = () => grid.replaceChildren(...cands.map((id) => h('button', { type: 'button', style: value === id ? { background: 'var(--sun)', color: '#17132B' } : {}, onclick: () => { value = id; sfx.pick(); paint(); markDirty(); } }, avatar(member(id), 52), member(id).name)));
    paint(); body.push(h('p', { class: 'eyebrow' }, 'Vote for one friend (not yourself)'), grid);
  } else if (r.type === 'never') {
    const max = q.max;
    let have = value ? value.have : null;
    let guess = value ? value.guess : Math.floor(max / 2);
    const two = h('div', { class: 'opts two' });
    const step = h('div', { class: 'stepper' });
    const sync = () => { value = have === null ? null : { have, guess }; markDirty(); };
    const paint = () => {
      two.replaceChildren(...[[true, '🙋 I have'], [false, '😇 Never']].map(([k, l]) => h('button', { class: 'opt', type: 'button', style: { justifyContent: 'center', fontSize: '1.25rem' }, 'aria-pressed': String(have === k), onclick: () => { have = k; sfx.pick(); paint(); sync(); } }, l)));
      step.replaceChildren(
        h('button', { class: 'btn', type: 'button', 'aria-label': 'One fewer', disabled: guess <= 0, onclick: () => { guess = Math.max(0, guess - 1); sfx.tap(); paint(); sync(); } }, '−'),
        h('div', { class: 'stepnum num' }, String(guess)),
        h('button', { class: 'btn', type: 'button', 'aria-label': 'One more', disabled: guess >= max, onclick: () => { guess = Math.min(max, guess + 1); sfx.tap(); paint(); sync(); } }, '+'));
    };
    paint();
    body.push(h('p', { class: 'eyebrow' }, 'Your secret answer'), two, h('p', { class: 'eyebrow' }, `How many of the other ${max} have done it?`), step);
  } else if (r.type === 'ttl') {
    const claims = h('div', { class: 'claims' });
    const paint = () => claims.replaceChildren(...r.statements.map((s, i) => h('button', { class: 'opt', type: 'button', 'aria-pressed': String(value === i), onclick: () => { value = i; sfx.pick(); paint(); markDirty(); } }, h('span', { class: 'k' }, i + 1), s)));
    paint(); body.push(h('p', { class: 'eyebrow' }, 'Which one is the lie?'), claims);
  } else if (r.type === 'liar') {
    body.push(h('div', { class: 'quote' }, q.options[r.claim] || '…'));
    const two = h('div', { class: 'opts two' });
    const paint = () => two.replaceChildren(...[['truth', '😇 Truth'], ['lie', '🤥 Lie']].map(([k, l]) => h('button', { class: 'opt', type: 'button', style: { justifyContent: 'center', fontSize: '1.3rem' }, 'aria-pressed': String(value === k), onclick: () => { value = k; sfx.pick(); paint(); markDirty(); } }, l)));
    paint(); body.push(h('p', { class: 'eyebrow' }, 'Do you believe it?'), two);
  } else {
    input = questionInput({ ...q, text: q.text }, { value, hint: r.hint, onChange: (v) => { value = v; markDirty(); }, onCommit: undefined });
    body.push(input.el);
  }

  // wagers and power-ups for guess rounds
  let wagerBox = null, powerBox = null;
  const paintBets = (g2) => {
    if (!isGuess) return;
    const pu = g2.pu || { double: 0, shield: 0, peek: 0 };
    wagerBox.replaceChildren(...WAGERS.map(([w, l, s]) => h('button', { type: 'button', 'aria-pressed': String(wager === w), onclick: () => { wager = w; sfx.tap(); paintBets(A.st.game); markDirty(); } }, l, h('small', {}, s))));
    const canPeek = !q.pair && r.type !== 'likely' && !(A.st.game.round.hint) && pu.peek > 0;
    powerBox.replaceChildren(
      h('button', { class: 'power', type: 'button', disabled: pu.double < 1, 'aria-pressed': String(pw.has('double')), title: 'Doubles your points if you score', onclick: () => { pw.has('double') ? pw.delete('double') : pw.add('double'); sfx.tap(); paintBets(A.st.game); markDirty(); } }, '✨ Double', h('b', {}, pu.double)),
      h('button', { class: 'power', type: 'button', disabled: pu.shield < 1, 'aria-pressed': String(pw.has('shield')), title: 'Cancels a loss. Only used up if it saves you', onclick: () => { pw.has('shield') ? pw.delete('shield') : pw.add('shield'); sfx.tap(); paintBets(A.st.game); markDirty(); } }, '🛡️ Shield', h('b', {}, pu.shield)),
      h('button', { class: 'power', type: 'button', disabled: !canPeek, title: q.pair ? 'No hints on two-choice questions' : r.type === 'likely' ? 'No hints in this round' : 'Get a hint', onclick: () => { send({ t: 'game.peek' }); sfx.whoosh(); } }, '👁️ Peek', h('b', {}, pu.peek)));
  };
  if (isGuess) {
    wagerBox = h('div', { class: 'wager' });
    powerBox = h('div', { class: 'powers' });
    body.push(h('div', { class: 'stack', style: { gap: '8px' } }, h('p', { class: 'eyebrow' }, 'How sure are you?'), wagerBox, h('div', { class: 'row wrap-r' }, powerBox)));
    paintBets(g);
  }
  refreshBtn();
  if (didLock) lockBtn.textContent = 'Locked in ✓ (tap to change)';

  function doLock(auto) {
    if (value == null) return;
    const msg = { t: 'game.submit', value, wager, pw: [...pw] };
    send(msg);
    didLock = true; autoSent = true;
    lockBtn.textContent = 'Locked in ✓ (tap to change)';
    if (!auto) { sfx.lock(); buzz(20); }
  }
  paintLocked(g, r);
  const wrap = h('div', { class: 'wrap' }, ...head, title, ...body, lockBtn, locked);
  return {
    nodes: [wrap],
    update(s2, g2, r2) {
      paintLocked(g2, r2);
      if (input && r2.hint) input.setHint(r2.hint);
      if (isGuess) paintBets(g2);
    },
    tick(left, s) {
      if (s > 0 && s <= 5) sfx.tick();
      if (left < 900 && value != null && !autoSent) doLock(true); // auto lock a chosen answer when time is nearly up
    },
  };
}

/* ---------- reveal ---------- */
function revealView(st, g, r, o) {
  const rv = r.reveal;
  const q = r.q;
  const wrap = h('div', { class: 'wrap' });
  const iAm = meId();
  const myRow = rv.rows.find((x) => x.id === iAm);
  setTimeout(() => sfx.reveal(), 50);
  if (myRow && !o.watch) setTimeout(() => { if ((myRow.points || 0) > 0) sfx.good(); else if ((myRow.points || 0) < 0) sfx.bad(); if ((myRow.points || 0) >= 300) confetti(70); }, 900);

  if (rv.skipped) {
    wrap.append(h('div', { class: 'card waitbox' }, h('div', { style: { fontSize: '3rem' } }, '💤'), h('h2', {}, rv.line)));
    return { nodes: [wrap], update() {} };
  }

  // truth card
  let truth;
  const t = rv.truth;
  if (r.type === 'whosaid') {
    truth = h('div', { class: 'card sun truthcard' }, h('p', { class: 'eyebrow' }, 'It was'), avatar(member(t.v), 72), h('div', { class: 'v' }, member(t.v).name), h('div', { class: 'quote', style: { transform: 'none', boxShadow: 'none', background: 'var(--card)' } }, t.text));
  } else if (r.type === 'ttl') {
    truth = h('div', { class: 'card sun truthcard', style: { alignItems: 'stretch' } }, h('p', { class: 'eyebrow center' }, 'The lie was'), ...rv.statements.map((s, i) => h('div', { class: 'opt', style: { pointerEvents: 'none', background: i === t.v ? 'var(--accent)' : 'var(--card)', color: i === t.v ? '#fff' : 'var(--ink)' } }, h('span', { class: 'k' }, i === t.v ? '🤥' : '✓'), s)));
  } else if (r.type === 'liar') {
    truth = h('div', { class: 'card ' + (rv.isLie ? 'accent' : 'mint') + ' truthcard' }, h('p', { class: 'eyebrow' }, `${member(r.spot).name} said`), h('div', { class: 'v' }, rv.claim.label), h('p', { style: { fontWeight: 800, fontSize: '1.2rem' } }, rv.isLie ? `🤥 A lie! The real answer was ${t.label}.` : '😇 The truth.'));
  } else if (r.type === 'majority') {
    const names = rv.dist;
    const max = Math.max(1, ...names.map((n) => n.length));
    truth = h('div', { class: 'card sun truthcard', style: { alignItems: 'stretch' } }, h('p', { class: 'eyebrow center' }, 'The crew picked'), h('div', { class: 'dist' }, ...q.options.map((opt, i) => h('div', { class: 'drow' + (rv.top.includes(i) ? ' top' : '') }, h('b', {}, opt), h('span', { class: 'num', style: { fontWeight: 800 } }, `${names[i].length}`), h('div', { class: 'bar' }, h('i', { style: { width: '0%' } })), names[i].length ? h('div', { class: 'muted', style: { gridColumn: '1 / 3', fontSize: '.78rem', fontWeight: 700, color: 'inherit', opacity: .75 } }, names[i].join(', ')) : null))));
    requestAnimationFrame(() => setTimeout(() => truth.querySelectorAll('.bar i').forEach((i, k) => { i.style.width = (names[k].length / max) * 100 + '%'; }), 60));
  } else if (r.type === 'likely') {
    const max = Math.max(1, ...rv.votes.map((v) => v.voters.length));
    const nm = (id) => (member(id) ? member(id).name : '?');
    truth = h('div', { class: 'card sun truthcard', style: { alignItems: 'stretch' } }, h('p', { class: 'eyebrow center' }, !rv.winners.length ? 'Nobody voted' : rv.winners.length > 1 ? 'A tie! The crowd picked' : 'The crowd picked'),
      h('div', { class: 'dist' }, ...rv.votes.map((v) => h('div', { class: 'drow' + (rv.winners.includes(v.id) ? ' top' : '') }, h('b', {}, (rv.winners.includes(v.id) ? '🏆 ' : '') + nm(v.id)), h('span', { class: 'num', style: { fontWeight: 800 } }, `${v.voters.length}`), h('div', { class: 'bar' }, h('i', { style: { width: '0%' } })), v.voters.length ? h('div', { class: 'muted', style: { gridColumn: '1 / 3', fontSize: '.78rem', fontWeight: 700, color: 'inherit', opacity: .75 } }, v.voters.map(nm).join(', ')) : null))));
    requestAnimationFrame(() => setTimeout(() => truth.querySelectorAll('.bar i').forEach((i, k) => { i.style.width = (rv.votes[k].voters.length / max) * 100 + '%'; }), 60));
  } else if (r.type === 'never') {
    const chips = (ids) => ids.length ? ids.map((id) => h('span', { class: 'chip' }, avatar(member(id), 22), member(id).name)) : [h('span', { class: 'muted', style: { fontWeight: 700 } }, 'Nobody')];
    truth = h('div', { class: 'card sun truthcard', style: { alignItems: 'stretch' } }, h('p', { class: 'eyebrow center' }, 'The confessions'),
      h('div', { class: 'confess' },
        h('div', { class: 'cbox' }, h('b', { style: { width: '100%' } }, `🙋 Have (${rv.have.length})`), ...chips(rv.have)),
        h('div', { class: 'cbox' }, h('b', { style: { width: '100%' } }, `😇 Never (${rv.never.length})`), ...chips(rv.never))));
  } else if (r.type === 'rank') {
    truth = h('div', { class: 'card sun truthcard', style: { alignItems: 'stretch' } }, h('p', { class: 'eyebrow center' }, `${member(r.spot).name}'s order`), ...t.v.map((idx, i) => h('div', { class: 'opt', style: { pointerEvents: 'none' } }, h('span', { class: 'k' }, i + 1), q.options[idx])));
  } else {
    const sp = member(r.spot);
    truth = h('div', { class: 'card sun truthcard' }, h('p', { class: 'eyebrow' }, `${sp.name} ${r.type === 'trait' ? 'rated themselves' : 'answered'}`), avatar(sp, 64), h('div', { class: 'v' }, r.type === 'mind' && q.kind === 'pick' ? t.label : `${t.v}/100`), r.type !== 'mind' || q.kind === 'slider' ? h('div', { class: 'slider-ends', style: { width: '100%' } }, h('span', {}, q.lo), h('span', {}, q.hi)) : null);
  }
  wrap.append(truth, h('div', { class: 'line' }, rv.line));

  // result rows
  const rowsBox = h('div', { class: 'stack', style: { gap: '8px' } });
  rv.rows.forEach((row, i) => {
    const m = member(row.id);
    if (!m) return;
    const pts = h('div', { class: 'pts num ' + (row.points > 0 ? 'pos' : row.points < 0 ? 'neg' : '') }, row.missed ? '–' : signed(row.points || 0));
    const tags = h('div', { class: 'tags' });
    if (row.mult > 1) tags.append(h('span', { class: 'tag' }, '×' + row.mult));
    for (const p of row.pw || []) tags.append(h('span', { class: 'tag g' }, p === 'double' ? '✨ ×2' : '🛡️ saved'));
    if (row.earned) tags.append(h('span', { class: 'tag g' }, '+' + row.earned));
    const bar = h('div', { class: 'bar' });
    const guess = row.missed ? 'No answer' : (r.type === 'trait' || (r.type === 'mind' && q.kind === 'slider')) ? `${row.label}/100` : row.label;
    rowsBox.append(h('div', { class: 'rrow' + (row.base >= 70 ? ' hit' : ''), style: { animationDelay: 0.5 + i * 0.18 + 's' } }, bar, avatar(m, 38), h('div', { class: 'who' }, h('b', {}, m.id === iAm ? m.name + ' (you)' : m.name), h('small', {}, guess)), tags, pts));
    setTimeout(() => { bar.style.width = (row.base || 0) + '%'; }, 600 + i * 180);
  });
  if (rv.spotBonus && rv.spotBonus.points) {
    const m = member(rv.spotBonus.id);
    rowsBox.append(h('div', { class: 'rrow', style: { animationDelay: 0.6 + rv.rows.length * 0.18 + 's', background: 'var(--sun)', color: '#17132B' } }, avatar(m, 38), h('div', { class: 'who' }, h('b', {}, m.name), h('small', { style: { color: 'inherit', opacity: .7 } }, r.type === 'whosaid' ? 'Bonus for fooling people' : r.type === 'ttl' || (r.type === 'liar' && rv.isLie) ? 'Bonus for fooling the room' : r.type === 'liar' ? 'Bonus for being believed' : 'Bonus for being known')), h('div', { class: 'pts num pos' }, signed(rv.spotBonus.points))));
  }
  (rv.bonuses || []).forEach((b, i) => {
    const m = member(b.id);
    if (!m) return;
    rowsBox.append(h('div', { class: 'rrow', style: { animationDelay: 0.6 + (rv.rows.length + i) * 0.18 + 's', background: 'var(--sun)', color: '#17132B' } }, avatar(m, 38), h('div', { class: 'who' }, h('b', {}, m.name), h('small', { style: { color: 'inherit', opacity: .7 } }, 'Crowned by the crowd')), h('div', { class: 'pts num pos' }, signed(b.points))));
  });
  wrap.append(rowsBox);

  // scoreboard
  const prev = {};
  for (const id of g.players) prev[id] = g.scores[id] - ((rv.rows.find((x) => x.id === id) || {}).points || 0) - (rv.spotBonus && rv.spotBonus.id === id ? rv.spotBonus.points : 0) - (((rv.bonuses || []).find((x) => x.id === id) || {}).points || 0);
  const lb = h('div', { class: 'card stack' }, h('h3', {}, 'Scoreboard'), leaderboard(g.scores, g.players, { prev }));
  if (!o.tv) wrap.append(lb);
  const amHost = isHost() && !o.watch;
  if (amHost) wrap.append(h('button', { class: 'btn primary big block', type: 'button', onclick: () => send({ t: 'game.skip' }) }, r.idx + 1 >= g.total ? 'See the results →' : 'Next round →'),
    h('button', { class: 'linkbtn', type: 'button', style: { alignSelf: 'center' }, onclick: () => { if (confirm('End the game now and show results?')) send({ t: 'game.end' }); } }, 'End game early'));
  else if (!o.tv) wrap.append(h('p', { class: 'center muted', style: { fontWeight: 700 } }, r.idx + 1 >= g.total ? 'Final results coming up…' : 'Next round starts in a moment…'));
  if (!o.tv) wrap.append(reactionBar());
  return { nodes: [wrap], update() {} };
}

// Reusable pieces: answer inputs, leaderboards, the blind-spot map and the self-image gap.
import { h, avatar, sfx, buzz, signed, fmtPts } from './ui.js';
import { A, member, meId } from './core.js';

const KEYS = 'ABCDEFGH';

// ---------- answer input for every question kind ----------
export function questionInput(q, o = {}) {
  const root = h('div', { class: 'qi stack' });
  let value = o.value === undefined ? null : o.value;
  let hint = o.hint || null;
  let disabled = !!o.disabled;
  const change = (v) => { value = v; o.onChange && o.onChange(v); };

  if (q.kind === 'pick') {
    const box = h('div', { class: 'opts' + (q.options.length === 2 ? ' two' : '') });
    const btns = q.options.map((t, i) => {
      const b = h('button', { class: 'opt', type: 'button', onclick: () => {
        if (disabled) return;
        sfx.pick(); buzz();
        change(i); paint();
        if (o.onCommit) o.onCommit(i);
      } }, h('span', { class: 'k' }, KEYS[i]), h('span', {}, t));
      box.append(b);
      return b;
    });
    const paint = () => btns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(value === i));
      b.classList.toggle('elim', !!(hint && hint.kind === 'elim' && hint.idx === i));
      b.disabled = disabled;
    });
    paint();
    root.append(box);
    return { el: root, get: () => value, set(v) { value = v; paint(); }, setHint(x) { hint = x; paint(); }, setDisabled(d) { disabled = d; paint(); } };
  }

  if (q.kind === 'rank') {
    let order = Array.isArray(value) ? value.slice() : [];
    const box = h('div', { class: 'opts' });
    const btns = q.options.map((t, i) => {
      const n = h('span', { class: 'n' });
      const b = h('button', { class: 'opt', type: 'button', onclick: () => {
        if (disabled || order.includes(i)) return;
        sfx.pick(); buzz();
        order.push(i); paint();
        const full = order.length === q.options.length;
        change(full ? order.slice() : null);
        if (full && o.onCommit) o.onCommit(order.slice());
      } }, h('span', { class: 'k' }, '·'), h('span', {}, t), n);
      box.append(b);
      return { b, n };
    });
    const reset = h('button', { class: 'linkbtn', type: 'button', onclick: () => { order = []; paint(); change(null); } }, 'Start over');
    const help = h('p', { class: 'muted', style: { fontWeight: 700, fontSize: '.9rem' } }, 'Tap them in order, best first.');
    function paint() {
      btns.forEach(({ b, n }, i) => {
        const pos = order.indexOf(i);
        b.setAttribute('aria-pressed', String(pos >= 0));
        n.textContent = pos >= 0 ? '#' + (pos + 1) : '';
        n.style.display = pos >= 0 ? '' : 'none';
        b.querySelector('.k').textContent = pos >= 0 ? pos + 1 : '·';
        b.classList.toggle('hintfirst', !!(hint && hint.kind === 'first' && hint.idx === i));
        b.disabled = disabled;
      });
      reset.style.visibility = order.length ? 'visible' : 'hidden';
    }
    paint();
    root.append(help, box, h('div', { style: { textAlign: 'right' } }, reset));
    return { el: root, get: () => (order.length === q.options.length ? order.slice() : null), set(v) { order = Array.isArray(v) ? v.slice() : []; paint(); }, setHint(x) { hint = x; paint(); }, setDisabled(d) { disabled = d; paint(); } };
  }

  if (q.kind === 'slider') {
    if (typeof value !== 'number') value = 50;
    const val = h('div', { class: 'sval num' }, String(value));
    const input = h('input', { type: 'range', min: 0, max: 100, step: 1, value, class: 'ic', 'aria-label': q.text || 'Value' });
    const band = h('div', { class: 'hintband' });
    const paint = () => {
      input.style.setProperty('--p', value + '%');
      val.textContent = String(value);
      band.replaceChildren();
      if (hint && hint.kind === 'range') band.append(h('i', { style: { left: hint.lo + '%', width: hint.hi - hint.lo + '%' } }));
      input.disabled = disabled;
    };
    input.addEventListener('input', () => { value = Number(input.value); paint(); change(value); if (value % 10 === 0) buzz(4); });
    input.addEventListener('change', () => { if (o.onCommit && o.commitOnRelease) o.onCommit(value); });
    paint();
    root.append(h('div', { class: 'slider-wrap' }, val, input, band, h('div', { class: 'slider-ends' }, h('span', {}, q.lo), h('span', {}, q.hi))));
    return { el: root, get: () => value, set(v) { value = Number(v); input.value = value; paint(); }, setHint(x) { hint = x; paint(); }, setDisabled(d) { disabled = d; paint(); } };
  }

  // free text
  const ta = h('textarea', { class: 'input', maxlength: 140, placeholder: o.placeholder || 'Type your answer', rows: 3, 'aria-label': q.text || 'Answer' });
  ta.value = typeof value === 'string' ? value : '';
  const count = h('div', { class: 'muted', style: { textAlign: 'right', fontSize: '.8rem', fontWeight: 700 } }, `${ta.value.length}/140`);
  ta.addEventListener('input', () => { value = ta.value; count.textContent = `${ta.value.length}/140`; change(value); });
  root.append(ta, count);
  return { el: root, get: () => (value || '').trim() || null, set(v) { ta.value = v || ''; value = ta.value; }, setHint() {}, setDisabled(d) { disabled = d; ta.disabled = d; } };
}

// Human-readable form of a stored answer.
export function describeAnswer(q, v) {
  if (v == null) return '';
  if (q.kind === 'pick') return q.options[v];
  if (q.kind === 'rank') return v.map((i) => q.options[i]).join(' › ');
  if (q.kind === 'slider') return `${v}/100 (${q.lo} to ${q.hi})`;
  return String(v);
}

// ---------- leaderboard rows ----------
export function leaderboard(scores, ids, opts = {}) {
  const sorted = ids.slice().sort((a, b) => scores[b] - scores[a]);
  const box = h('div', { class: 'minilb' });
  const prev = opts.prev || {};
  sorted.forEach((id, i) => {
    const m = member(id);
    if (!m) return;
    const d = prev[id] !== undefined ? scores[id] - prev[id] : 0;
    box.append(h('div', { class: 'lbrow' + (id === meId() ? ' me' : '') },
      h('span', { class: 'pos num' }, i + 1), avatar(m, 30), h('b', {}, m.name),
      d ? h('span', { class: 'chip ' + (d > 0 ? 'mint' : 'accent'), style: { fontSize: '.72rem' } }, signed(d)) : null,
      h('span', { class: 'num', style: { fontWeight: 800 } }, fmtPts(scores[id]))));
  });
  return box;
}

// ---------- blind-spot map ----------
export function heatmap(crew, ids) {
  const players = ids.filter((id) => member(id));
  const n = players.length;
  if (n < 2) return h('p', { class: 'muted' }, 'Play a few rounds to fill this in.');
  const grid = h('div', { class: 'heat', style: { gridTemplateColumns: `48px repeat(${n}, minmax(40px, 1fr))` } });
  grid.append(h('div', {}));
  for (const s of players) grid.append(h('div', { class: 'h', title: member(s).name }, avatar(member(s), 32)));
  for (const g of players) {
    grid.append(h('div', { class: 'h', title: member(g).name }, avatar(member(g), 32)));
    for (const s of players) {
      const c = g === s ? null : crew.matrix[g] && crew.matrix[g][s];
      if (g === s) grid.append(h('div', { class: 'c empty' }, '·'));
      else if (!c) grid.append(h('div', { class: 'c empty' }, '?'));
      else grid.append(h('div', { class: 'c num', title: `${member(g).name} reading ${member(s).name}: ${c.avg}% over ${c.n} guesses`, style: { background: `color-mix(in srgb, var(--mint) ${c.avg}%, var(--card))`, color: c.avg > 55 ? '#17132B' : 'var(--ink)' } }, String(c.avg)));
    }
  }
  return grid;
}

export function mapInsights(crew, ids) {
  const out = [];
  const pairs = [];
  for (const g of ids) for (const s of ids) {
    const c = g !== s && crew.matrix[g] && crew.matrix[g][s];
    if (c && c.n >= 2) pairs.push({ g, s, avg: c.avg, n: c.n });
  }
  if (!pairs.length) return out;
  pairs.sort((a, b) => b.avg - a.avg);
  const best = pairs[0], worst = pairs[pairs.length - 1];
  out.push(`🤝 ${member(best.g).name} reads ${member(best.s).name} best (${best.avg}%).`);
  if (worst !== best) out.push(`🙈 ${member(worst.g).name} struggles most with ${member(worst.s).name} (${worst.avg}%).`);
  const read = {};
  for (const p of pairs) { (read[p.s] = read[p.s] || []).push(p.avg); }
  const rs = Object.entries(read).map(([id, a]) => ({ id, avg: Math.round(a.reduce((x, y) => x + y, 0) / a.length) })).sort((a, b) => b.avg - a.avg);
  if (rs.length > 1) {
    out.push(`📖 ${member(rs[0].id).name} is the easiest to read (${rs[0].avg}%).`);
    out.push(`🌫️ ${member(rs[rs.length - 1].id).name} is the hardest to read (${rs[rs.length - 1].avg}%).`);
  }
  return out;
}

// ---------- self-image gap ----------
export function gapView(crew, id) {
  const rows = (crew.gap && crew.gap[id]) || [];
  const m = member(id);
  if (!rows.length) return h('p', { class: 'muted' }, 'Nothing here yet. Fill in the Self-portrait on the Me tab, then play Trait Check rounds.');
  const box = h('div', { class: 'stack', style: { gap: '18px' } });
  for (const r of rows) {
    const t = A.bank.traits.find((x) => x.k === r.k);
    let verdict = 'Waiting for the crew to rate this one.';
    if (r.self != null && r.others != null) {
      const d = r.self - r.others;
      if (Math.abs(d) < 12) verdict = 'Spot on. The crew sees it the same way.';
      else if (d > 0) verdict = `${m.name} thinks they're more ${t.name.toLowerCase()} than the crew does (${d} points).`;
      else verdict = `The crew finds ${m.name} more ${t.name.toLowerCase()} than they admit (${-d} points).`;
    }
    box.append(h('div', { class: 'traitrow' },
      h('div', { class: 't' }, h('span', {}, `${t.emoji} ${t.name}`), h('span', { class: 'muted', style: { fontSize: '.8rem' } }, `${t.lo} ↔ ${t.hi}`)),
      h('div', { class: 'gapbar', style: { marginTop: '8px' } },
        r.self != null ? h('i', { class: 'self', title: 'Self', style: { left: r.self + '%' } }) : null,
        r.others != null ? h('i', { class: 'oth', title: 'Crew', style: { left: r.others + '%' } }) : null),
      h('div', { class: 'muted', style: { fontSize: '.85rem', fontWeight: 700 } }, verdict)));
  }
  box.append(h('div', { class: 'row', style: { fontSize: '.8rem', fontWeight: 800 } }, h('span', { class: 'chip sun' }, 'Self'), h('span', { class: 'chip grape' }, 'Crew average')));
  return box;
}

export function playerChip(id, extra) {
  const m = member(id);
  return h('span', { class: 'row', style: { gap: '6px', display: 'inline-flex' } }, m ? avatar(m, 24) : null, h('b', {}, m ? m.name : '?'), extra || null);
}

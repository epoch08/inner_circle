// Small UI toolkit: element builder, avatars, sound, toasts, confetti, timers.

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  append(el, kids);
  return el;
}
export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function clear(el) { el.replaceChildren(); return el; }
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- avatars ----------
export const COLORS = ['#FF4F6D', '#FFC933', '#1FD1A6', '#4D8DFF', '#8A5CFF', '#FF8A3D', '#2BB8FF', '#E24BD8', '#8BD13A', '#FF7EB0', '#13BFB0', '#B58CFF'];
function hash(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
const INK = '#17132B';
export function avatarSVG(seed, colorIdx) {
  const hs = hash(String(seed));
  const pick = (n, shift) => (hs >>> shift) % n;
  const bg = COLORS[colorIdx % COLORS.length];
  const shape = pick(3, 0);
  const eyes = pick(5, 3), mouth = pick(5, 7), extra = pick(4, 11);
  let body;
  if (shape === 0) body = `<circle cx="32" cy="33" r="27" fill="${bg}" stroke="${INK}" stroke-width="3"/>`;
  else if (shape === 1) body = `<rect x="6" y="7" width="52" height="52" rx="19" fill="${bg}" stroke="${INK}" stroke-width="3"/>`;
  else body = `<path d="M32 5c13 0 25 8 26 24 1 17-11 29-27 29C16 58 5 46 6 31 7 15 19 5 32 5z" fill="${bg}" stroke="${INK}" stroke-width="3"/>`;
  const E = [
    `<circle cx="22" cy="29" r="3.4" fill="${INK}"/><circle cx="42" cy="29" r="3.4" fill="${INK}"/>`,
    `<circle cx="22" cy="29" r="6.5" fill="#fff" stroke="${INK}" stroke-width="2"/><circle cx="23" cy="30" r="3" fill="${INK}"/><circle cx="42" cy="29" r="6.5" fill="#fff" stroke="${INK}" stroke-width="2"/><circle cx="41" cy="30" r="3" fill="${INK}"/>`,
    `<path d="M16 30q6 5 12 0M36 30q6 5 12 0" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    `<circle cx="22" cy="29" r="3.4" fill="${INK}"/><path d="M36 30q6-6 12 0" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    `<path d="M16 31q6-7 12 0M36 31q6-7 12 0" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  ][eyes];
  const M = [
    `<path d="M22 41q10 9 20 0" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    `<path d="M20 40h24q-2 12-12 12T20 40z" fill="#fff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`,
    `<ellipse cx="32" cy="45" rx="5" ry="6" fill="${INK}"/>`,
    `<path d="M23 45h18" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
    `<path d="M22 41q10 9 20 0z" fill="#fff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M29 46q3 7 6 0z" fill="#FF6B8A" stroke="${INK}" stroke-width="2"/>`,
  ][mouth];
  const X = [
    '',
    `<circle cx="14" cy="40" r="4.5" fill="#FF6B8A" opacity=".55"/><circle cx="50" cy="40" r="4.5" fill="#FF6B8A" opacity=".55"/>`,
    `<g fill="none" stroke="${INK}" stroke-width="2.5"><circle cx="22" cy="29" r="8.5"/><circle cx="42" cy="29" r="8.5"/><path d="M30.5 29h3"/></g>`,
    `<path d="M26 8q-2-7 6-6 6 1 4 6" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  ][extra];
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${body}${E}${M}${X}</svg>`;
}
export function avatar(m, size = 44, cls = '') {
  const seed = m ? m.id || m.name : 'x';
  const el = h('span', { class: 'avatar ' + cls, style: { width: size + 'px', height: size + 'px' } });
  el.innerHTML = avatarSVG(seed, m ? m.color || 0 : 0);
  return el;
}

// ---------- sound ----------
let actx = null;
let muted = false;
try { muted = localStorage.getItem('ic.mute') === '1'; } catch (e) { /* storage blocked */ }
export const sound = {
  get muted() { return muted; },
  toggle() { muted = !muted; try { localStorage.setItem('ic.mute', muted ? '1' : '0'); } catch (e) { /* ignore */ } return muted; },
};
function ctx() {
  if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; actx = new C(); }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function tone(freq, dur, type = 'sine', vol = 0.1, delay = 0, slideTo = null) {
  if (muted) return;
  const c = ctx(); if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.03);
}
export const sfx = {
  tap() { tone(560, 0.06, 'triangle', 0.08); },
  pick() { tone(420, 0.07, 'triangle', 0.09); tone(630, 0.09, 'triangle', 0.08, 0.05); },
  lock() { tone(330, 0.08, 'square', 0.05); tone(495, 0.08, 'square', 0.05, 0.07); tone(660, 0.16, 'square', 0.05, 0.14); },
  tick() { tone(900, 0.04, 'square', 0.035); },
  whoosh() { tone(180, 0.35, 'sawtooth', 0.04, 0, 900); },
  intro() { tone(262, 0.12, 'triangle', 0.1); tone(392, 0.12, 'triangle', 0.1, 0.1); tone(523, 0.28, 'triangle', 0.1, 0.2); },
  good() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.14, 'triangle', 0.09, i * 0.07)); },
  bad() { tone(220, 0.25, 'sawtooth', 0.07, 0, 110); },
  reveal() { tone(196, 0.1, 'triangle', 0.1); tone(294, 0.1, 'triangle', 0.1, 0.09); tone(392, 0.28, 'triangle', 0.1, 0.18); },
  fanfare() { [392, 392, 392, 523, 659, 523, 659, 784].forEach((f, i) => tone(f, i > 4 ? 0.3 : 0.16, 'square', 0.06, i * 0.13)); },
  join() { tone(660, 0.08, 'sine', 0.08); tone(880, 0.12, 'sine', 0.08, 0.07); },
};
document.addEventListener('pointerdown', () => { if (!muted) ctx(); }, { once: true });

export function buzz(ms = 12) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* ignore */ } }

// ---------- toast ----------
let toastBox = null;
export function toast(msg, kind = '') {
  if (!toastBox) { toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(toastBox); }
  const t = h('div', { class: 'toast ' + kind }, msg);
  toastBox.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 3200);
}

// ---------- confetti ----------
const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export function confetti(count = 140) {
  if (reduceMotion()) return;
  const cv = h('canvas', { class: 'confetti' });
  cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio;
  document.body.append(cv);
  const g = cv.getContext('2d');
  const P = Array.from({ length: count }, () => ({
    x: Math.random() * cv.width, y: -20 * devicePixelRatio - Math.random() * cv.height * 0.4,
    vx: (Math.random() - 0.5) * 6 * devicePixelRatio, vy: (2 + Math.random() * 5) * devicePixelRatio,
    s: (6 + Math.random() * 8) * devicePixelRatio, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
    c: COLORS[Math.floor(Math.random() * COLORS.length)],
  }));
  let frames = 0;
  (function step() {
    g.clearRect(0, 0, cv.width, cv.height);
    for (const p of P) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.06 * devicePixelRatio; p.r += p.vr;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.6); g.restore();
    }
    if (++frames < 220) requestAnimationFrame(step); else cv.remove();
  })();
}

// ---------- shared ticker (countdown bars) ----------
const tickers = new Set();
let tickHandle = null;
export function addTicker(fn) {
  tickers.add(fn);
  if (!tickHandle) tickHandle = setInterval(() => { for (const f of [...tickers]) f(); }, 150);
  fn();
  return () => { tickers.delete(fn); if (!tickers.size && tickHandle) { clearInterval(tickHandle); tickHandle = null; } };
}

// count-up animation for numbers
export function countUp(el, from, to, ms = 700) {
  if (reduceMotion() || from === to) { el.textContent = fmtPts(to); return; }
  const t0 = performance.now();
  (function f(t) {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmtPts(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(f);
  })(t0);
}
export const fmtPts = (n) => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');
export const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US');
export function ago(ts) {
  const d = (Date.now() - ts) / 86400000;
  if (d < 1) return 'today';
  if (d < 2) return 'yesterday';
  if (d < 30) return Math.floor(d) + ' days ago';
  if (d < 60) return 'a month ago';
  return Math.floor(d / 30) + ' months ago';
}

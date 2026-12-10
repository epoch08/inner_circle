'use strict';
// Storage for rooms (crew stats, profiles, history).
//  - Always keeps rooms in memory.
//  - Saves to a local JSON file (fine on your own computer or a host with a disk).
//  - If UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set, also saves each room to a free
//    Upstash Redis database, so data survives free hosts that wipe their disk when they sleep.
// Players' own browsers also keep a copy of their profile and re-upload it if the server forgot it.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'store.json');
const MAX_ROOMS = 3000;
const PRUNE_DAYS = 150;
const REMOTE_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const REMOTE_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const TTL_SECONDS = PRUNE_DAYS * 86400;

class Store {
  constructor() {
    this.rooms = new Map();
    this.dirty = new Set();
    this.timer = null;
    this.remote = !!(REMOTE_URL && REMOTE_TOKEN);
    this.load();
    console.log(this.remote ? '[store] remote persistence is ON (Upstash)' : '[store] remote persistence is off, using the local file only');
  }

  load() {
    try {
      const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      for (const R of Object.values(data.rooms || {})) this.rooms.set(R.code, R);
      console.log(`[store] loaded ${this.rooms.size} rooms from disk`);
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn('[store] could not read store:', e.message);
    }
  }

  async cmd(args) {
    const res = await fetch(REMOTE_URL, { method: 'POST', headers: { Authorization: `Bearer ${REMOTE_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const j = await res.json();
    if (j.error) throw new Error(j.error);
    return j.result;
  }

  get(code) { return this.rooms.get(code) || null; }

  // Make sure a room is in memory, loading it from the remote store when needed.
  async ensure(code) {
    if (this.rooms.has(code)) return this.rooms.get(code);
    if (!this.remote) return null;
    try {
      const v = await this.cmd(['GET', 'ic:room:' + code]);
      if (v) { const R = JSON.parse(v); this.rooms.set(code, R); return R; }
    } catch (e) { console.warn('[store] remote read failed:', e.message); }
    return null;
  }

  put(R) { this.rooms.set(R.code, R); this.touch(R); }

  touch(R) {
    R.last = Date.now();
    this.dirty.add(R.code);
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 3000);
  }

  prune() {
    const cutoff = Date.now() - PRUNE_DAYS * 86400000;
    for (const [code, R] of this.rooms) if ((R.last || 0) < cutoff) this.rooms.delete(code);
    if (this.rooms.size > MAX_ROOMS) {
      const sorted = [...this.rooms.values()].sort((a, b) => (a.last || 0) - (b.last || 0));
      for (const R of sorted.slice(0, this.rooms.size - MAX_ROOMS)) this.rooms.delete(R.code);
    }
  }

  flush() {
    try {
      this.prune();
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, rooms: Object.fromEntries(this.rooms) }));
      fs.renameSync(tmp, FILE);
    } catch (e) {
      console.warn('[store] could not save to disk:', e.message);
    }
    if (this.remote && this.dirty.size) {
      const codes = [...this.dirty]; this.dirty.clear();
      for (const code of codes) {
        const R = this.rooms.get(code);
        if (!R) continue;
        this.cmd(['SET', 'ic:room:' + code, JSON.stringify(R), 'EX', String(TTL_SECONDS)]).catch((e) => { console.warn('[store] remote save failed:', e.message); this.dirty.add(code); });
      }
    } else this.dirty.clear();
  }

  // Used on shutdown: write everything, and wait for the remote saves to finish.
  async flushAndWait() {
    this.flush();
    if (!this.remote) return;
    await Promise.allSettled([...this.rooms.values()].filter((R) => Date.now() - (R.last || 0) < 60000).map((R) => this.cmd(['SET', 'ic:room:' + R.code, JSON.stringify(R), 'EX', String(TTL_SECONDS)])));
  }
}

module.exports = { Store };

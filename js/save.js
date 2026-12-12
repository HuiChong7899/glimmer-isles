// Local progress storage. Works without storage (private mode, sandboxed frames): progress just isn't kept.
const KEY = 'glimmer-isles-save-v1';

export const DEFAULT_SETTINGS = {
  music: 0.55, sfx: 0.8, muted: false,
  camSens: 1, camDist: 1, invertY: false, autoCam: true,
  stickSens: 1, touchControls: 'auto', quality: 'auto', buttonScale: 1,
};

export class Save {
  constructor() {
    this.data = { version: 1, levels: {}, settings: { ...DEFAULT_SETTINGS } };
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        this.data = { ...this.data, ...d, settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) } };
      }
      this.ok = true;
    } catch (_) { this.ok = false; }
  }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (_) {} }
  get settings() { return this.data.settings; }
  level(id) { return this.data.levels[id] || { done: false, best: 0, bestTime: 0, shards: [], glimmers: 0 }; }
  isUnlocked(id) { return id === '1-1' || !!this.data.levels[id]?.unlocked; }
  hasProgress() { return Object.keys(this.data.levels).length > 0; }
  recordLevel(id, r) {
    const cur = this.level(id);
    const next = {
      ...cur, done: true,
      best: Math.max(cur.best || 0, r.score),
      bestTime: cur.bestTime ? Math.min(cur.bestTime, r.time) : r.time,
      glimmers: Math.max(cur.glimmers || 0, r.glimmers),
      shards: [...new Set([...(cur.shards || []), ...r.shards])],
    };
    const newBest = r.score > (cur.best || 0);
    this.data.levels[id] = next;
    if (r.unlock) this.data.levels[r.unlock] = { ...this.level(r.unlock), unlocked: true };
    this.write();
    return { newBest, record: next };
  }
  reset() { this.data.levels = {}; this.write(); }
}

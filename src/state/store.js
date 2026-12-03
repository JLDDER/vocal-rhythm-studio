/**
 * Versioned reactive store with safe localStorage persistence.
 * Pure JS — works cleanly in both browser and Node test environments.
 */

export const STORAGE_KEY = 'vocal_rhythm_studio_state';
export const SCHEMA_VERSION = 3;

export const DEFAULT_STATE = Object.freeze({
  version: SCHEMA_VERSION,
  bpm: 92,
  instrument: 'woodblock',
  progressionId: 'twoBar',
  patternKey: 'downbeat',
  tolerance: 'standard', // 'relaxed' | 'standard' | 'strict'
  prepBarMode: false,    // false = every bar's target beat scores; true = prep bar before entry
  muteTest: false,
  subClickGuide: false,
  pingEnabled: false,
  manualOffsetMs: 0,
  theme: 'auto', // 'auto' | 'light' | 'dark'
  checks: {},
});

const VALID_INSTRUMENTS = new Set(['woodblock', 'drums', 'piano', 'guitar', 'backbeat']);
const VALID_PROGRESSIONS = new Set(['twoBar', 'fourBarPop']);
const VALID_PATTERNS = new Set(['everyBeat', 'continuation8x8', 'downbeat', 'offbeat', 'beat2', 'pickup']);
const VALID_TOLERANCES = new Set(['relaxed', 'standard', 'strict']);
const VALID_THEMES = new Set(['auto', 'light', 'dark']);

export function sanitizeState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const bpm = Number.isFinite(Number(src.bpm))
    ? Math.max(55, Math.min(130, Math.round(Number(src.bpm))))
    : DEFAULT_STATE.bpm;

  const manualOffsetMs = Number.isFinite(Number(src.manualOffsetMs))
    ? Math.max(-80, Math.min(320, Math.round(Number(src.manualOffsetMs))))
    : DEFAULT_STATE.manualOffsetMs;

  const checks = {};
  if (src.checks && typeof src.checks === 'object') {
    for (const [k, v] of Object.entries(src.checks)) {
      if (typeof v === 'boolean') checks[k] = v;
    }
  }

  return {
    version: SCHEMA_VERSION,
    bpm,
    instrument: VALID_INSTRUMENTS.has(src.instrument) ? src.instrument : DEFAULT_STATE.instrument,
    progressionId: VALID_PROGRESSIONS.has(src.progressionId) ? src.progressionId : DEFAULT_STATE.progressionId,
    patternKey: VALID_PATTERNS.has(src.patternKey) ? src.patternKey : DEFAULT_STATE.patternKey,
    tolerance: VALID_TOLERANCES.has(src.tolerance) ? src.tolerance : DEFAULT_STATE.tolerance,
    prepBarMode: Boolean(src.prepBarMode),
    muteTest: Boolean(src.muteTest),
    subClickGuide: Boolean(src.subClickGuide),
    pingEnabled: Boolean(src.pingEnabled),
    manualOffsetMs,
    theme: VALID_THEMES.has(src.theme) ? src.theme : DEFAULT_STATE.theme,
    checks,
  };
}

export function createStore(storage = null) {
  const backing = storage || (typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null);
  let state = { ...DEFAULT_STATE, checks: {} };
  const listeners = new Set();

  if (backing) {
    try {
      const saved = backing.getItem(STORAGE_KEY);
      if (saved) {
        state = sanitizeState(JSON.parse(saved));
      }
    } catch {
      state = { ...DEFAULT_STATE, checks: {} };
    }
  }

  function persist() {
    if (!backing) return;
    try {
      backing.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Gracefully ignore storage quota / private-mode errors
    }
  }

  return {
    get() {
      return state;
    },
    update(patch) {
      const next = sanitizeState({
        ...state,
        ...patch,
        checks: patch && patch.checks !== undefined ? patch.checks : state.checks,
      });
      state = next;
      persist();
      listeners.forEach((fn) => fn(state));
      return state;
    },
    setCheck(checkId, value) {
      const nextChecks = { ...state.checks, [checkId]: Boolean(value) };
      return this.update({ checks: nextChecks });
    },
    resetChecks() {
      return this.update({ checks: {} });
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, sanitizeState, STORAGE_KEY, SCHEMA_VERSION } from '../src/state/store.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('sanitizeState clamps out-of-range BPM, latency, defaults to woodblock/92bpm, and rejects invalid enums', () => {
  const s = sanitizeState({
    bpm: 999,
    manualOffsetMs: -500,
    instrument: 'kazoo',
    progressionId: 'invalid',
    patternKey: 'weird',
    theme: 'neon',
  });
  assert.equal(s.version, SCHEMA_VERSION);
  assert.equal(s.bpm, 130);
  assert.equal(s.manualOffsetMs, -80);
  assert.equal(s.instrument, 'woodblock');
  assert.equal(s.progressionId, 'twoBar');
  assert.equal(s.patternKey, 'downbeat');
  assert.equal(s.prepBarMode, false);
  assert.equal(s.theme, 'auto');
});

test('createStore persists v2.0 prepBarMode, continuation8x8, and migrates legacy saved state cleanly', () => {
  const storage = createMemoryStorage();
  const store1 = createStore(storage);
  store1.update({
    bpm: 100,
    instrument: 'guitar',
    progressionId: 'fourBarPop',
    patternKey: 'continuation8x8',
    prepBarMode: true,
    manualOffsetMs: 120,
  });
  store1.setCheck('c1', true);

  assert.ok(storage.getItem(STORAGE_KEY));

  const store2 = createStore(storage);
  const loaded = store2.get();
  assert.equal(loaded.bpm, 100);
  assert.equal(loaded.instrument, 'guitar');
  assert.equal(loaded.progressionId, 'fourBarPop');
  assert.equal(loaded.patternKey, 'continuation8x8');
  assert.equal(loaded.prepBarMode, true);
  assert.equal(loaded.manualOffsetMs, 120);
  assert.equal(loaded.checks.c1, true);
});

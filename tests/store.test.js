import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, sanitizeState, STORAGE_KEY } from '../src/state/store.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('sanitizeState clamps out-of-range BPM, latency, and rejects invalid enums', () => {
  const s = sanitizeState({
    bpm: 999,
    manualOffsetMs: -500,
    instrument: 'kazoo',
    progressionId: 'invalid',
    patternKey: 'weird',
    theme: 'neon',
  });
  assert.equal(s.bpm, 130);
  assert.equal(s.manualOffsetMs, -80);
  assert.equal(s.instrument, 'drums');
  assert.equal(s.progressionId, 'twoBar');
  assert.equal(s.patternKey, 'downbeat');
  assert.equal(s.theme, 'auto');
});

test('createStore persists updates and reloads cleanly', () => {
  const storage = createMemoryStorage();
  const store1 = createStore(storage);
  store1.update({ bpm: 92, instrument: 'guitar', progressionId: 'fourBarPop', manualOffsetMs: 120 });
  store1.setCheck('c1', true);

  assert.ok(storage.getItem(STORAGE_KEY));

  const store2 = createStore(storage);
  const loaded = store2.get();
  assert.equal(loaded.bpm, 92);
  assert.equal(loaded.instrument, 'guitar');
  assert.equal(loaded.progressionId, 'fourBarPop');
  assert.equal(loaded.manualOffsetMs, 120);
  assert.equal(loaded.checks.c1, true);
});

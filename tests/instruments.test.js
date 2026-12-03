import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/audio/engine.js';
import { listInstruments, getInstrument } from '../src/audio/instruments/registry.js';
import { PROGRESSIONS, getChordForBar } from '../src/presets/progressions.js';

function createStrictMockCtx() {
  let startedNodes = 0;
  function assertParam(v, t, isExp) {
    assert.ok(Number.isFinite(v), `AudioParam value must be finite, got ${v}`);
    assert.ok(Number.isFinite(t), `AudioParam time must be finite, got ${t}`);
    if (isExp) assert.ok(v > 0, `exponentialRampToValueAtTime must be > 0, got ${v}`);
  }
  const makeParam = () => ({
    setValueAtTime: (v, t) => assertParam(v, t, false),
    linearRampToValueAtTime: (v, t) => assertParam(v, t, false),
    exponentialRampToValueAtTime: (v, t) => assertParam(v, t, true),
  });

  const ctx = {
    sampleRate: 48000,
    currentTime: 1.0,
    destination: {},
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => ({
      buffer: null,
      connect() {},
      start(t) { assertParam(1, t, false); startedNodes += 1; },
      stop(t) { assertParam(1, t, false); },
    }),
    createOscillator: () => ({
      type: 'sine',
      frequency: makeParam(),
      connect() {},
      start(t) { assertParam(1, t, false); startedNodes += 1; },
      stop(t) { assertParam(1, t, false); },
    }),
    createGain: () => ({ gain: makeParam(), connect() {} }),
    createBiquadFilter: () => ({ type: 'lowpass', frequency: makeParam(), Q: makeParam(), connect() {} }),
    getStartedCount: () => startedNodes,
  };
  return ctx;
}

test('All registered instruments define calibrated ADSR + P-Center preRollSec and synthesize safely', () => {
  const instruments = listInstruments();
  assert.equal(instruments.length, 5);

  // Verify P-Center psychoacoustic ordering: Guitar > Piano > Drums > Woodblock
  assert.ok(getInstrument('guitar').preRollSec > getInstrument('piano').preRollSec);
  assert.ok(getInstrument('piano').preRollSec > getInstrument('drums').preRollSec);
  assert.ok(getInstrument('drums').preRollSec > getInstrument('woodblock').preRollSec);

  const ctx = createStrictMockCtx();
  const dest = {};
  const noiseBuffer = ctx.createBuffer(1, 12000);

  for (const inst of instruments) {
    assert.ok(
      Number.isFinite(inst.preRollSec) && inst.preRollSec >= 0 && inst.preRollSec <= 0.04,
      `${inst.id} must define valid preRollSec in [0, 0.04], got ${inst.preRollSec}`
    );
    assert.ok(inst.adsr && Number.isFinite(inst.adsr.attackMs), `${inst.id} must expose adsr metadata`);

    for (const prog of Object.values(PROGRESSIONS)) {
      const before = ctx.getStartedCount();
      let fallbackCalls = 0;

      for (let bar = 0; bar < prog.bars; bar++) {
        const chord = getChordForBar(prog.id, bar);
        for (let stepInBar = 0; stepInBar < 8; stepInBar++) {
          const time = 1.0 + (bar * 8 + stepInBar) * 0.35;
          inst.playStep({ ctx, dest, noiseBuffer, stepInBar, chord, time });
          inst.playFallback({
            playVoice: (key, vol) => {
              assert.ok(typeof key === 'string' && key.length > 0);
              assert.ok(vol > 0 && vol <= 1);
              fallbackCalls += 1;
            },
            stepInBar,
            chord,
          });
        }
      }

      assert.ok(ctx.getStartedCount() > before, `${inst.id} must produce Web Audio nodes`);
      assert.ok(fallbackCalls > 0, `${inst.id} must trigger HTML5 fallback voices`);
    }
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioEngine, APP_VERSION } from '../src/audio/engine.js';
import { getChordForBar } from '../src/presets/progressions.js';

function createSpyAudioContextClass() {
  const createdNodes = {
    compressors: 0,
    waveShapers: [],
    oscStartTimes: [],
    gainNodes: [],
  };

  const makeParam = () => ({
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });

  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.sampleRate = 48000;
      this.currentTime = 1.0;
      this.baseLatency = 0.012;
      this.outputLatency = 0.025;
      this.destination = { id: 'destination' };
    }
    resume() { return Promise.resolve(); }
    createDynamicsCompressor() {
      createdNodes.compressors += 1;
      return { connect() {} };
    }
    createWaveShaper() {
      const ws = { curve: null, oversample: 'none', connect() {} };
      createdNodes.waveShapers.push(ws);
      return ws;
    }
    createGain() {
      const g = {
        gain: makeParam(),
        disconnected: false,
        connect() {},
        disconnect() { this.disconnected = true; },
      };
      createdNodes.gainNodes.push(g);
      return g;
    }
    createBuffer(ch, len) {
      return { getChannelData: () => new Float32Array(len) };
    }
    createBufferSource() {
      return { buffer: null, connect() {}, start() {}, stop() {} };
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: makeParam(),
        connect() {},
        start(t) { createdNodes.oscStartTimes.push(t); },
        stop() {},
      };
    }
    createBiquadFilter() {
      return { type: 'lowpass', frequency: makeParam(), Q: makeParam(), connect() {} };
    }
  }

  return { FakeAudioContext, createdNodes };
}

test('AudioEngine uses 0ms WaveShaper limiter (no DynamicsCompressor) and applies per-instrument P-Center preRollSec', () => {
  const prevAudioContext = globalThis.AudioContext;
  const { FakeAudioContext, createdNodes } = createSpyAudioContextClass();
  globalThis.AudioContext = FakeAudioContext;

  try {
    const engine = new AudioEngine();
    engine.unlockSync();

    // Bug #3 fix: 0 compressors, 1 WaveShaper with oversample = 'none' (0-sample latency)
    assert.equal(createdNodes.compressors, 0);
    assert.equal(createdNodes.waveShapers.length, 1);
    assert.equal(createdNodes.waveShapers[0].oversample, 'none');

    // Diagnostics report v2.0, WaveShaper 0ms, and instrument pre-roll
    const gDiag = engine.getDiagnostics('guitar');
    assert.equal(gDiag.appVersion, APP_VERSION);
    assert.equal(gDiag.limiter, 'WaveShaper 0ms');
    assert.equal(gDiag.preRollMs, 16);

    const chord = getChordForBar('twoBar', 0);

    // Bug #4 fix: Guitar pre-rolls by 16ms so T=2.000 starts at 1.984s
    createdNodes.oscStartTimes.length = 0;
    engine.playStep({ instrumentId: 'guitar', stepInBar: 0, chord, time: 2.0, subClickGuide: false });
    assert.ok(createdNodes.oscStartTimes.length > 0);
    assert.ok(
      Math.abs(createdNodes.oscStartTimes[0] - 1.984) < 0.0005,
      `Expected guitar first string at 1.984s (-16ms pre-roll), got ${createdNodes.oscStartTimes[0]}`
    );

    // Woodblock pre-rolls by 2ms so T=2.000 starts at 1.998s
    createdNodes.oscStartTimes.length = 0;
    engine.playStep({ instrumentId: 'woodblock', stepInBar: 0, chord, time: 2.0, subClickGuide: false });
    assert.ok(
      Math.abs(createdNodes.oscStartTimes[0] - 1.998) < 0.0005,
      `Expected woodblock start at 1.998s (-2ms pre-roll), got ${createdNodes.oscStartTimes[0]}`
    );

    // releaseSession disconnects previous playbackBus to silence any pre-scheduled future clicks
    const oldBus = engine.playbackBus;
    engine.releaseSession();
    assert.equal(oldBus.disconnected, true);
    assert.notEqual(engine.playbackBus, oldBus);
  } finally {
    globalThis.AudioContext = prevAudioContext;
  }
});

test('AudioEngine HTML5 fallback delays playback to scheduled `time` instead of firing early (Bug #2 fix)', () => {
  const scheduledTimers = [];
  const clearedIds = [];
  let nextId = 1;

  const engine = new AudioEngine({
    setTimer: (fn, ms) => {
      const id = nextId++;
      scheduledTimers.push({ id, fn, ms });
      return id;
    },
    clearTimer: (id) => {
      clearedIds.push(id);
    },
  });

  // Override mode & clock + mock playHtml5Voice so test needs no browser Audio constructor
  engine.mode = 'html5';
  engine.getNowSec = () => 10.0;
  const playedVoices = [];
  engine.playHtml5Voice = (key, vol) => playedVoices.push({ key, vol });

  const chord = getChordForBar('twoBar', 0);
  // Schedule beat 120ms in the future (T = 10.120s) with woodblock (2ms preRoll -> 118ms delay)
  engine.playStep({ instrumentId: 'woodblock', stepInBar: 0, chord, time: 10.12, subClickGuide: false });

  // Must NOT have fired synchronously!
  assert.equal(playedVoices.length, 0);
  assert.equal(scheduledTimers.length, 1);
  assert.equal(scheduledTimers[0].ms, 118);

  // Running the scheduled timer fires the voice cleanly
  scheduledTimers[0].fn();
  assert.equal(playedVoices.length, 1);
  assert.equal(playedVoices[0].key, 'woodHi');

  // Schedule another future beat, then call releaseSession -> must cancel timer immediately!
  engine.playCalibrationBeat(10.6, true);
  assert.equal(scheduledTimers.length, 2);
  assert.equal(engine.pendingFallbackTimers.size, 1);
  engine.releaseSession();
  assert.equal(engine.pendingFallbackTimers.size, 0);
  assert.ok(clearedIds.includes(scheduledTimers[1].id));
});

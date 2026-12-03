/**
 * Unified Zero-Latency AudioEngine (v2.0):
 * - Eliminates DynamicsCompressorNode's hidden 6ms lookahead delay by using a 0ms tanh WaveShaper soft-clipper
 * - Applies per-instrument P-Center negative pre-roll (preRollSec) so EVERY instrument aligns to T = 0ms
 * - Fixes HTML5 fallback timing: delays playback precisely to `time` instead of firing 120ms early
 * - iOS Silent-Switch bypass via navigator.audioSession ('playback') + looping silent PCM WAV <audio>
 */

import { buildSilentWavDataUri, buildTestChimeWavDataUri, buildFallbackWavUris } from './wav.js';
import { registerInstrument, getInstrument } from './instruments/registry.js';
import { WoodblockPlugin, playWoodblock } from './instruments/woodblock.js';
import { DrumsPlugin, playKick } from './instruments/drums.js';
import { PianoPlugin } from './instruments/piano.js';
import { GuitarPlugin } from './instruments/guitar.js';
import { BackbeatPlugin } from './instruments/backbeat.js';

export const APP_VERSION = 'v2.0';

registerInstrument(WoodblockPlugin);
registerInstrument(DrumsPlugin);
registerInstrument(PianoPlugin);
registerInstrument(GuitarPlugin);
registerInstrument(BackbeatPlugin);

function buildSoftClipCurve(samples = 1024) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(1.2);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * 1.2) / norm;
  }
  return curve;
}

export class AudioEngine {
  constructor({
    iosAudioEl = null,
    onStatusChange = null,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
  } = {}) {
    this.iosAudioEl = iosAudioEl;
    this.onStatusChange = onStatusChange;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;

    this.ctx = null;
    this.masterGain = null;
    this.playbackBus = null;
    this.softLimiter = null;
    this.noiseBuffer = null;
    this.mode = 'webaudio'; // 'webaudio' | 'html5'
    this.html5Pool = null;
    this.testChimeEl = null;
    this.pendingFallbackTimers = new Set();

    if (this.iosAudioEl) {
      this.iosAudioEl.src = buildSilentWavDataUri();
      this.iosAudioEl.volume = 0.01;
    }
    if (typeof Audio !== 'undefined') {
      this.testChimeEl = new Audio(buildTestChimeWavDataUri());
    }
  }

  getNowSec() {
    if (this.mode === 'webaudio' && this.ctx) {
      return this.ctx.currentTime;
    }
    return performance.now() / 1000;
  }

  getSystemLatencySec() {
    if (this.mode !== 'webaudio' || !this.ctx) return 0;
    const base = Number.isFinite(this.ctx.baseLatency) ? this.ctx.baseLatency : 0;
    const out = Number.isFinite(this.ctx.outputLatency) ? this.ctx.outputLatency : 0;
    const lat = out > 0 ? out : base;
    if (!Number.isFinite(lat) || lat < 0) return 0;
    return Math.min(0.35, lat);
  }

  getDiagnostics(instrumentId = 'woodblock') {
    const inst = getInstrument(instrumentId);
    return {
      appVersion: APP_VERSION,
      mode: this.mode,
      limiter: 'WaveShaper 0ms',
      preRollMs: Math.round(((inst && inst.preRollSec) || 0) * 1000),
      ctxState: this.ctx ? this.ctx.state : 'uninitialized',
      sampleRate: this.ctx ? this.ctx.sampleRate : 0,
      sysLatencyMs: Math.round(this.getSystemLatencySec() * 1000),
      audioSessionType: (typeof navigator !== 'undefined' && navigator.audioSession)
        ? navigator.audioSession.type
        : 'n/a',
    };
  }

  _notify(label, ok, detail = '') {
    if (this.onStatusChange) {
      this.onStatusChange({ label, ok, detail, diagnostics: this.getDiagnostics() });
    }
  }

  _promoteMobileSession() {
    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      try {
        navigator.audioSession.type = 'playback';
      } catch {
        // Ignore on unsupported browsers
      }
    }
    if (this.iosAudioEl) {
      try {
        this.iosAudioEl.volume = 0.01;
        const p = this.iosAudioEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        // Ignore
      }
    }
  }

  _resetPlaybackBus() {
    if (!this.ctx || !this.masterGain) return null;
    if (this.playbackBus) {
      try {
        this.playbackBus.gain.setValueAtTime(0, this.ctx.currentTime);
        this.playbackBus.disconnect();
      } catch {
        // Ignore
      }
    }
    const bus = this.ctx.createGain();
    bus.gain.setValueAtTime(1.0, this.ctx.currentTime);
    bus.connect(this.masterGain);
    this.playbackBus = bus;
    return bus;
  }

  _createFreshContext() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return null;

    const ctx = new Ctx();
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.86, ctx.currentTime);

    // Zero-latency soft clipper (replaces DynamicsCompressorNode's 6ms hidden lookahead!)
    let softLimiter = null;
    if (typeof ctx.createWaveShaper === 'function') {
      softLimiter = ctx.createWaveShaper();
      softLimiter.curve = buildSoftClipCurve();
      softLimiter.oversample = 'none'; // 'none' guarantees 0-sample latency!
      masterGain.connect(softLimiter);
      softLimiter.connect(ctx.destination);
    } else {
      masterGain.connect(ctx.destination);
    }

    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
    const noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    ctx.onstatechange = () => {
      if (ctx.state === 'interrupted') {
        this._notify('音訊中斷', false, '系統音訊暫時中斷，切回後請再點播放恢復');
      }
    };

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.playbackBus = null;
    this._resetPlaybackBus();
    this.softLimiter = softLimiter;
    this.noiseBuffer = noiseBuffer;
    return ctx;
  }

  unlockSync() {
    this._promoteMobileSession();
    if (!this.ctx || this.ctx.state === 'closed') {
      this._createFreshContext();
    }
    if (!this.ctx) {
      this.enableHtml5Fallback();
      return Promise.resolve();
    }
    try {
      const silentBuf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(this.masterGain);
      src.start(0);
    } catch {
      // Ignore strict unlock exception
    }
    if (this.ctx.state !== 'running') {
      return this.ctx.resume().catch(() => {});
    }
    return Promise.resolve();
  }

  clearPendingFallbackTimers() {
    for (const id of this.pendingFallbackTimers) {
      this.clearTimer(id);
    }
    this.pendingFallbackTimers.clear();
  }

  releaseSession() {
    this.clearPendingFallbackTimers();
    this._resetPlaybackBus();
    if (this.iosAudioEl) {
      try {
        this.iosAudioEl.pause();
      } catch {
        // Ignore
      }
    }
  }

  _ensureHtml5Pool() {
    if (this.html5Pool) return this.html5Pool;
    const uris = buildFallbackWavUris();
    this.html5Pool = {};
    for (const [k, uri] of Object.entries(uris)) {
      this.html5Pool[k] = {
        voices: [new Audio(uri), new Audio(uri)],
        cursor: 0,
      };
    }
    return this.html5Pool;
  }

  enableHtml5Fallback() {
    this.mode = 'html5';
    this._ensureHtml5Pool();
    this._notify('相容音訊', true, '已自動切換至相容音檔模式');
  }

  playHtml5Voice(key, volume = 0.9) {
    const pool = this._ensureHtml5Pool();
    const entry = pool[key];
    if (!entry) return;
    const el = entry.voices[entry.cursor % entry.voices.length];
    entry.cursor += 1;
    try {
      el.currentTime = 0;
      el.volume = Math.max(0.05, Math.min(1, volume));
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Ignore
    }
  }

  _scheduleHtml5At(targetTimeSec, fn) {
    const delayMs = Math.max(0, Math.round((targetTimeSec - this.getNowSec()) * 1000));
    if (delayMs <= 4) {
      fn();
      return;
    }
    const id = this.setTimer(() => {
      this.pendingFallbackTimers.delete(id);
      fn();
    }, delayMs);
    this.pendingFallbackTimers.add(id);
  }

  playSubClick(time, isOffbeat) {
    const preRoll = 0.0015;
    if (this.mode === 'html5') {
      this._scheduleHtml5At(time - preRoll, () => {
        this.playHtml5Voice('subclick', isOffbeat ? 0.35 : 0.5);
      });
      return;
    }
    const dest = this.playbackBus || this.masterGain;
    if (!this.ctx || !dest) return;
    const t = Math.max(this.ctx.currentTime + 0.002, time - preRoll);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isOffbeat ? 1320 : 1760, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(isOffbeat ? 0.048 : 0.068, t + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.024);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.028);
  }

  /**
   * Dedicated ultra-crisp woodblock beat for 5-second calibration and 8+8 Continuation Test.
   */
  playCalibrationBeat(time, isAccent) {
    const preRoll = WoodblockPlugin.preRollSec || 0.002;
    if (this.mode === 'html5') {
      this._scheduleHtml5At(time - preRoll, () => {
        this.playHtml5Voice(isAccent ? 'woodHi' : 'woodLo', isAccent ? 1.0 : 0.85);
      });
      return;
    }
    const dest = this.playbackBus || this.masterGain;
    if (!this.ctx || !dest) return;
    const t = Math.max(this.ctx.currentTime + 0.002, time - preRoll);
    playWoodblock(this.ctx, dest, t, isAccent);
  }

  playTapPing() {
    if (this.mode === 'html5') {
      this.playHtml5Voice('ping', 0.65);
      return;
    }
    if (!this.ctx || this.ctx.state !== 'running' || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.06);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  playStep({ instrumentId, stepInBar, chord, time, subClickGuide }) {
    const plugin = getInstrument(instrumentId);
    if (!plugin) return;
    const preRoll = Number.isFinite(plugin.preRollSec) ? plugin.preRollSec : 0;

    if (this.mode === 'html5') {
      // Honors scheduled `time` instead of firing 120ms early!
      this._scheduleHtml5At(time - preRoll, () => {
        plugin.playFallback({
          playVoice: (key, vol) => this.playHtml5Voice(key, vol),
          stepInBar,
          chord,
        });
      });
      if (subClickGuide && plugin.supportsSubClick && stepInBar % 2 === 1) {
        this.playSubClick(time, true);
      }
      return;
    }

    const dest = this.playbackBus || this.masterGain;
    if (!this.ctx || !dest) return;
    const alignedStart = Math.max(this.ctx.currentTime + 0.002, time - preRoll);
    plugin.playStep({
      ctx: this.ctx,
      dest,
      noiseBuffer: this.noiseBuffer,
      stepInBar,
      chord,
      time: alignedStart,
    });

    if (subClickGuide && plugin.supportsSubClick && stepInBar % 2 === 1) {
      this.playSubClick(time, true);
    }
  }

  runSoundCheck() {
    this.unlockSync();
    let html5Ok = false;
    if (this.testChimeEl) {
      try {
        this.testChimeEl.currentTime = 0;
        this.testChimeEl.volume = 0.85;
        const p = this.testChimeEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        html5Ok = true;
      } catch {
        // Ignore
      }
    }

    if (this.ctx && this.ctx.state === 'running') {
      playKick(this.ctx, this.masterGain, this.noiseBuffer, this.ctx.currentTime + 0.02, true);
      const sysMs = Math.round(this.getSystemLatencySec() * 1000);
      this._notify(sysMs > 0 ? `正常 ${sysMs}ms` : '音訊正常', true);
      return true;
    }

    if (html5Ok) {
      this._notify('媒體聲道已啟用', true);
      return true;
    }

    this._notify('音訊受限', false, '請調高手機媒體音量，或檢查系統靜音設定');
    return false;
  }
}

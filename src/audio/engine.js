/**
 * Unified AudioEngine:
 * - iOS Silent-Switch bypass via navigator.audioSession ('playback') + looping silent PCM WAV <audio>
 * - Protected master signal bus: Voices -> MasterGain -> DynamicsCompressor -> destination
 * - Optional soft Sub-Click guide for Piano / Guitar / Backbeat training wheels
 * - Automatic Web Audio -> HTML5 WAV fallback for restricted mobile WebViews
 */

import { buildSilentWavDataUri, buildTestChimeWavDataUri, buildFallbackWavUris } from './wav.js';
import { registerInstrument, getInstrument } from './instruments/registry.js';
import { WoodblockPlugin } from './instruments/woodblock.js';
import { DrumsPlugin, playKick } from './instruments/drums.js';
import { PianoPlugin } from './instruments/piano.js';
import { GuitarPlugin } from './instruments/guitar.js';
import { BackbeatPlugin } from './instruments/backbeat.js';

// Register built-in accompaniment plugins (simplest single-transient -> advanced groove)
registerInstrument(WoodblockPlugin);
registerInstrument(DrumsPlugin);
registerInstrument(PianoPlugin);
registerInstrument(GuitarPlugin);
registerInstrument(BackbeatPlugin);

export class AudioEngine {
  constructor({ iosAudioEl = null, onStatusChange = null } = {}) {
    this.iosAudioEl = iosAudioEl;
    this.onStatusChange = onStatusChange;

    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.mode = 'webaudio'; // 'webaudio' | 'html5'
    this.html5Pool = null;
    this.testChimeEl = null;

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
    // Per W3C Web Audio spec, outputLatency already covers internal pipeline latency when > 0
    const lat = out > 0 ? out : base;
    if (!Number.isFinite(lat) || lat < 0) return 0;
    return Math.min(0.35, lat);
  }

  getDiagnostics() {
    return {
      mode: this.mode,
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

  _createFreshContext() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return null;

    const ctx = new Ctx();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, ctx.currentTime);
    compressor.knee.setValueAtTime(18, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);
    compressor.attack.setValueAtTime(0.004, ctx.currentTime);
    compressor.release.setValueAtTime(0.14, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.92, ctx.currentTime);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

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
    this.compressor = compressor;
    this.noiseBuffer = noiseBuffer;
    return ctx;
  }

  /**
   * Must be called synchronously inside a user tap/click handler.
   */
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

  releaseSession() {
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

  playSubClick(time, isOffbeat) {
    if (this.mode === 'html5') {
      this.playHtml5Voice('subclick', isOffbeat ? 0.35 : 0.5);
      return;
    }
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isOffbeat ? 1320 : 1760, time);
    gain.gain.setValueAtTime(isOffbeat ? 0.045 : 0.065, time);
    gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.024);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.028);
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
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.065);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playStep({ instrumentId, stepInBar, chord, time, subClickGuide }) {
    const plugin = getInstrument(instrumentId);
    if (!plugin) return;

    if (this.mode === 'html5') {
      plugin.playFallback({
        playVoice: (key, vol) => this.playHtml5Voice(key, vol),
        stepInBar,
        chord,
      });
      if (subClickGuide && plugin.supportsSubClick && stepInBar % 2 === 1) {
        this.playSubClick(time, true);
      }
      return;
    }

    if (!this.ctx || !this.masterGain) return;
    plugin.playStep({
      ctx: this.ctx,
      dest: this.masterGain,
      noiseBuffer: this.noiseBuffer,
      stepInBar,
      chord,
      time,
    });

    if (subClickGuide && plugin.supportsSubClick && stepInBar % 2 === 1) {
      this.playSubClick(time, true);
    }
  }

  /**
   * User-triggered test sound button: unlocks iOS playback channel and confirms audio output.
   */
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
      playKick(this.ctx, this.masterGain, this.ctx.currentTime + 0.02, true);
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

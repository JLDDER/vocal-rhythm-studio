/**
 * Pure-JS 16-bit PCM WAV encoder for:
 * 1. iOS Safari/WKWebView silent-switch Playback Session unlock
 * 2. Instant test-chime confirmation sound
 * 3. Zero-dependency HTML5 <audio> fallback bank for restricted WebViews
 */

import { CHORD_LIBRARY } from '../presets/progressions.js';

function encodeBase64(bytes) {
  if (typeof globalThis.btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return globalThis.btoa(bin);
  }
  // Node.js test runtime fallback
  return Buffer.from(bytes).toString('base64');
}

export function encodePcm16WavBytes(samples, sampleRate) {
  const numSamples = samples.length;
  const buf = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buf);

  function writeStr(offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let off = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    off += 2;
  }

  return new Uint8Array(buf);
}

export function encodePcm16WavDataUri(samples, sampleRate) {
  return 'data:audio/wav;base64,' + encodeBase64(encodePcm16WavBytes(samples, sampleRate));
}

export function buildSilentWavDataUri() {
  const sr = 8000;
  return encodePcm16WavDataUri(new Float32Array(Math.floor(sr * 0.3)), sr);
}

export function buildTestChimeWavDataUri() {
  const sr = 22050;
  const len = Math.floor(sr * 0.28);
  const samples = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.008) * Math.exp(-t * 14);
    const f1 = 523.25; // C5
    const f2 = 783.99; // G5
    const note = t < 0.085
      ? Math.sin(2 * Math.PI * f1 * t)
      : Math.sin(2 * Math.PI * f1 * t) * 0.35 + Math.sin(2 * Math.PI * f2 * t) * 0.8;
    samples[i] = note * env * 0.38;
  }
  return encodePcm16WavDataUri(samples, sr);
}

function synthSamples(sr, durSec, fn) {
  const len = Math.floor(sr * durSec);
  const arr = new Float32Array(len);
  for (let i = 0; i < len; i++) arr[i] = fn(i / sr);
  return encodePcm16WavDataUri(arr, sr);
}

/**
 * Generates fallback WAV Data URIs covering Drums, Backbeat, Sub-click,
 * and every chord in CHORD_LIBRARY for Piano & Guitar.
 */
export function buildFallbackWavUris() {
  const sr = 22050;
  const uris = {
    kick1: synthSamples(sr, 0.18, (t) => {
      const f = 48 + 102 * Math.exp(-t * 32);
      return Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 22) * 0.72 +
        Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 75) * 0.14;
    }),
    kick3: synthSamples(sr, 0.16, (t) => {
      const f = 46 + 86 * Math.exp(-t * 32);
      return Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 24) * 0.58;
    }),
    snare: synthSamples(sr, 0.12, (t) =>
      (Math.random() * 2 - 1) * Math.exp(-t * 34) * 0.34 +
      Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 50) * 0.24
    ),
    hihat: synthSamples(sr, 0.045, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 95) * 0.14),
    rim: synthSamples(sr, 0.06, (t) =>
      Math.sin(2 * Math.PI * 1050 * t) * Math.exp(-t * 70) * 0.45 +
      (Math.random() * 2 - 1) * Math.exp(-t * 110) * 0.18
    ),
    woodHi: synthSamples(sr, 0.045, (t) =>
      Math.sin(2 * Math.PI * 1240 * t) * Math.exp(-t * 90) * 0.62 +
      Math.sin(2 * Math.PI * 2500 * t) * Math.exp(-t * 150) * 0.16
    ),
    woodLo: synthSamples(sr, 0.04, (t) =>
      Math.sin(2 * Math.PI * 840 * t) * Math.exp(-t * 95) * 0.52 +
      Math.sin(2 * Math.PI * 1700 * t) * Math.exp(-t * 160) * 0.12
    ),
    subclick: synthSamples(sr, 0.035, (t) => Math.sin(2 * Math.PI * 1450 * t) * Math.exp(-t * 110) * 0.16),
    ping: synthSamples(sr, 0.075, (t) => Math.sin(2 * Math.PI * 587.33 * t) * Math.exp(-t * 45) * 0.3),
  };

  for (const [chordKey, chord] of Object.entries(CHORD_LIBRARY)) {
    uris[`piano_${chordKey}`] = synthSamples(sr, 0.42, (t) => {
      const env = Math.min(1, t / 0.008) * Math.exp(-t * 7.2);
      return chord.piano.reduce(
        (sum, f, i) => sum + Math.sin(2 * Math.PI * f * t) * (i === 0 ? 0.28 : 0.17),
        0
      ) * env;
    });

    uris[`guitar_${chordKey}`] = synthSamples(sr, 0.36, (t) => {
      let s = 0;
      chord.guitar.forEach((f, idx) => {
        const dt = t - idx * 0.01;
        if (dt > 0) {
          const env = Math.min(1, dt / 0.004) * Math.exp(-dt * 9.5);
          s += (Math.sin(2 * Math.PI * f * dt) * 0.7 + Math.sin(4 * Math.PI * f * dt) * 0.3) * env * 0.16;
        }
      });
      return s;
    });
  }

  return uris;
}

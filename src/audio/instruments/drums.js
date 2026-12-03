/**
 * Drums Accompaniment Plugin (Level 1 — Punchy mobile-clear groove).
 * v2.0 ADSR / P-Center fix:
 * - Adds crisp 2ms beater transient (bandpass click + tight 48ms pitch drop) so tiny phone speakers
 *   hear an unmistakable, sharp Beat 1 impact instead of a late sub-bass bloom.
 * - P-Center Pre-Roll: 5ms.
 */

export function playKick(ctx, dest, noiseBuffer, time, isDownbeat) {
  // Punchy low body (tight 48ms sweep instead of sluggish 85ms)
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(isDownbeat ? 168 : 148, time);
  osc.frequency.exponentialRampToValueAtTime(52, time + 0.048);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(isDownbeat ? 0.62 : 0.48, time + 0.0015);
  gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.145);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.155);

  // Crisp beater-on-skin transient (crucial for phone speaker beat clarity!)
  if (noiseBuffer) {
    const snap = ctx.createBufferSource();
    snap.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isDownbeat ? 2400 : 1900, time);
    bp.Q.setValueAtTime(1.8, time);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, time);
    sg.gain.linearRampToValueAtTime(isDownbeat ? 0.24 : 0.14, time + 0.001);
    sg.gain.exponentialRampToValueAtTime(0.0005, time + 0.016);
    snap.connect(bp);
    bp.connect(sg);
    sg.connect(dest);
    snap.start(time);
    snap.stop(time + 0.02);
  }

  if (isDownbeat) {
    const click = ctx.createOscillator();
    const cg = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(920, time);
    cg.gain.setValueAtTime(0.0001, time);
    cg.gain.linearRampToValueAtTime(0.14, time + 0.001);
    cg.gain.exponentialRampToValueAtTime(0.0005, time + 0.028);
    click.connect(cg);
    cg.connect(dest);
    click.start(time);
    click.stop(time + 0.032);
  }
}

export function playSnare(ctx, dest, noiseBuffer, time) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2000, time);
  filter.Q.setValueAtTime(1.15, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.30, time + 0.0015);
  gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.10);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.11);

  const body = ctx.createOscillator();
  const bg = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(205, time);
  body.frequency.exponentialRampToValueAtTime(118, time + 0.042);
  bg.gain.setValueAtTime(0.0001, time);
  bg.gain.linearRampToValueAtTime(0.19, time + 0.0015);
  bg.gain.exponentialRampToValueAtTime(0.0005, time + 0.055);
  body.connect(bg);
  bg.connect(dest);
  body.start(time);
  body.stop(time + 0.06);
}

export function playHihat(ctx, dest, noiseBuffer, time) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(7200, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.085, time + 0.001);
  gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.03);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.036);
}

export const DrumsPlugin = {
  id: 'drums',
  label: '鼓組',
  level: '入門',
  subtitle: '咚噠明確',
  usesChords: false,
  supportsSubClick: false,
  preRollSec: 0.005,
  adsr: { attackMs: 1.5, decayMs: 145, sustain: 0, releaseMs: 10 },
  stepCues: ['咚', '·', '噠', '·', '咚', '·', '噠', '·'],
  idleTip: '聽大鼓「咚」與小鼓「噠」，心裡默數 1 & 2 & 3 & 4 &',
  playStep({ ctx, dest, noiseBuffer, stepInBar, time }) {
    if (stepInBar === 0) playKick(ctx, dest, noiseBuffer, time, true);
    else if (stepInBar === 4) playKick(ctx, dest, noiseBuffer, time, false);
    else if (stepInBar === 2 || stepInBar === 6) playSnare(ctx, dest, noiseBuffer, time);
    else playHihat(ctx, dest, noiseBuffer, time);
  },
  playFallback({ playVoice, stepInBar }) {
    if (stepInBar === 0) playVoice('kick1', 1.0);
    else if (stepInBar === 4) playVoice('kick3', 0.85);
    else if (stepInBar === 2 || stepInBar === 6) playVoice('snare', 0.85);
    else playVoice('hihat', 0.58);
  },
};

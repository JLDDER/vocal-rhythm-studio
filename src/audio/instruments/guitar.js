/**
 * Acoustic Pop Guitar Strum Plugin (Level 3 — Real-world syncopation).
 * v2.0 ADSR / P-Center DAW Negative Track Delay fix:
 * - Tightened strum stagger from 11ms/string -> 6.5ms/string (5 strings span 26ms).
 * - Applied preRollSec = 16ms so the strum begins 16ms BEFORE the grid beat and
 *   its bright chord energy centroid (P-Center) lands DEAD ON T = 0ms,
 *   matching how real rhythm guitarists strum on Beat 1!
 */

function playGuitarString(ctx, dest, time, freq, accent, isBass) {
  const dur = isBass ? 0.58 : 0.36;

  const oscSaw = ctx.createOscillator();
  oscSaw.type = 'sawtooth';
  oscSaw.frequency.setValueAtTime(freq, time);

  const oscTri = ctx.createOscillator();
  oscTri.type = 'triangle';
  oscTri.frequency.setValueAtTime(freq, time);

  const mixSaw = ctx.createGain();
  mixSaw.gain.setValueAtTime(0.45, time);
  const mixTri = ctx.createGain();
  mixTri.gain.setValueAtTime(0.55, time);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(isBass ? 2400 : 3400, time);
  filter.frequency.exponentialRampToValueAtTime(600, time + 0.15);
  filter.Q.setValueAtTime(1.1, time);

  const env = ctx.createGain();
  const peak = (isBass ? 0.13 : 0.09) * accent;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  oscSaw.connect(mixSaw);
  oscTri.connect(mixTri);
  mixSaw.connect(filter);
  mixTri.connect(filter);
  filter.connect(env);
  env.connect(dest);

  oscSaw.start(time);
  oscTri.start(time);
  oscSaw.stop(time + dur + 0.025);
  oscTri.stop(time + dur + 0.025);
}

function playPickTransient(ctx, dest, noiseBuffer, time, accent) {
  if (!noiseBuffer) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(3200, time);
  filter.Q.setValueAtTime(1.6, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.055 * accent, time + 0.0015);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.02);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.024);
}

function playStrum(ctx, dest, noiseBuffer, time, chordNotes, indices, direction, accent) {
  const ordered = direction === 'up' ? [...indices].reverse() : indices;
  const stagger = direction === 'up' ? 0.0055 : 0.0065;
  // Center pick snap slightly into the strum where mid-high strings speak
  playPickTransient(ctx, dest, noiseBuffer, time + Math.min(0.012, stagger * 1.5), accent);
  ordered.forEach((noteIdx, i) => {
    playGuitarString(ctx, dest, time + i * stagger, chordNotes[noteIdx], accent, noteIdx === 0);
  });
}

export const GuitarPlugin = {
  id: 'guitar',
  label: '吉他',
  level: '實戰',
  subtitle: '切分刷扣',
  usesChords: true,
  supportsSubClick: true,
  preRollSec: 0.016,
  adsr: { attackMs: 3, decayMs: 420, sustain: 0, releaseMs: 25 },
  stepCues: ['↓刷', '—', '↓刷', '↑挑', '空', '↑挑', '↓刷', '↑挑'],
  idleTip: '第 3 拍是切分留白（空），腳尖照常穩穩點拍，不要被帶跑',
  playStep({ ctx, dest, noiseBuffer, stepInBar, chord, time }) {
    const notes = chord.guitar;
    if (stepInBar === 0) playStrum(ctx, dest, noiseBuffer, time, notes, [0, 1, 2, 3, 4], 'down', 1.0);
    else if (stepInBar === 2) playStrum(ctx, dest, noiseBuffer, time, notes, [1, 2, 3, 4], 'down', 0.74);
    else if (stepInBar === 3) playStrum(ctx, dest, noiseBuffer, time, notes, [2, 3, 4], 'up', 0.50);
    else if (stepInBar === 5) playStrum(ctx, dest, noiseBuffer, time, notes, [2, 3, 4], 'up', 0.52);
    else if (stepInBar === 6) playStrum(ctx, dest, noiseBuffer, time, notes, [1, 2, 3, 4], 'down', 0.72);
    else if (stepInBar === 7) playStrum(ctx, dest, noiseBuffer, time, notes, [2, 3, 4], 'up', 0.48);
  },
  playFallback({ playVoice, stepInBar, chord }) {
    const key = `guitar_${chord.name}`;
    if (stepInBar === 0) playVoice(key, 1.0);
    else if (stepInBar === 2 || stepInBar === 6) playVoice(key, 0.72);
    else if (stepInBar === 3 || stepInBar === 5 || stepInBar === 7) playVoice(key, 0.48);
  },
};

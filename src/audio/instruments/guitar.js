/**
 * Acoustic Pop Guitar Strum Plugin (Level 3 — Real-world syncopation).
 * Universal folk/pop strum pattern: D — D U (rest) U D U.
 * Beat 3 is intentionally syncopated (tied rest) to train steady internal pulse.
 */

function playGuitarString(ctx, dest, time, freq, accent, isBass) {
  const dur = isBass ? 0.64 : 0.38;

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
  filter.frequency.setValueAtTime(isBass ? 2400 : 3200, time);
  filter.frequency.exponentialRampToValueAtTime(580, time + 0.16);
  filter.Q.setValueAtTime(1.1, time);

  const env = ctx.createGain();
  const peak = (isBass ? 0.135 : 0.09) * accent;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  oscSaw.connect(mixSaw);
  oscTri.connect(mixTri);
  mixSaw.connect(filter);
  mixTri.connect(filter);
  filter.connect(env);
  env.connect(dest);

  oscSaw.start(time);
  oscTri.start(time);
  oscSaw.stop(time + dur + 0.03);
  oscTri.stop(time + dur + 0.03);
}

function playPickTransient(ctx, dest, noiseBuffer, time, accent) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(3100, time);
  filter.Q.setValueAtTime(1.6, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.048 * accent, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.022);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.026);
}

function playStrum(ctx, dest, noiseBuffer, time, chordNotes, indices, direction, accent) {
  const ordered = direction === 'up' ? [...indices].reverse() : indices;
  const stagger = direction === 'up' ? 0.008 : 0.011;
  playPickTransient(ctx, dest, noiseBuffer, time, accent);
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

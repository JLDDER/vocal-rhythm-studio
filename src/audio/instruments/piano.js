/**
 * Pop Ballad Piano Accompaniment Plugin (Level 2 — Quarter-note chord pulse).
 * Plays warm acoustic-style chords on Beats 1, 2, 3, 4; omits & subdivisions
 * so singers learn to maintain internal eighth-note division.
 */

function playPianoChord(ctx, dest, notes, time, isStrong, isDownbeat) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(isDownbeat ? 2600 : (isStrong ? 2100 : 1550), time);
  filter.frequency.exponentialRampToValueAtTime(720, time + (isStrong ? 0.52 : 0.34));
  filter.Q.setValueAtTime(0.8, time);
  filter.connect(dest);

  const dur = isStrong ? 0.68 : 0.42;

  notes.forEach((freq, idx) => {
    const isBass = idx === 0;
    const vel = (isDownbeat ? 1.08 : (isStrong ? 0.88 : 0.64)) * (isBass ? 1.15 : 0.72);
    const peak = 0.12 * vel;

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, time);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, time);
    g1.gain.linearRampToValueAtTime(peak, time + 0.006);
    g1.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, time);
    g2.gain.linearRampToValueAtTime(peak * 0.28, time + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.0001, time + dur * 0.45);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(filter);
    g2.connect(filter);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.03);
    osc2.stop(time + dur * 0.48 + 0.02);
  });
}

export const PianoPlugin = {
  id: 'piano',
  label: '鋼琴',
  level: '進階',
  subtitle: '四拍和弦',
  usesChords: true,
  supportsSubClick: true,
  stepCues: ['重弦', '—', '和弦', '—', '重弦', '—', '和弦', '—'],
  idleTip: '鋼琴只彈四個正拍，心裡自己補上「&」細分拍（初練可開輔助導引）',
  playStep({ ctx, dest, stepInBar, chord, time }) {
    const notes = chord.piano;
    if (stepInBar === 0) playPianoChord(ctx, dest, notes, time, true, true);
    else if (stepInBar === 4) playPianoChord(ctx, dest, notes, time, true, false);
    else if (stepInBar === 2 || stepInBar === 6) playPianoChord(ctx, dest, notes, time, false, false);
  },
  playFallback({ playVoice, stepInBar, chord }) {
    const key = `piano_${chord.name}`;
    if (stepInBar === 0) playVoice(key, 1.0);
    else if (stepInBar === 4) playVoice(key, 0.85);
    else if (stepInBar === 2 || stepInBar === 6) playVoice(key, 0.6);
  },
};

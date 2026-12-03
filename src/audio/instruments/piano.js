/**
 * Pop Ballad Piano Accompaniment Plugin (Level 2 — Quarter-note chord pulse).
 * v2.0 ADSR / P-Center fix:
 * - Tightened chord Attack to 3ms + added realistic felt-hammer contact transient (2ms)
 *   so beat placement feels crisp and authoritative instead of woolly.
 * - P-Center Pre-Roll: 8ms.
 */

function playPianoChord(ctx, dest, notes, time, isStrong, isDownbeat) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(isDownbeat ? 2900 : (isStrong ? 2300 : 1700), time);
  filter.frequency.exponentialRampToValueAtTime(760, time + (isStrong ? 0.50 : 0.34));
  filter.Q.setValueAtTime(0.8, time);
  filter.connect(dest);

  const dur = isStrong ? 0.65 : 0.42;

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
    g1.gain.linearRampToValueAtTime(peak, time + 0.003);
    g1.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, time);
    g2.gain.linearRampToValueAtTime(peak * 0.30, time + 0.0025);
    g2.gain.exponentialRampToValueAtTime(0.0001, time + dur * 0.42);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(filter);
    g2.connect(filter);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.03);
    osc2.stop(time + dur * 0.45 + 0.02);
  });

  // Subtle felt-hammer transient on the top note for unmistakable rhythmic attack
  const topFreq = notes[notes.length - 1] * 3;
  const hammer = ctx.createOscillator();
  const hg = ctx.createGain();
  hammer.type = 'sine';
  hammer.frequency.setValueAtTime(Math.min(3600, topFreq), time);
  hg.gain.setValueAtTime(0.0001, time);
  hg.gain.linearRampToValueAtTime(isDownbeat ? 0.065 : (isStrong ? 0.045 : 0.03), time + 0.0018);
  hg.gain.exponentialRampToValueAtTime(0.0001, time + 0.024);
  hammer.connect(hg);
  hg.connect(dest);
  hammer.start(time);
  hammer.stop(time + 0.028);
}

export const PianoPlugin = {
  id: 'piano',
  label: '鋼琴',
  level: '進階',
  subtitle: '四拍和弦',
  usesChords: true,
  supportsSubClick: true,
  preRollSec: 0.008,
  adsr: { attackMs: 3, decayMs: 650, sustain: 0, releaseMs: 30 },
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

/**
 * Woodblock Metronome Plugin (Level 0 — Ultra-clean single transient).
 * ADSR: Attack 1.5ms, Decay 36ms, Sustain 0%, Release 8ms.
 * P-Center Pre-Roll: 2ms (aligns perceptual peak directly onto T = 0ms).
 */

export function playWoodblock(ctx, dest, time, isDownbeat) {
  const f1 = isDownbeat ? 1480 : 1020;
  const f2 = f1 * 2.01;
  const dur = isDownbeat ? 0.038 : 0.032;

  const osc1 = ctx.createOscillator();
  osc1.type = 'sine';
  osc1.frequency.setValueAtTime(f1, time);

  const osc2 = ctx.createOscillator();
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(f2, time);

  const g1 = ctx.createGain();
  g1.gain.setValueAtTime(0.0001, time);
  g1.gain.linearRampToValueAtTime(isDownbeat ? 0.56 : 0.44, time + 0.0015);
  g1.gain.exponentialRampToValueAtTime(0.0005, time + dur);

  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.0001, time);
  g2.gain.linearRampToValueAtTime(isDownbeat ? 0.17 : 0.12, time + 0.001);
  g2.gain.exponentialRampToValueAtTime(0.0005, time + dur * 0.52);

  osc1.connect(g1);
  osc2.connect(g2);
  g1.connect(dest);
  g2.connect(dest);

  osc1.start(time);
  osc2.start(time);
  osc1.stop(time + dur + 0.008);
  osc2.stop(time + dur * 0.56 + 0.006);
}

export const WoodblockPlugin = {
  id: 'woodblock',
  label: '木魚單音',
  level: '最簡',
  subtitle: '極清脆起音 · 零干擾',
  usesChords: false,
  supportsSubClick: true,
  preRollSec: 0.002,
  adsr: { attackMs: 1.5, decayMs: 36, sustain: 0, releaseMs: 8 },
  stepCues: ['答', '—', '嗒', '—', '嗒', '—', '嗒', '—'],
  idleTip: '最純粹的清脆木魚點，專心感受「答—嗒—嗒—嗒」的穩定間隔',
  playStep({ ctx, dest, stepInBar, time }) {
    if (stepInBar === 0) playWoodblock(ctx, dest, time, true);
    else if (stepInBar === 2 || stepInBar === 4 || stepInBar === 6) {
      playWoodblock(ctx, dest, time, false);
    }
  },
  playFallback({ playVoice, stepInBar }) {
    if (stepInBar === 0) playVoice('woodHi', 1.0);
    else if (stepInBar === 2 || stepInBar === 4 || stepInBar === 6) playVoice('woodLo', 0.85);
  },
};

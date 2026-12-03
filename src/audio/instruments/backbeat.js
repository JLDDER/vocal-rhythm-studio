/**
 * 2 & 4 Backbeat Metronome Plugin (Pro Vocalist Pocket Drill).
 * Crisp 1.5ms wood-rim cross-stick on Beats 2 and 4; P-Center Pre-Roll: 2ms.
 */

function playRimClick(ctx, dest, noiseBuffer, time, accent) {
  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1120, time);
  osc.frequency.exponentialRampToValueAtTime(640, time + 0.024);
  og.gain.setValueAtTime(0.0001, time);
  og.gain.linearRampToValueAtTime(0.34 * accent, time + 0.0015);
  og.gain.exponentialRampToValueAtTime(0.0005, time + 0.042);
  osc.connect(og);
  og.connect(dest);
  osc.start(time);
  osc.stop(time + 0.048);

  if (noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2800, time);
    filter.Q.setValueAtTime(2.4, time);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, time);
    ng.gain.linearRampToValueAtTime(0.18 * accent, time + 0.001);
    ng.gain.exponentialRampToValueAtTime(0.0005, time + 0.026);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(dest);
    src.start(time);
    src.stop(time + 0.03);
  }
}

export const BackbeatPlugin = {
  id: 'backbeat',
  label: '2·4 反拍',
  level: '高階',
  subtitle: '純反拍內功',
  usesChords: false,
  supportsSubClick: true,
  preRollSec: 0.002,
  adsr: { attackMs: 1.5, decayMs: 42, sustain: 0, releaseMs: 8 },
  stepCues: ['心數', '—', '噠', '—', '心數', '—', '噠', '—'],
  idleTip: '只敲第 2、4 反拍，第 1、3 拍靠自己心裡抓穩律動重心',
  playStep({ ctx, dest, noiseBuffer, stepInBar, time }) {
    if (stepInBar === 2) playRimClick(ctx, dest, noiseBuffer, time, 1.0);
    else if (stepInBar === 6) playRimClick(ctx, dest, noiseBuffer, time, 0.92);
  },
  playFallback({ playVoice, stepInBar }) {
    if (stepInBar === 2) playVoice('rim', 1.0);
    else if (stepInBar === 6) playVoice('rim', 0.9);
  },
};

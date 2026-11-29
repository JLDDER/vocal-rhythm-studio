/**
 * 2 & 4 Backbeat Metronome Plugin (Pro Vocalist Pocket Drill).
 * Only sounds a crisp wood-rim cross-stick on Beats 2 and 4;
 * Beats 1 and 3 are felt internally — the classic jazz/pop/R&B groove drill.
 */

function playRimClick(ctx, dest, noiseBuffer, time, accent) {
  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1080, time);
  osc.frequency.exponentialRampToValueAtTime(640, time + 0.025);
  og.gain.setValueAtTime(0.32 * accent, time);
  og.gain.exponentialRampToValueAtTime(0.0005, time + 0.045);
  osc.connect(og);
  og.connect(dest);
  osc.start(time);
  osc.stop(time + 0.05);

  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2800, time);
  filter.Q.setValueAtTime(2.4, time);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.18 * accent, time);
  ng.gain.exponentialRampToValueAtTime(0.0005, time + 0.028);
  src.connect(filter);
  filter.connect(ng);
  ng.connect(dest);
  src.start(time);
  src.stop(time + 0.032);
}

export const BackbeatPlugin = {
  id: 'backbeat',
  label: '2·4 反拍',
  level: '高階',
  subtitle: '純反拍內功',
  usesChords: false,
  supportsSubClick: true,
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

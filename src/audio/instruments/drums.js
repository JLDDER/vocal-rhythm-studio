/**
 * Drums Accompaniment Plugin (Level 1 — Foundational groove).
 * Kick on beats 1 & 3, Snare on beats 2 & 4, light Hi-hat on & subdivisions.
 */

export function playKick(ctx, dest, time, isDownbeat) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(isDownbeat ? 150 : 132, time);
  osc.frequency.exponentialRampToValueAtTime(48, time + 0.085);
  gain.gain.setValueAtTime(isDownbeat ? 0.62 : 0.48, time);
  gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.16);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.17);

  if (isDownbeat) {
    const click = ctx.createOscillator();
    const cg = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(880, time);
    cg.gain.setValueAtTime(0.11, time);
    cg.gain.exponentialRampToValueAtTime(0.0005, time + 0.035);
    click.connect(cg);
    cg.connect(dest);
    click.start(time);
    click.stop(time + 0.04);
  }
}

export function playSnare(ctx, dest, noiseBuffer, time) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1900, time);
  filter.Q.setValueAtTime(1.1, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.28, time);
  gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.105);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.115);

  const body = ctx.createOscillator();
  const bg = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(195, time);
  body.frequency.exponentialRampToValueAtTime(115, time + 0.05);
  bg.gain.setValueAtTime(0.18, time);
  bg.gain.exponentialRampToValueAtTime(0.0005, time + 0.06);
  body.connect(bg);
  bg.connect(dest);
  body.start(time);
  body.stop(time + 0.065);
}

export function playHihat(ctx, dest, noiseBuffer, time) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(7200, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.085, time);
  gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.032);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.04);
}

export const DrumsPlugin = {
  id: 'drums',
  label: '鼓組',
  level: '入門',
  subtitle: '咚噠明確',
  usesChords: false,
  supportsSubClick: false,
  stepCues: ['咚', '·', '噠', '·', '咚', '·', '噠', '·'],
  idleTip: '聽大鼓「咚」與小鼓「噠」，心裡默數 1 & 2 & 3 & 4 &',
  playStep({ ctx, dest, noiseBuffer, stepInBar, time }) {
    if (stepInBar === 0) playKick(ctx, dest, time, true);
    else if (stepInBar === 4) playKick(ctx, dest, time, false);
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

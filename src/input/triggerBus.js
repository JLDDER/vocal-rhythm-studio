/**
 * Pluggable Input Trigger Bus.
 * Decouples HOW a singer signals their vocal entry (touch pad, Spacebar, or future V2 Microphone Onset Detector)
 * from timing evaluation and UI rendering.
 */

export class TriggerBus {
  constructor(getTimestampSec) {
    this.getTimestampSec = getTimestampSec;
    this.handlers = new Set();
    this.activeSources = new Map();
  }

  onTrigger(handler) {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  emit({ source, timestampSec = null, confidence = 1.0 }) {
    const ts = Number.isFinite(timestampSec) ? timestampSec : this.getTimestampSec();
    const event = { source, timestampSec: ts, confidence };
    this.handlers.forEach((fn) => fn(event));
  }

  registerSource(id, attachFn) {
    this.unregisterSource(id);
    const cleanup = attachFn((payload) => this.emit({ source: id, ...payload }));
    this.activeSources.set(id, typeof cleanup === 'function' ? cleanup : () => {});
  }

  unregisterSource(id) {
    const cleanup = this.activeSources.get(id);
    if (cleanup) {
      cleanup();
      this.activeSources.delete(id);
    }
  }

  destroy() {
    for (const cleanup of this.activeSources.values()) {
      cleanup();
    }
    this.activeSources.clear();
    this.handlers.clear();
  }
}

/**
 * Standard pointerdown touch/mouse trigger (eliminates 60–130ms mouseup/click release delay).
 */
export function createPointerPadSource(buttonEl) {
  return (emit) => {
    const onPointerDown = (e) => {
      e.preventDefault();
      emit({ confidence: 1.0 });
      buttonEl.blur();
    };
    const onKeyDown = (e) => {
      if (e.code === 'Enter' && !e.repeat) {
        e.preventDefault();
        emit({ confidence: 1.0 });
      }
    };
    buttonEl.addEventListener('pointerdown', onPointerDown);
    buttonEl.addEventListener('keydown', onKeyDown);
    return () => {
      buttonEl.removeEventListener('pointerdown', onPointerDown);
      buttonEl.removeEventListener('keydown', onKeyDown);
    };
  };
}

/**
 * Standard Spacebar keyboard trigger (ignores held key-repeat).
 */
export function createSpacebarSource(win, { isPlaying, onStart }) {
  return (emit) => {
    const onKeyDown = (e) => {
      if (e.code !== 'Space') return;
      const tag = win.document?.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      if (e.repeat) return;
      if (isPlaying()) emit({ confidence: 1.0 });
      else if (onStart) onStart();
    };
    win.addEventListener('keydown', onKeyDown);
    return () => win.removeEventListener('keydown', onKeyDown);
  };
}

/**
 * V2 Extension Contract: Microphone Vocal Onset Trigger.
 * Future implementation attaches an AudioWorklet / AnalyserNode energy-flux detector
 * and calls `emit({ timestampSec, confidence })` whenever the singer starts phonating.
 */
export const MIC_ONSET_CONTRACT = Object.freeze({
  id: 'mic',
  version: '2.0-planned',
  emits: '{ source: "mic", timestampSec: number, confidence: 0..1 }',
});

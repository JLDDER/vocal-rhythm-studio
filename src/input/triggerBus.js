/**
 * Pluggable Input Trigger Bus.
 * v2.0 improvement: uses hardware DOM event.timeStamp to subtract main-thread queue lag
 * so touch/keyboard timestamps reflect the exact millisecond of physical contact.
 */

function computeEventAgeSec(domEvent) {
  if (!domEvent || typeof domEvent.timeStamp !== 'number' || domEvent.timeStamp <= 0) {
    return 0;
  }
  if (typeof performance === 'undefined' || typeof performance.now !== 'function') {
    return 0;
  }
  const ageMs = performance.now() - domEvent.timeStamp;
  // Guard against synthetic events or cross-epoch timestamps on older engines
  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > 80) {
    return 0;
  }
  return ageMs / 1000;
}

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

  emit({ source, timestampSec = null, eventAgeSec = 0, confidence = 1.0 }) {
    const rawNow = Number.isFinite(timestampSec) ? timestampSec : this.getTimestampSec();
    const ts = Math.max(0, rawNow - Math.max(0, Number(eventAgeSec) || 0));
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

export function createPointerPadSource(buttonEl) {
  return (emit) => {
    const onPointerDown = (e) => {
      const eventAgeSec = computeEventAgeSec(e);
      e.preventDefault();
      emit({ eventAgeSec, confidence: 1.0 });
      buttonEl.blur();
    };
    const onKeyDown = (e) => {
      if (e.code === 'Enter' && !e.repeat) {
        const eventAgeSec = computeEventAgeSec(e);
        e.preventDefault();
        emit({ eventAgeSec, confidence: 1.0 });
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

export function createSpacebarSource(win, { isPlaying, onStart }) {
  return (emit) => {
    const onKeyDown = (e) => {
      if (e.code !== 'Space') return;
      const tag = win.document?.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      if (e.repeat) return;
      const eventAgeSec = computeEventAgeSec(e);
      if (isPlaying()) emit({ eventAgeSec, confidence: 1.0 });
      else if (onStart) onStart();
    };
    win.addEventListener('keydown', onKeyDown);
    return () => win.removeEventListener('keydown', onKeyDown);
  };
}

export const MIC_ONSET_CONTRACT = Object.freeze({
  id: 'mic',
  version: '2.0-planned',
  emits: '{ source: "mic", timestampSec: number, confidence: 0..1 }',
});

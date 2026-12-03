/**
 * Meter-agnostic Web Audio lookahead scheduler + synchronized visual queue.
 * Fixes:
 * - Only clears scheduledByStep when timing geometry (bpm/meter/bars) actually changes
 * - Safe 120ms default lead-in so Beat 1 negative pre-roll (e.g. Guitar -16ms) is never clipped
 * - Runaway-clamp protection when mobile devices wake from sleep/background
 */

export class RhythmClock {
  constructor({
    getNowSec,
    getOutputLatencySec = () => 0,
    onScheduleStep,
    onVisualStep,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
    requestFrame = (fn) => requestAnimationFrame(fn),
    cancelFrame = (id) => cancelAnimationFrame(id),
  }) {
    this.getNowSec = getNowSec;
    this.getOutputLatencySec = getOutputLatencySec;
    this.onScheduleStep = onScheduleStep;
    this.onVisualStep = onVisualStep;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.requestFrame = requestFrame;
    this.cancelFrame = cancelFrame;

    this.bpm = 92;
    this.beatsPerBar = 4;
    this.subPerBeat = 2;
    this.barsPerCycle = 2;

    this.lookaheadSec = 0.14;
    this.schedulerIntervalMs = 25;
    this.maxDriftSec = 0.45;

    this.running = false;
    this.nextStep = 0;
    this.nextStepTime = 0;
    this.lastVisualStep = -1;
    this.visualQueue = [];
    this.scheduledByStep = new Map();
    this.timerId = null;
    this.rafId = null;
  }

  getStepsPerBar() {
    return this.beatsPerBar * this.subPerBeat;
  }

  getCycleSteps() {
    return this.getStepsPerBar() * this.barsPerCycle;
  }

  getStepDurationSec() {
    return 60 / this.bpm / this.subPerBeat;
  }

  /**
   * Updates clock geometry. Returns true if timing actually changed.
   * Crucially leaves scheduledByStep intact when unrelated UI state triggers sync!
   */
  configure({ bpm, beatsPerBar, subPerBeat, barsPerCycle } = {}) {
    let changed = false;
    const prevCycle = this.getCycleSteps();

    if (Number.isFinite(bpm) && bpm !== this.bpm) {
      this.bpm = bpm;
      changed = true;
    }
    if (Number.isFinite(beatsPerBar) && beatsPerBar !== this.beatsPerBar) {
      this.beatsPerBar = beatsPerBar;
      changed = true;
    }
    if (Number.isFinite(subPerBeat) && subPerBeat !== this.subPerBeat) {
      this.subPerBeat = subPerBeat;
      changed = true;
    }
    if (Number.isFinite(barsPerCycle) && barsPerCycle !== this.barsPerCycle) {
      this.barsPerCycle = barsPerCycle;
      changed = true;
    }

    if (!changed) return false;

    const nextCycle = this.getCycleSteps();
    if (nextCycle !== prevCycle) {
      this.nextStep = this.nextStep % nextCycle;
    }
    this.scheduledByStep.clear();
    return true;
  }

  start(leadInSec = 0.12) {
    this.stop();
    this.running = true;
    this.nextStep = 0;
    this.nextStepTime = this.getNowSec() + Math.max(0.06, leadInSec);
    this.lastVisualStep = -1;
    this.visualQueue = [];
    this.scheduledByStep.clear();
    this._tickScheduler();
    this._tickVisual();
  }

  stop() {
    this.running = false;
    if (this.timerId !== null) {
      this.clearTimer(this.timerId);
      this.timerId = null;
    }
    if (this.rafId !== null) {
      this.cancelFrame(this.rafId);
      this.rafId = null;
    }
    this.visualQueue = [];
    this.scheduledByStep.clear();
    this.lastVisualStep = -1;
  }

  getTargetTimestamps(targetCycleStep) {
    return this.getTargetTimestampsForSteps([targetCycleStep]);
  }

  /**
   * Returns all candidate audio timestamps (past buffered + next upcoming)
   * across one or more target cycle steps (e.g., every bar's Beat 1, or every main beat).
   */
  getTargetTimestampsForSteps(targetCycleSteps) {
    const cycleSteps = this.getCycleSteps();
    const stepDur = this.getStepDurationSec();
    const out = [];

    for (const rawStep of targetCycleSteps) {
      const normalized = ((rawStep % cycleSteps) + cycleSteps) % cycleSteps;
      const past = this.scheduledByStep.get(normalized);
      if (past && past.length) out.push(...past);
      const stepsAhead = (normalized - this.nextStep + cycleSteps) % cycleSteps;
      out.push(this.nextStepTime + stepsAhead * stepDur);
    }

    return out;
  }

  _tickScheduler() {
    if (!this.running) return;
    const now = this.getNowSec();

    // Guard against mobile background/sleep drift: never burst-fire missed notes
    if (now - this.nextStepTime > this.maxDriftSec) {
      this.nextStepTime = now + 0.08;
      this.visualQueue = [];
      this.scheduledByStep.clear();
    }

    const cycleSteps = this.getCycleSteps();
    const stepsPerBar = this.getStepsPerBar();
    const stepDur = this.getStepDurationSec();

    while (this.nextStepTime < now + this.lookaheadSec) {
      const cycleStep = this.nextStep;
      const barIndex = Math.floor(cycleStep / stepsPerBar);
      const stepInBar = cycleStep % stepsPerBar;
      const time = this.nextStepTime;

      const list = this.scheduledByStep.get(cycleStep) || [];
      list.push(time);
      if (list.length > 6) list.shift();
      this.scheduledByStep.set(cycleStep, list);

      if (this.onScheduleStep) {
        this.onScheduleStep({ cycleStep, barIndex, stepInBar, time, stepDur });
      }
      this.visualQueue.push({ cycleStep, barIndex, stepInBar, time });

      this.nextStepTime += stepDur;
      this.nextStep = (this.nextStep + 1) % cycleSteps;
    }

    this.timerId = this.setTimer(() => this._tickScheduler(), this.schedulerIntervalMs);
  }

  _tickVisual() {
    if (!this.running) return;
    const now = this.getNowSec();
    const latency = Math.max(0, Number(this.getOutputLatencySec()) || 0);
    let latest = null;

    while (this.visualQueue.length && this.visualQueue[0].time + latency <= now) {
      latest = this.visualQueue.shift();
    }

    if (latest && latest.cycleStep !== this.lastVisualStep) {
      this.lastVisualStep = latest.cycleStep;
      if (this.onVisualStep) {
        this.onVisualStep(latest);
      }
    }

    this.rafId = this.requestFrame(() => this._tickVisual());
  }
}

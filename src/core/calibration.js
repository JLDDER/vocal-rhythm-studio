/**
 * 5-Second Hardware + Earphone + Human NMA Calibration Controller.
 * Schedules 10 crisp 100 BPM (600 ms) woodblock clicks:
 * - Beats 1–2: Listen & lock in
 * - Beats 3–10: Tap along (8 beats) -> computes median raw offset vs audio engine clock
 * Pure logic — works cleanly in both browser and Node unit tests.
 */

import { computeCalibrationFromOffsets, evaluateIntervals } from './evaluator.js';

export const CAL_BPM = 100;
export const CAL_BEAT_SEC = 60 / CAL_BPM; // 0.6s
export const CAL_PREP_BEATS = 2;
export const CAL_MEASURE_BEATS = 8;
export const CAL_TOTAL_BEATS = CAL_PREP_BEATS + CAL_MEASURE_BEATS;

export class CalibrationSession {
  constructor({
    getNowSec,
    getSystemLatencySec = () => 0,
    onScheduleBeat,
    onProgress,
    onComplete,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
  }) {
    this.getNowSec = getNowSec;
    this.getSystemLatencySec = getSystemLatencySec;
    this.onScheduleBeat = onScheduleBeat;
    this.onProgress = onProgress;
    this.onComplete = onComplete;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;

    this.active = false;
    this.beatTimes = [];
    this.taps = [];
    this.offsetsMs = [];
    this.scoredIndices = new Set();
    this.timers = [];
  }

  start(leadInSec = 0.25) {
    this.stop();
    this.active = true;
    this.taps = [];
    this.offsetsMs = [];
    this.scoredIndices = new Set();
    this.beatTimes = [];

    const now = this.getNowSec();
    const t0 = now + leadInSec;
    const sysLat = this.getSystemLatencySec();

    for (let i = 0; i < CAL_TOTAL_BEATS; i++) {
      const t = t0 + i * CAL_BEAT_SEC;
      this.beatTimes.push(t);
      if (this.onScheduleBeat) {
        this.onScheduleBeat({ index: i, time: t, isAccent: i % 4 === 0, isPrep: i < CAL_PREP_BEATS });
      }

      const visualDelayMs = Math.max(0, (t + sysLat - now) * 1000);
      const id = this.setTimer(() => {
        if (!this.active) return;
        if (this.onProgress) {
          this.onProgress({
            beatIndex: i,
            totalBeats: CAL_TOTAL_BEATS,
            prepBeats: CAL_PREP_BEATS,
            tapCount: this.offsetsMs.length,
            phase: i < CAL_PREP_BEATS ? 'prep' : 'tap',
          });
        }
      }, visualDelayMs);
      this.timers.push(id);
    }

    // Auto-finish shortly after the final beat
    const endDelayMs = ((t0 + CAL_TOTAL_BEATS * CAL_BEAT_SEC + sysLat - now) + 0.35) * 1000;
    this.timers.push(this.setTimer(() => this.finish(), Math.max(200, endDelayMs)));

    if (this.onProgress) {
      this.onProgress({
        beatIndex: -1,
        totalBeats: CAL_TOTAL_BEATS,
        prepBeats: CAL_PREP_BEATS,
        tapCount: 0,
        phase: 'ready',
      });
    }
  }

  recordTap(timestampSec) {
    if (!this.active || this.beatTimes.length === 0) return null;
    const sysLat = this.getSystemLatencySec();

    // Find nearest beat timestamp (measuring residual offset AFTER system latency)
    let bestIdx = -1;
    let bestDiffSec = Infinity;
    for (let i = 0; i < this.beatTimes.length; i++) {
      const diff = timestampSec - (this.beatTimes[i] + sysLat);
      if (Math.abs(diff) < Math.abs(bestDiffSec)) {
        bestDiffSec = diff;
        bestIdx = i;
      }
    }

    if (Math.abs(bestDiffSec) > CAL_BEAT_SEC * 0.48) return null;
    if (this.scoredIndices.has(bestIdx)) return null;

    this.taps.push(timestampSec);
    // Strictly score beats 3..10 (indices 2..9) to match "前 2 拍先聽，第 3 拍起點 8 下"
    if (bestIdx >= CAL_PREP_BEATS) {
      this.scoredIndices.add(bestIdx);
      this.offsetsMs.push(Math.round(bestDiffSec * 1000));
    }

    if (this.onProgress) {
      this.onProgress({
        beatIndex: bestIdx,
        totalBeats: CAL_TOTAL_BEATS,
        prepBeats: CAL_PREP_BEATS,
        tapCount: this.offsetsMs.length,
        phase: bestIdx < CAL_PREP_BEATS ? 'prep' : 'tap',
      });
    }

    if (this.offsetsMs.length >= CAL_MEASURE_BEATS) {
      this.timers.push(this.setTimer(() => this.finish(), 140));
    }

    return Math.round(bestDiffSec * 1000);
  }

  finish() {
    if (!this.active) return null;
    const tapsCopy = [...this.taps];
    const offsetsCopy = [...this.offsetsMs];
    this.stop();

    const cal = computeCalibrationFromOffsets(offsetsCopy);
    const iti = evaluateIntervals({
      tapTimestampsSec: tapsCopy,
      beatDurationSec: CAL_BEAT_SEC,
    });

    const result = {
      ...cal,
      jitterMs: iti.jitterMs,
      steadinessLabel: iti.steadinessLabel,
    };

    if (this.onComplete) this.onComplete(result);
    return result;
  }

  stop() {
    this.active = false;
    this.timers.forEach((id) => this.clearTimer(id));
    this.timers = [];
  }
}

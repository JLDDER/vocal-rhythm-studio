/**
 * 8+8 Synchronization-Continuation Rhythm Test (inspired by pitch.termcavetw.com & Repp 2005).
 * Phase 1 (Sync): 8 audible beats — tap along to lock into the tempo.
 * Phase 2 (Continuation): Sound stops — tap 8 more beats on your own at the exact same speed.
 * Scores Jitter (±ms) and Tempo Drift (%) — 100% immune to phone speaker/touch/Bluetooth latency!
 */

import { evaluateIntervals, computeMedian } from './evaluator.js';

export const SYNC_BEATS = 8;
export const CONT_BEATS = 8;

export class ContinuationSession {
  constructor({
    getNowSec,
    getOutputLatencySec = () => 0,
    onScheduleBeat,
    onProgress,
    onComplete,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
  }) {
    this.getNowSec = getNowSec;
    this.getOutputLatencySec = getOutputLatencySec;
    this.onScheduleBeat = onScheduleBeat;
    this.onProgress = onProgress;
    this.onComplete = onComplete;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;

    this.active = false;
    this.bpm = 100;
    this.beatDurSec = 0.6;
    this.t0 = 0;
    this.lastBeatHeardSec = 0;
    this.beatTimes = [];
    this.taps = [];
    this.heardBeatsCount = 0;
    this.timers = [];
    this.lastTapSec = 0;
  }

  start({ bpm = 100, leadInSec = 0.6 } = {}) {
    this.stop();
    this.active = true;
    this.bpm = bpm;
    this.beatDurSec = 60 / bpm;
    this.taps = [];
    this.beatTimes = [];
    this.heardBeatsCount = 0;
    this.lastTapSec = 0;

    const now = this.getNowSec();
    const outLat = this.getOutputLatencySec();
    this.t0 = now + leadInSec;
    this.lastBeatHeardSec = this.t0 + (SYNC_BEATS - 1) * this.beatDurSec + outLat;

    for (let i = 0; i < SYNC_BEATS; i++) {
      const t = this.t0 + i * this.beatDurSec;
      this.beatTimes.push(t);
      if (this.onScheduleBeat) {
        this.onScheduleBeat({ index: i, time: t, isAccent: i % 4 === 0 });
      }

      const visualDelayMs = Math.max(0, (t + outLat - now) * 1000);
      this.timers.push(this.setTimer(() => {
        if (!this.active) return;
        this.heardBeatsCount = i + 1;
        this._emitProgress(i === 0 ? 'sync' : 'sync');
      }, visualDelayMs));
    }

    // Enter silent continuation phase right after beat 8
    const keepDelayMs = Math.max(0, (this.t0 + SYNC_BEATS * this.beatDurSec + outLat - now) * 1000);
    this.timers.push(this.setTimer(() => {
      if (!this.active) return;
      this._emitProgress('continue');
    }, keepDelayMs));

    // Early guard if user stopped tapping completely after sound stopped
    const noContDelayMs = ((this.lastBeatHeardSec - now) + Math.max(2.2, this.beatDurSec * 3.5)) * 1000;
    this.timers.push(this.setTimer(() => {
      if (!this.active) return;
      if (this._counts().cont === 0) this.finish();
    }, Math.max(500, noContDelayMs)));

    // Hard ceiling timeout
    const maxDelayMs = ((this.t0 + (SYNC_BEATS + CONT_BEATS + 3) * this.beatDurSec + outLat - now)) * 1000;
    this.timers.push(this.setTimer(() => this._checkIdleTimeout(), Math.max(1000, maxDelayMs)));

    this._emitProgress('ready');
  }

  _counts() {
    const boundary = this.lastBeatHeardSec + this.beatDurSec * 0.5;
    const startBound = this.t0 + this.getOutputLatencySec() - this.beatDurSec * 0.5;
    let sync = 0;
    let cont = 0;
    for (const x of this.taps) {
      if (x > boundary) cont += 1;
      else if (x >= startBound) sync += 1;
    }
    return {
      sync: Math.min(sync, SYNC_BEATS),
      cont: Math.min(cont, CONT_BEATS),
    };
  }

  _emitProgress(phase) {
    if (!this.onProgress) return;
    const c = this._counts();
    this.onProgress({
      phase,
      heardBeats: this.heardBeatsCount,
      syncTaps: c.sync,
      contTaps: c.cont,
      syncTotal: SYNC_BEATS,
      contTotal: CONT_BEATS,
    });
  }

  _checkIdleTimeout() {
    if (!this.active) return;
    const now = this.getNowSec();
    if (this.lastTapSec > 0 && now - this.lastTapSec < 1.4) {
      this.timers.push(this.setTimer(() => this._checkIdleTimeout(), 900));
      return;
    }
    this.finish();
  }

  recordTap(timestampSec) {
    if (!this.active) return;
    if (this.lastTapSec > 0 && timestampSec - this.lastTapSec < 0.12) return;
    this.taps.push(timestampSec);
    this.lastTapSec = timestampSec;
    const c = this._counts();
    this._emitProgress(c.cont > 0 ? 'continue' : 'sync');

    if (c.cont >= CONT_BEATS) {
      this.timers.push(this.setTimer(() => this.finish(), 120));
    }
  }

  finish() {
    if (!this.active) return null;
    const tapsCopy = [...this.taps];
    const counts = this._counts();
    const boundary = this.lastBeatHeardSec + this.beatDurSec * 0.5;
    const beatDur = this.beatDurSec;
    const outLat = this.getOutputLatencySec();
    const beatTimesCopy = [...this.beatTimes];
    this.stop();

    const iti = evaluateIntervals({
      tapTimestampsSec: tapsCopy,
      beatDurationSec: beatDur,
      continuationBoundarySec: boundary,
    });

    if (!iti.valid || iti.intervalCount < 6 || iti.contIntervalCount < 3) {
      const reason = counts.cont < 4
        ? `同步段點了 ${counts.sync} 下，聲音停掉後只點了 ${counts.cont} 下。節拍消失後請照原本速度繼續點 8 下！`
        : `點擊間隔差異太大無法量測（同步 ${counts.sync} 下、續拍 ${counts.cont} 下），請穩穩跟著每拍再試一次。`;
      const failRes = { valid: false, reason, counts };
      if (this.onComplete) this.onComplete(failRes);
      return failRes;
    }

    // Also compute sync-phase median phase offset (useful optional hint if user wants to calibrate!)
    const syncOffsetsMs = [];
    for (const tap of tapsCopy) {
      if (tap > boundary) break;
      let best = Infinity;
      for (const bt of beatTimesCopy) {
        const d = tap - (bt + outLat);
        if (Math.abs(d) < Math.abs(best)) best = d;
      }
      if (Math.abs(best) < beatDur * 0.45) syncOffsetsMs.push(Math.round(best * 1000));
    }

    const result = {
      valid: true,
      counts,
      bpm: this.bpm,
      jitterMs: iti.jitterMs,
      meanIntervalMs: iti.meanIntervalMs,
      driftPct: iti.driftPct,
      steadinessLabel: iti.steadinessLabel,
      driftLabel: iti.driftLabel,
      syncMedianOffsetMs: syncOffsetsMs.length >= 4 ? Math.round(computeMedian(syncOffsetsMs)) : null,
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

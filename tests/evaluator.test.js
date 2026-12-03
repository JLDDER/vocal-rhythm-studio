import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOLERANCE_TIERS,
  evaluateTiming,
  evaluateIntervals,
  computeMedian,
  computeAverageOffsetMs,
  computeCalibrationFromOffsets,
  suggestLatencyCalibration,
} from '../src/core/evaluator.js';
import { CalibrationSession, CAL_BEAT_SEC } from '../src/core/calibration.js';
import { ContinuationSession } from '../src/core/continuation.js';

test('evaluateTiming scores perfect and musically on-beat (good) hits accurately', () => {
  const exact = evaluateTiming({
    triggerTimeSec: 2.04,
    targetTimestamps: [1.0, 2.0, 3.0],
    outputLatencySec: 0.04,
    thresholds: TOLERANCE_TIERS.standard,
  });
  assert.equal(exact.diffMs, 0);
  assert.equal(exact.zone, 'perfect');
  assert.equal(exact.isHit, true);

  // +58ms is within ±70ms standard vocal on-beat tier -> 'good' and counts as hit!
  const good = evaluateTiming({
    triggerTimeSec: 2.058,
    targetTimestamps: [1.0, 2.0, 3.0],
    outputLatencySec: 0,
    thresholds: TOLERANCE_TIERS.standard,
  });
  assert.equal(good.diffMs, 58);
  assert.equal(good.zone, 'good');
  assert.equal(good.isHit, true);

  // Same +58ms under strict ±45ms tier -> 'close' (not hit)
  const strictClose = evaluateTiming({
    triggerTimeSec: 2.058,
    targetTimestamps: [1.0, 2.0, 3.0],
    outputLatencySec: 0,
    thresholds: TOLERANCE_TIERS.strict,
  });
  assert.equal(strictClose.zone, 'close');
  assert.equal(strictClose.isHit, false);
});

test('evaluateTiming detects early rush, late drag, and extreme misses', () => {
  const early = evaluateTiming({
    triggerTimeSec: 1.91,
    targetTimestamps: [1.0, 2.0],
    outputLatencySec: 0,
    thresholds: TOLERANCE_TIERS.standard,
  });
  assert.equal(early.diffMs, -90);
  assert.equal(early.zone, 'close');
  assert.equal(early.direction, 'early');
  assert.equal(early.isHit, false);

  const late = evaluateTiming({
    triggerTimeSec: 2.21,
    targetTimestamps: [1.0, 2.0],
    outputLatencySec: 0.03,
    thresholds: TOLERANCE_TIERS.standard,
  });
  assert.equal(late.diffMs, 180);
  assert.equal(late.zone, 'far');
  assert.equal(late.direction, 'late');

  const miss = evaluateTiming({
    triggerTimeSec: 2.6,
    targetTimestamps: [2.0, 4.0],
    outputLatencySec: 0,
    thresholds: TOLERANCE_TIERS.standard,
  });
  assert.equal(miss.zone, 'miss');
  assert.equal(miss.isEvaluated, false);
});

test('evaluateIntervals is 100% immune to constant hardware latency and accurately detects Jitter & Drift', () => {
  // Even with +250ms constant Bluetooth delay, steady 600ms intervals have 0ms Jitter & 0% Drift!
  const btDelay = 0.25;
  const steadyTaps = Array.from({ length: 16 }, (_, i) => 1.0 + btDelay + i * 0.6);
  const res = evaluateIntervals({
    tapTimestampsSec: steadyTaps,
    beatDurationSec: 0.6,
    continuationBoundarySec: 1.0 + btDelay + 7.5 * 0.6,
  });
  assert.equal(res.valid, true);
  assert.equal(res.jitterMs, 0);
  assert.equal(res.driftPct, 0);
  assert.equal(res.steadinessLabel, '樂手級穩度');
  assert.equal(res.driftLabel, '速度極穩');

  // Rushing during silent continuation (540ms instead of 600ms -> -10% drift)
  const rushing = [];
  let t = 1.0;
  for (let i = 0; i < 8; i++) { rushing.push(t); t += 0.6; }
  const boundary = rushing[7] + 0.3;
  for (let i = 0; i < 8; i++) { rushing.push(t); t += 0.54; }
  const rushRes = evaluateIntervals({
    tapTimestampsSec: rushing,
    beatDurationSec: 0.6,
    continuationBoundarySec: boundary,
  });
  assert.equal(rushRes.valid, true);
  assert.ok(rushRes.driftPct < -5, `expected rushing < -5%, got ${rushRes.driftPct}`);
  assert.ok(rushRes.driftLabel.includes('越打越快'));
});

test('computeMedian & computeCalibrationFromOffsets resist warm-up outliers and reject erratic tapping', () => {
  assert.equal(computeMedian([10, 50, 20]), 20);
  assert.equal(computeMedian([10, 20, 30, 40]), 25);

  // First warm-up tap is +210ms outlier; next 7 taps cluster around +135ms -> median = 135ms
  const cal = computeCalibrationFromOffsets([210, 132, 138, 134, 136, 135, 139, 133]);
  assert.equal(cal.valid, true);
  assert.equal(cal.calibratedOffsetMs, 135);
  assert.equal(cal.sampleCount, 7);

  // Erratic spread (> 65ms MAD) is rejected cleanly
  const bad = computeCalibrationFromOffsets([-120, 140, -90, 180, -110, 160]);
  assert.equal(bad.valid, false);
  assert.ok(bad.reason.includes('分散'));

  // Too few taps rejected
  const few = computeCalibrationFromOffsets([20, 25, 22]);
  assert.equal(few.valid, false);
});

test('computeAverageOffsetMs and suggestLatencyCalibration detect steady lag', () => {
  assert.equal(computeAverageOffsetMs([-20, 0, 20]), 0);
  assert.equal(computeAverageOffsetMs([120, 140, 130]), 130);

  const bluetooth = suggestLatencyCalibration([134, 148, 139, 142], 0);
  assert.ok(bluetooth);
  assert.equal(bluetooth.suggestedOffsetMs, 140);

  const erratic = suggestLatencyCalibration([60, 180, 90, 210], 0);
  assert.equal(erratic, null);
});

test('CalibrationSession measures Beats 3..10, ignores prep & double taps, and solves device offset', () => {
  let fakeNow = 2.0;
  const scheduled = [];
  let completed = null;

  const cal = new CalibrationSession({
    getNowSec: () => fakeNow,
    getSystemLatencySec: () => 0.02,
    onScheduleBeat: (ev) => scheduled.push(ev),
    onComplete: (res) => { completed = res; },
    setTimer: () => 1,
    clearTimer: () => {},
  });

  cal.start(0.25);
  assert.equal(scheduled.length, 10);

  // Simulate user with +80ms extra Bluetooth latency beyond system 20ms (total +100ms after raw beat)
  // User accidentally taps Beat 1 (prep) -> should NOT be scored
  cal.recordTap(scheduled[0].time + 0.10);
  assert.equal(cal.offsetsMs.length, 0);

  // User taps Beats 3..10 (indices 2..9) steadily at +80ms residual (+100ms after raw beat)
  for (let i = 2; i < 10; i++) {
    cal.recordTap(scheduled[i].time + 0.10);
    // Accidental double-tap 25ms later on same beat must be ignored!
    cal.recordTap(scheduled[i].time + 0.125);
  }
  assert.equal(cal.offsetsMs.length, 8);

  const result = cal.finish();
  assert.equal(result.valid, true);
  assert.equal(result.calibratedOffsetMs, 80);
  assert.equal(completed.calibratedOffsetMs, 80);
  assert.equal(CAL_BEAT_SEC, 0.6);
});

test('ContinuationSession scores 8 sync + 8 silent continuation taps and rejects incomplete runs', () => {
  let fakeNow = 1.0;
  const scheduled = [];
  let completed = null;

  const cont = new ContinuationSession({
    getNowSec: () => fakeNow,
    getOutputLatencySec: () => 0.03,
    onScheduleBeat: (ev) => scheduled.push(ev),
    onComplete: (res) => { completed = res; },
    setTimer: () => 1,
    clearTimer: () => {},
  });

  cont.start({ bpm: 100, leadInSec: 0.5 });
  assert.equal(scheduled.length, 8);

  // Tap 8 sync + 8 continuation beats steadily every 600ms (with 50ms constant human/device shift)
  for (let i = 0; i < 16; i++) {
    const tapTime = scheduled[0].time + 0.08 + i * 0.6;
    cont.recordTap(tapTime);
    // Double-tap bounce 40ms later should be debounced
    cont.recordTap(tapTime + 0.04);
  }

  const res = cont.finish();
  assert.equal(res.valid, true);
  assert.equal(res.counts.sync, 8);
  assert.equal(res.counts.cont, 8);
  assert.equal(res.jitterMs, 0);
  assert.equal(res.driftPct, 0);
  assert.equal(completed.valid, true);

  // Test failure when user stops tapping after sound stops
  cont.start({ bpm: 100, leadInSec: 0.5 });
  for (let i = 0; i < 8; i++) {
    cont.recordTap(scheduled[0].time + 0.03 + i * 0.6);
  }
  const fail = cont.finish();
  assert.equal(fail.valid, false);
  assert.ok(fail.reason.includes('繼續點'));
});

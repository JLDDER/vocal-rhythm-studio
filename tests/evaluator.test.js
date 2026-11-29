import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOLERANCE_TIERS,
  evaluateTiming,
  computeAverageOffsetMs,
  suggestLatencyCalibration,
} from '../src/core/evaluator.js';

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

test('computeAverageOffsetMs and suggestLatencyCalibration detect steady lag', () => {
  assert.equal(computeAverageOffsetMs([-20, 0, 20]), 0);
  assert.equal(computeAverageOffsetMs([120, 140, 130]), 130);

  const bluetooth = suggestLatencyCalibration([134, 148, 139, 142], 0);
  assert.ok(bluetooth);
  assert.equal(bluetooth.suggestedOffsetMs, 140);

  const erratic = suggestLatencyCalibration([60, 180, 90, 210], 0);
  assert.equal(erratic, null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTiming, suggestLatencyCalibration } from '../src/core/evaluator.js';

test('evaluateTiming scores dead-center hit as perfect with 0ms offset', () => {
  const res = evaluateTiming({
    triggerTimeSec: 2.04,
    targetTimestamps: [1.0, 2.0, 3.0],
    outputLatencySec: 0.04,
  });
  assert.equal(res.diffMs, 0);
  assert.equal(res.zone, 'perfect');
  assert.equal(res.direction, 'exact');
  assert.equal(res.meterPct, 50);
  assert.equal(res.isEvaluated, true);
});

test('evaluateTiming detects early rush and late drag around nearest target', () => {
  const early = evaluateTiming({
    triggerTimeSec: 1.92,
    targetTimestamps: [1.0, 2.0],
    outputLatencySec: 0,
  });
  assert.equal(early.diffMs, -80);
  assert.equal(early.zone, 'close');
  assert.equal(early.direction, 'early');
  assert.ok(early.meterPct < 50);

  const late = evaluateTiming({
    triggerTimeSec: 2.21,
    targetTimestamps: [1.0, 2.0],
    outputLatencySec: 0.03,
  });
  assert.equal(late.diffMs, 180);
  assert.equal(late.zone, 'far');
  assert.equal(late.direction, 'late');
  assert.ok(late.meterPct > 50);
});

test('evaluateTiming flags extreme off-beat tap as miss and excludes from calibration', () => {
  const miss = evaluateTiming({
    triggerTimeSec: 2.6,
    targetTimestamps: [2.0, 4.0],
    outputLatencySec: 0,
  });
  assert.equal(miss.zone, 'miss');
  assert.equal(miss.isEvaluated, false);
});

test('suggestLatencyCalibration detects consistent Bluetooth lag and ignores erratic taps', () => {
  const bluetooth = suggestLatencyCalibration([134, 148, 139, 142], 0);
  assert.ok(bluetooth);
  assert.equal(bluetooth.suggestedOffsetMs, 140);

  // Erratic rhythm (spread > 90ms) must NOT suggest calibration
  const erratic = suggestLatencyCalibration([60, 180, 90, 210], 0);
  assert.equal(erratic, null);

  // Already well-centered taps should not trigger calibration
  const accurate = suggestLatencyCalibration([-12, 8, -5, 14], 0);
  assert.equal(accurate, null);
});

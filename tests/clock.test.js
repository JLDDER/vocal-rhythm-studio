import test from 'node:test';
import assert from 'node:assert/strict';
import { RhythmClock } from '../src/core/clock.js';
import { resolveDrillCueIndices } from '../src/presets/drills.js';

test('RhythmClock supports both 2-bar (16 steps) and 4-bar (32 steps) cycles', () => {
  let fakeNow = 10.0;
  const scheduled = [];
  const clock = new RhythmClock({
    getNowSec: () => fakeNow,
    onScheduleStep: (ev) => scheduled.push(ev),
    onVisualStep: () => {},
    setTimer: () => 1,
    clearTimer: () => {},
    requestFrame: () => 1,
    cancelFrame: () => {},
  });

  clock.configure({ bpm: 120, beatsPerBar: 4, subPerBeat: 2, barsPerCycle: 4 });
  assert.equal(clock.getStepsPerBar(), 8);
  assert.equal(clock.getCycleSteps(), 32);
  assert.equal(clock.getStepDurationSec(), 0.25);

  clock.start(0.05);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].cycleStep, 0);
  assert.equal(scheduled[0].barIndex, 0);

  // Advance time by 0.5s -> should schedule next two 0.25s steps cleanly
  fakeNow = 10.55;
  clock._tickScheduler();
  assert.ok(scheduled.length >= 3);
  assert.equal(scheduled[1].stepInBar, 1);
  assert.equal(scheduled[2].stepInBar, 2);

  clock.stop();
});

test('RhythmClock clamps background sleep drift instead of burst-firing missed notes', () => {
  let fakeNow = 1.0;
  const scheduled = [];
  const clock = new RhythmClock({
    getNowSec: () => fakeNow,
    onScheduleStep: (ev) => scheduled.push(ev),
    onVisualStep: () => {},
    setTimer: () => 1,
    clearTimer: () => {},
    requestFrame: () => 1,
    cancelFrame: () => {},
  });

  clock.configure({ bpm: 120, beatsPerBar: 4, subPerBeat: 2, barsPerCycle: 2 });
  clock.start(0.05);
  const countBeforeSleep = scheduled.length;

  // Simulate iPhone locked for 15 seconds then resumed
  fakeNow = 16.0;
  clock._tickScheduler();

  // Should reset nextStepTime near 16.05 and only schedule 1 step (not 60 missed steps!)
  assert.equal(scheduled.length - countBeforeSleep, 1);
  assert.ok(scheduled[scheduled.length - 1].time >= 16.0);
  clock.stop();
});

test('resolveDrillCueIndices handles 4-bar entry, pickup wrap-around, and silent bar', () => {
  const normal4Bar = resolveDrillCueIndices({
    patternKey: 'offbeat',
    barsPerCycle: 4,
    entryBarIndex: 2,
    stepsPerBar: 8,
    muteTest: false,
  });
  assert.equal(normal4Bar.totalSteps, 32);
  assert.equal(normal4Bar.breathCycleStep, 16); // Bar 3 beat 1
  assert.equal(normal4Bar.singCycleStep, 17);   // Bar 3 beat 1&
  assert.equal(normal4Bar.silentBarIndex, -1);

  const pickup2Bar = resolveDrillCueIndices({
    patternKey: 'pickup',
    barsPerCycle: 2,
    entryBarIndex: 1,
    stepsPerBar: 8,
    muteTest: false,
  });
  assert.equal(pickup2Bar.breathCycleStep, 6); // Bar 1 beat 4
  assert.equal(pickup2Bar.singCycleStep, 7);   // Bar 1 beat 4&

  const silent4Bar = resolveDrillCueIndices({
    patternKey: 'offbeat',
    barsPerCycle: 4,
    entryBarIndex: 2,
    stepsPerBar: 8,
    muteTest: true,
  });
  assert.equal(silent4Bar.silentBarIndex, 3); // Bar 4 muted
  assert.equal(silent4Bar.singCycleStep, 0);  // Return on Bar 1 Beat 1

  const everyBeat2Bar = resolveDrillCueIndices({
    patternKey: 'everyBeat',
    barsPerCycle: 2,
    entryBarIndex: 1,
    stepsPerBar: 8,
    muteTest: false,
  });
  assert.equal(everyBeat2Bar.isEveryBeat, true);
  assert.deepEqual(everyBeat2Bar.singBarSteps, [0, 2, 4, 6]);
  assert.deepEqual(everyBeat2Bar.targetCycleSteps, [0, 2, 4, 6, 8, 10, 12, 14]);
});

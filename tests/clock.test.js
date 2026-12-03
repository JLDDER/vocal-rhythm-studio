import test from 'node:test';
import assert from 'node:assert/strict';
import { RhythmClock } from '../src/core/clock.js';
import { resolveDrillCueIndices } from '../src/presets/drills.js';

test('RhythmClock supports both 2-bar (16 steps) and 4-bar (32 steps) cycles with safe 120ms default lead-in', () => {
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

  clock.start(); // defaults to 0.12s lead-in so pre-roll never clips
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].cycleStep, 0);
  assert.equal(scheduled[0].barIndex, 0);
  assert.ok(scheduled[0].time >= 10.119);

  // Advance time by 0.55s -> should schedule next two 0.25s steps cleanly
  fakeNow = 10.65;
  clock._tickScheduler();
  assert.ok(scheduled.length >= 3);
  assert.equal(scheduled[1].stepInBar, 1);
  assert.equal(scheduled[2].stepInBar, 2);

  clock.stop();
});

test('RhythmClock.configure() preserves scheduledByStep when geometry is unchanged (Bug #5 fix)', () => {
  let fakeNow = 5.0;
  const clock = new RhythmClock({
    getNowSec: () => fakeNow,
    onScheduleStep: () => {},
    onVisualStep: () => {},
    setTimer: () => 1,
    clearTimer: () => {},
    requestFrame: () => 1,
    cancelFrame: () => {},
  });

  clock.configure({ bpm: 92, beatsPerBar: 4, subPerBeat: 2, barsPerCycle: 2 });
  clock.start(0.12);
  assert.equal(clock.scheduledByStep.get(0)?.length, 1);
  const before = clock.getTargetTimestampsForSteps([0, 8]);

  // Calling configure() with IDENTICAL values (e.g. from theme/sub-click/checklist toggle) MUST NOT clear history
  const changedSame = clock.configure({ bpm: 92, beatsPerBar: 4, subPerBeat: 2, barsPerCycle: 2 });
  assert.equal(changedSame, false);
  assert.equal(clock.scheduledByStep.get(0)?.length, 1);
  const afterSame = clock.getTargetTimestampsForSteps([0, 8]);
  assert.deepEqual(afterSame, before);

  // Changing BPM actually clears stale timestamps
  const changedBpm = clock.configure({ bpm: 100, beatsPerBar: 4, subPerBeat: 2, barsPerCycle: 2 });
  assert.equal(changedBpm, true);
  assert.equal(clock.scheduledByStep.size, 0);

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
  clock.start(0.12);
  const countBeforeSleep = scheduled.length;

  // Simulate iPhone locked for 15 seconds then resumed
  fakeNow = 16.0;
  clock._tickScheduler();

  // Should reset nextStepTime near 16.06 and only schedule 1 step (not 60 missed steps!)
  assert.equal(scheduled.length - countBeforeSleep, 1);
  assert.ok(scheduled[scheduled.length - 1].time >= 16.0);
  clock.stop();
});

test('resolveDrillCueIndices defaults to scoring EVERY bar (Bug #1 fix) and supports prepBarMode WYSIWYG', () => {
  // Default (prepBarMode: false): tapping Bar 1 Beat 1 AND Bar 2 Beat 1 both score!
  const everyBar2 = resolveDrillCueIndices({
    patternKey: 'downbeat',
    barsPerCycle: 2,
    entryBarIndex: 1,
    stepsPerBar: 8,
    muteTest: false,
    prepBarMode: false,
  });
  assert.equal(everyBar2.prepBarMode, false);
  assert.deepEqual(everyBar2.targetCycleSteps, [0, 8]);
  assert.deepEqual(everyBar2.breathCycleSteps, [15, 7]);
  assert.deepEqual(everyBar2.activeEntryBars, [0, 1]);

  // 4-bar default: every bar's 1& scores
  const everyBar4Offbeat = resolveDrillCueIndices({
    patternKey: 'offbeat',
    barsPerCycle: 4,
    entryBarIndex: 2,
    stepsPerBar: 8,
    muteTest: false,
    prepBarMode: false,
  });
  assert.equal(everyBar4Offbeat.totalSteps, 32);
  assert.deepEqual(everyBar4Offbeat.targetCycleSteps, [1, 9, 17, 25]);
  assert.deepEqual(everyBar4Offbeat.activeEntryBars, [0, 1, 2, 3]);

  // Optional prepBarMode: true -> only entryBarIndex scores, activeEntryBars masks prep bars
  const prepBar4 = resolveDrillCueIndices({
    patternKey: 'offbeat',
    barsPerCycle: 4,
    entryBarIndex: 2,
    stepsPerBar: 8,
    muteTest: false,
    prepBarMode: true,
  });
  assert.equal(prepBar4.prepBarMode, true);
  assert.deepEqual(prepBar4.breathCycleSteps, [16]); // Bar 3 beat 1
  assert.deepEqual(prepBar4.targetCycleSteps, [17]); // Bar 3 beat 1&
  assert.deepEqual(prepBar4.activeEntryBars, [2]);
  assert.equal(prepBar4.silentBarIndex, -1);

  // Pickup wrap-around with prepBarMode: true
  const pickup2Bar = resolveDrillCueIndices({
    patternKey: 'pickup',
    barsPerCycle: 2,
    entryBarIndex: 1,
    stepsPerBar: 8,
    muteTest: false,
    prepBarMode: true,
  });
  assert.deepEqual(pickup2Bar.breathCycleSteps, [6]); // Bar 1 beat 4
  assert.deepEqual(pickup2Bar.targetCycleSteps, [7]); // Bar 1 beat 4&
  assert.deepEqual(pickup2Bar.activeEntryBars, [0]);

  // Mute test overrides to silent final bar & Bar 1 Beat 1 return
  const silent4Bar = resolveDrillCueIndices({
    patternKey: 'offbeat',
    barsPerCycle: 4,
    entryBarIndex: 2,
    stepsPerBar: 8,
    muteTest: true,
  });
  assert.equal(silent4Bar.silentBarIndex, 3);
  assert.deepEqual(silent4Bar.targetCycleSteps, [0]);
  assert.deepEqual(silent4Bar.activeEntryBars, [0]);

  // Every-Beat continuous mode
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

  // 8+8 Continuation Test mode
  const cont = resolveDrillCueIndices({
    patternKey: 'continuation8x8',
    barsPerCycle: 2,
    entryBarIndex: 1,
    stepsPerBar: 8,
    muteTest: false,
  });
  assert.equal(cont.isContinuationTest, true);
  assert.deepEqual(cont.targetCycleSteps, []);
});

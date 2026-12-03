/**
 * Vocal Rhythm Studio v2.0 — Application Orchestrator
 * Coordinates:
 * - Standard practice & Every-Beat mode (RhythmClock + P-Center aligned AudioEngine + live Jitter)
 * - 8+8 Synchronization-Continuation Test (latency-immune Jitter & Tempo Drift)
 * - 5-Second Personal Latency Calibration (auto-solves phone/earphone/NMA zero-point)
 * - WYSIWYG Prep Bar switch & Zero-delay tactile feedback
 */

import { createStore } from './state/store.js';
import { RhythmClock } from './core/clock.js';
import {
  TOLERANCE_TIERS,
  getToleranceTier,
  evaluateTiming,
  evaluateIntervals,
  computeAverageOffsetMs,
  suggestLatencyCalibration,
} from './core/evaluator.js';
import { CalibrationSession } from './core/calibration.js';
import { ContinuationSession } from './core/continuation.js';
import { TriggerBus, createPointerPadSource, createSpacebarSource } from './input/triggerBus.js';
import { AudioEngine, APP_VERSION } from './audio/engine.js';
import { listInstruments, getInstrument } from './audio/instruments/registry.js';
import { PROGRESSIONS, getProgression, getChordForBar } from './presets/progressions.js';
import {
  TIME_SIGNATURES,
  ENTRY_PATTERNS,
  TEMPO_PRESETS,
  DAILY_CHECKLIST,
  resolveDrillCueIndices,
} from './presets/drills.js';
import { SequencerView } from './ui/grid.js';
import { MeterView } from './ui/meter.js';
import { initInstallModal } from './ui/modals.js';
import { ICONS } from './ui/icons.js';

const store = createStore();

// DOM references
const iosAudioEl = document.getElementById('iosPlaybackUnlocker');
const soundCheckBtn = document.getElementById('soundCheckBtn');
const soundCheckLabel = document.getElementById('soundCheckLabel');
const themeBtn = document.getElementById('themeBtn');
const installBtn = document.getElementById('installBtn');
const statusBanner = document.getElementById('statusBanner');
const statusBannerText = document.getElementById('statusBannerText');

const playBtn = document.getElementById('playBtn');
const bpmNumber = document.getElementById('bpmNumber');
const bpmMinus = document.getElementById('bpmMinus');
const bpmPlus = document.getElementById('bpmPlus');
const bpmSlider = document.getElementById('bpmSlider');
const tempoPresetStrip = document.getElementById('tempoPresetStrip');

const instrumentGrid = document.getElementById('instrumentGrid');
const patternGrid = document.getElementById('patternGrid');
const patternNote = document.getElementById('patternNote');
const toleranceGrid = document.getElementById('toleranceGrid');
const progressionGrid = document.getElementById('progressionGrid');

const prepBarSwitch = document.getElementById('prepBarSwitch');
const prepBarDesc = document.getElementById('prepBarDesc');
const muteSwitch = document.getElementById('muteSwitch');
const subClickSwitch = document.getElementById('subClickSwitch');
const subClickDesc = document.getElementById('subClickDesc');
const pingSwitch = document.getElementById('pingSwitch');
const latMinus = document.getElementById('latMinus');
const latPlus = document.getElementById('latPlus');
const latReset = document.getElementById('latReset');
const latValue = document.getElementById('latValue');
const calibrateBtn = document.getElementById('calibrateBtn');
const applyAutoCalBtn = document.getElementById('applyAutoCalBtn');
const checklistEl = document.getElementById('checklist');
const resetChecksBtn = document.getElementById('resetChecksBtn');
const appVersionPill = document.getElementById('appVersionPill');

const installDialog = document.getElementById('installDialog');
const closeInstallDialog = document.getElementById('closeInstallDialog');
const diagGrid = document.getElementById('diagGrid');

// Runtime practice session state
const session = {
  runMode: 'idle', // 'idle' | 'standard' | 'continuation' | 'calibration'
  playSessionId: 0,
  watchdogTimer: null,
  wakeLock: null,
  hits: 0,
  total: 0,
  recentDiffs: [],
  recentTapTimestamps: [],
  suggestedCalMs: null,
  lastVisualStep: null,
};

function isActive() {
  return session.runMode !== 'idle';
}

function showBanner(msg) {
  if (!msg) {
    statusBanner.classList.add('is-hidden');
    return;
  }
  statusBannerText.textContent = msg;
  statusBanner.classList.remove('is-hidden');
}

const audioEngine = new AudioEngine({
  iosAudioEl,
  onStatusChange({ label, ok, detail }) {
    soundCheckLabel.textContent = label;
    soundCheckBtn.classList.toggle('is-ok', Boolean(ok));
    if (detail) showBanner(detail);
    else showBanner('');
  },
});

const sequencerView = new SequencerView({
  barStripEl: document.getElementById('barStrip'),
  barPillsEl: document.getElementById('barPills'),
  cueSummaryEl: document.getElementById('cueSummary'),
  gridEl: document.getElementById('stepGrid'),
  specialStripEl: document.getElementById('specialStrip'),
  liveCueEl: document.getElementById('liveCueLine'),
});

const meterView = new MeterView({
  tapPadEl: document.getElementById('tapPad'),
  tapTitleEl: document.getElementById('tapPadTitle'),
  meterBlockEl: document.getElementById('meterBlock'),
  feedbackEl: document.getElementById('tapFeedback'),
  streakEl: document.getElementById('streakReadout'),
  sweetspotEl: document.getElementById('meterSweetspot'),
  scatterEl: document.getElementById('meterScatter'),
  needleEl: document.getElementById('meterNeedle'),
  calBannerEl: document.getElementById('calBanner'),
  calTextEl: document.getElementById('calText'),
});

function getTotalOutputLatencySec() {
  const s = store.get();
  return Math.max(0, audioEngine.getSystemLatencySec() + s.manualOffsetMs / 1000);
}

function getCurrentCues() {
  const s = store.get();
  const meter = TIME_SIGNATURES['4/4'];
  const prog = getProgression(s.progressionId);
  return resolveDrillCueIndices({
    patternKey: s.patternKey,
    barsPerCycle: prog.bars,
    entryBarIndex: prog.entryBarIndex,
    stepsPerBar: meter.beatsPerBar * meter.subPerBeat,
    subPerBeat: meter.subPerBeat,
    muteTest: s.muteTest,
    prepBarMode: s.prepBarMode,
  });
}

const clock = new RhythmClock({
  getNowSec: () => audioEngine.getNowSec(),
  getOutputLatencySec: () => getTotalOutputLatencySec(),
  onScheduleStep({ barIndex, stepInBar, time }) {
    const s = store.get();
    const cues = getCurrentCues();
    if (barIndex === cues.silentBarIndex) return;

    const chord = getChordForBar(s.progressionId, barIndex);
    audioEngine.playStep({
      instrumentId: s.instrument,
      stepInBar,
      chord,
      time,
      subClickGuide: s.subClickGuide,
    });
  },
  onVisualStep(stepInfo) {
    session.lastVisualStep = stepInfo;
    sequencerView.renderStep(store.get(), stepInfo);
  },
});

const calibrationSession = new CalibrationSession({
  getNowSec: () => audioEngine.getNowSec(),
  getSystemLatencySec: () => audioEngine.getSystemLatencySec(),
  onScheduleBeat: ({ time, isAccent }) => {
    audioEngine.playCalibrationBeat(time, isAccent);
  },
  onProgress: (info) => {
    sequencerView.renderCalibrationProgress(info);
    if (info.tapCount > 0) {
      meterView.showSimpleStatus(`已取樣 ${info.tapCount}/8 拍，保持穩定跟打…`, '');
    }
  },
  onComplete: (result) => {
    session.runMode = 'idle';
    audioEngine.releaseSession();
    releaseWakeLock();
    renderPlayButton();
    calibrateBtn.classList.remove('is-active');
    calibrateBtn.textContent = '5 秒自動校準延遲';

    if (result.valid) {
      store.update({ manualOffsetMs: result.calibratedOffsetMs });
      sequencerView.renderCalibrationResult(result);
      const sign = result.calibratedOffsetMs >= 0 ? '+' : '';
      meterView.showSimpleStatus(
        `校準完成：已自動套用 ${sign}${result.calibratedOffsetMs} ms`,
        Number.isFinite(result.jitterMs) ? `穩度 ±${result.jitterMs}ms` : ''
      );
    } else {
      sequencerView.renderCalibrationResult(result);
      meterView.showSimpleStatus(result.reason, '');
    }
  },
});

const continuationSession = new ContinuationSession({
  getNowSec: () => audioEngine.getNowSec(),
  getOutputLatencySec: () => getTotalOutputLatencySec(),
  onScheduleBeat: ({ time, isAccent }) => {
    audioEngine.playCalibrationBeat(time, isAccent);
  },
  onProgress: (info) => {
    sequencerView.renderContinuationProgress(info);
    meterView.showSimpleStatus(
      info.phase === 'continue' ? '聲音已停！照原本速度自己點完 8 下' : '跟著木魚同步穩定跟打…',
      `同步 ${info.syncTaps}/${info.syncTotal} · 續拍 ${info.contTaps}/${info.contTotal}`
    );
  },
  onComplete: (result) => {
    session.runMode = 'idle';
    audioEngine.releaseSession();
    releaseWakeLock();
    renderPlayButton();
    sequencerView.renderContinuationResult(result);
    if (result.valid) {
      meterView.showSimpleStatus(
        `穩度 ±${result.jitterMs} ms（${result.steadinessLabel}）· ${result.driftLabel}`,
        `${result.bpm} BPM`
      );
    } else {
      meterView.showSimpleStatus('續拍次數不足，再按一次「開始」重測', '');
    }
  },
});

async function acquireWakeLock() {
  if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return;
  try {
    session.wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    // Ignore
  }
}

function releaseWakeLock() {
  if (session.wakeLock) {
    try {
      session.wakeLock.release();
    } catch {
      // Ignore
    }
    session.wakeLock = null;
  }
}

function syncClockConfig() {
  const s = store.get();
  const meter = TIME_SIGNATURES['4/4'];
  const prog = getProgression(s.progressionId);
  clock.configure({
    bpm: s.bpm,
    beatsPerBar: meter.beatsPerBar,
    subPerBeat: meter.subPerBeat,
    barsPerCycle: prog.bars,
  });
}

function renderPlayButton() {
  if (isActive()) {
    playBtn.classList.add('is-playing');
    playBtn.innerHTML = `${ICONS.stop}<span>停止</span>`;
  } else {
    playBtn.classList.remove('is-playing');
    playBtn.innerHTML = `${ICONS.play}<span>開始</span>`;
  }
}

function runAudioWatchdog(sessionId, onFallbackRestart) {
  clearTimeout(session.watchdogTimer);
  const startCtxTime = audioEngine.getNowSec();
  session.watchdogTimer = setTimeout(() => {
    if (!isActive() || sessionId !== session.playSessionId) return;
    if (audioEngine.mode === 'webaudio') {
      const advanced = audioEngine.ctx && audioEngine.ctx.currentTime > startCtxTime + 0.02;
      if (!audioEngine.ctx || audioEngine.ctx.state !== 'running' || !advanced) {
        audioEngine.enableHtml5Fallback();
        if (onFallbackRestart) onFallbackRestart();
      } else {
        const sysMs = Math.round(audioEngine.getSystemLatencySec() * 1000);
        soundCheckLabel.textContent = sysMs > 0 ? `正常 ${sysMs}ms` : '音訊正常';
        soundCheckBtn.classList.add('is-ok');
      }
    }
  }, 420);
}

function withUnlockedAudio(sessionId, launchFn) {
  const ready = audioEngine.unlockSync();
  if (audioEngine.mode === 'html5' || (audioEngine.ctx && audioEngine.ctx.state === 'running')) {
    launchFn();
  } else {
    let launched = false;
    const go = () => {
      if (launched || sessionId !== session.playSessionId) return;
      launched = true;
      launchFn();
    };
    ready.then(go);
    setTimeout(go, 180);
  }
}

function stopAll({ resetView = true } = {}) {
  session.playSessionId += 1;
  session.runMode = 'idle';
  session.lastVisualStep = null;
  clearTimeout(session.watchdogTimer);
  clock.stop();
  calibrationSession.stop();
  continuationSession.stop();
  audioEngine.releaseSession();
  releaseWakeLock();
  calibrateBtn.classList.remove('is-active');
  calibrateBtn.textContent = '5 秒自動校準延遲';
  renderPlayButton();
  if (resetView) {
    sequencerView.rebuild(store.get());
    sequencerView.resetVisual(store.get());
  }
}

function startPlayback() {
  stopAll({ resetView: false });
  session.playSessionId += 1;
  const sessionId = session.playSessionId;
  const s = store.get();
  const cues = getCurrentCues();

  acquireWakeLock();
  playBtn.blur();

  if (cues.isContinuationTest) {
    session.runMode = 'continuation';
    renderPlayButton();
    meterView.reset({ mode: 'continuation', muteTest: false, isEveryBeat: false, tier: getToleranceTier(s.tolerance) });

    withUnlockedAudio(sessionId, () => {
      if (session.runMode !== 'continuation' || sessionId !== session.playSessionId) return;
      continuationSession.start({ bpm: s.bpm, leadInSec: 0.55 });
      runAudioWatchdog(sessionId, () => {
        continuationSession.start({ bpm: s.bpm, leadInSec: 0.35 });
      });
    });
    return;
  }

  // Standard or Every-Beat or Mute Test
  session.runMode = 'standard';
  renderPlayButton();
  sequencerView.showStandardMode(s);

  withUnlockedAudio(sessionId, () => {
    if (session.runMode !== 'standard' || sessionId !== session.playSessionId) return;
    syncClockConfig();
    clock.start(0.12);
    runAudioWatchdog(sessionId, () => {
      clock.start(0.12);
    });
  });
}

function startCalibration() {
  if (session.runMode === 'calibration') {
    stopAll({ resetView: true });
    return;
  }
  stopAll({ resetView: false });
  session.playSessionId += 1;
  const sessionId = session.playSessionId;
  session.runMode = 'calibration';
  renderPlayButton();
  calibrateBtn.classList.add('is-active');
  calibrateBtn.textContent = '停止校準';
  calibrateBtn.blur();
  acquireWakeLock();

  const tier = getToleranceTier(store.get().tolerance);
  meterView.reset({ mode: 'calibration', muteTest: false, isEveryBeat: false, tier });

  // Scroll primary console smoothly into view on mobile so user sees the 10-LED strip & Tap Pad
  document.querySelector('.console-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  withUnlockedAudio(sessionId, () => {
    if (session.runMode !== 'calibration' || sessionId !== session.playSessionId) return;
    calibrationSession.start(0.25);
    runAudioWatchdog(sessionId, () => {
      calibrationSession.start(0.2);
    });
  });
}

function resetPracticeStats() {
  const s = store.get();
  const cues = getCurrentCues();
  const tier = getToleranceTier(s.tolerance);
  session.hits = 0;
  session.total = 0;
  session.recentDiffs = [];
  session.recentTapTimestamps = [];
  session.suggestedCalMs = null;
  const mode = cues.isContinuationTest ? 'continuation' : 'standard';
  meterView.reset({ mode, muteTest: s.muteTest, isEveryBeat: cues.isEveryBeat, tier });
}

// --- Input Trigger Bus (Hardware event.timeStamp compensated; V2 Mic Onset plugs straight in) ---
const triggerBus = new TriggerBus(() => audioEngine.getNowSec());

triggerBus.onTrigger(({ timestampSec }) => {
  if (session.runMode === 'calibration') {
    meterView.flashPressed('good');
    calibrationSession.recordTap(timestampSec);
    return;
  }

  if (session.runMode === 'continuation') {
    meterView.flashPressed('neutral');
    continuationSession.recordTap(timestampSec);
    return;
  }

  if (session.runMode !== 'standard') {
    meterView.flashPressed('neutral');
    meterView.showIdleNotice();
    return;
  }

  const s = store.get();
  if (s.pingEnabled) {
    audioEngine.playTapPing();
  }

  const cues = getCurrentCues();
  const tier = getToleranceTier(s.tolerance);
  const candidates = clock.getTargetTimestampsForSteps(cues.targetCycleSteps);
  const result = evaluateTiming({
    triggerTimeSec: timestampSec,
    targetTimestamps: candidates,
    outputLatencySec: getTotalOutputLatencySec(),
    thresholds: tier,
  });

  // 0ms status-colored tactile feedback right on the pad!
  meterView.flashPressed(result.zone);

  session.total += 1;
  if (result.isHit) session.hits += 1;

  if (result.isEvaluated) {
    session.recentDiffs.push(result.diffMs);
    if (session.recentDiffs.length > 5) session.recentDiffs.shift();
  }

  let liveJitterMs = null;
  if (cues.isEveryBeat) {
    session.recentTapTimestamps.push(timestampSec);
    if (session.recentTapTimestamps.length > 8) session.recentTapTimestamps.shift();
    const iti = evaluateIntervals({
      tapTimestampsSec: session.recentTapTimestamps,
      beatDurationSec: 60 / s.bpm,
    });
    if (iti.valid && iti.intervalCount >= 3) {
      liveJitterMs = iti.jitterMs;
    }
  }

  const avgOffsetMs = computeAverageOffsetMs(session.recentDiffs);
  const cal = suggestLatencyCalibration(session.recentDiffs, s.manualOffsetMs);
  session.suggestedCalMs = cal ? cal.suggestedOffsetMs : null;

  meterView.renderResult(result, {
    recentDiffs: session.recentDiffs,
    avgOffsetMs,
    liveJitterMs,
    hits: session.hits,
    total: session.total,
    tier,
    calibrationSuggestion: cal,
  });
});

triggerBus.registerSource('touch', createPointerPadSource(document.getElementById('tapPad')));
triggerBus.registerSource('keyboard', createSpacebarSource(window, {
  isPlaying: () => isActive(),
  onStart: () => startPlayback(),
}));

// --- Build Static Control Buttons from Data Modules ---
function buildControlLists() {
  tempoPresetStrip.innerHTML = '';
  TEMPO_PRESETS.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn is-centered';
    btn.dataset.bpm = String(p.bpm);
    btn.innerHTML = `<span class="seg-main">${p.bpm}</span><span class="seg-sub">${p.label}</span>`;
    btn.addEventListener('click', () => {
      store.update({ bpm: p.bpm });
      btn.blur();
    });
    tempoPresetStrip.appendChild(btn);
  });

  // 5 Instruments: Woodblock full-width top starter + 2x2 musical instruments (zero orphans)
  instrumentGrid.innerHTML = '';
  listInstruments().forEach((inst) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `seg-btn${inst.id === 'woodblock' ? ' seg-span-full' : ''}`;
    btn.dataset.inst = inst.id;
    btn.innerHTML = `<span class="seg-main">${inst.label}</span><span class="seg-sub">${inst.level} · ${inst.subtitle}</span>`;
    btn.addEventListener('click', () => {
      store.update({ instrument: inst.id });
      btn.blur();
    });
    instrumentGrid.appendChild(btn);
  });

  // 6 Modes: 2x3 balanced grid (2 warm-up/test + 4 entry points — zero orphans!)
  patternGrid.innerHTML = '';
  Object.values(ENTRY_PATTERNS).forEach((pat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn';
    btn.dataset.pat = pat.id;
    const title = pat.shortBeat ? `${pat.label}（${pat.shortBeat}）` : pat.label;
    btn.innerHTML = `<span class="seg-main">${title}</span><span class="seg-sub">${pat.breathLabel}</span>`;
    btn.addEventListener('click', () => {
      if (store.get().muteTest && !pat.isContinuationTest) return;
      const wasRunningSpecial = session.runMode === 'continuation' || session.runMode === 'calibration';
      if (wasRunningSpecial || (pat.isContinuationTest && isActive())) {
        stopAll({ resetView: false });
      }
      store.update({ patternKey: pat.id, muteTest: pat.isContinuationTest ? false : store.get().muteTest });
      resetPracticeStats();
      btn.blur();
    });
    patternGrid.appendChild(btn);
  });

  toleranceGrid.innerHTML = '';
  Object.values(TOLERANCE_TIERS).forEach((tier) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn is-centered';
    btn.dataset.tol = tier.id;
    btn.innerHTML = `<span class="seg-main">${tier.label}</span><span class="seg-sub">${tier.rangeLabel}</span>`;
    btn.addEventListener('click', () => {
      store.update({ tolerance: tier.id });
      resetPracticeStats();
      btn.blur();
    });
    toleranceGrid.appendChild(btn);
  });

  progressionGrid.innerHTML = '';
  Object.values(PROGRESSIONS).forEach((prog) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn';
    btn.dataset.prog = prog.id;
    btn.innerHTML = `<span class="seg-main">${prog.label}</span><span class="seg-sub">${prog.summary}</span>`;
    btn.addEventListener('click', () => {
      store.update({ progressionId: prog.id });
      resetPracticeStats();
      btn.blur();
    });
    progressionGrid.appendChild(btn);
  });

  checklistEl.innerHTML = '';
  DAILY_CHECKLIST.forEach((item) => {
    const label = document.createElement('label');
    label.className = 'check-item';
    label.dataset.checkRow = item.id;
    label.innerHTML = `
      <input type="checkbox" data-check="${item.id}" />
      <span>
        <span class="check-stage">${item.stage}</span>
        <span class="check-desc">${item.desc}</span>
      </span>
    `;
    const cb = label.querySelector('input');
    cb.addEventListener('change', () => {
      store.setCheck(item.id, cb.checked);
    });
    checklistEl.appendChild(label);
  });
}

function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.setAttribute('data-theme', theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

function syncUI(s) {
  applyTheme(s.theme);
  bpmNumber.textContent = String(s.bpm);
  bpmSlider.value = String(s.bpm);

  const cues = getCurrentCues();
  const isSpecialMode = cues.isContinuationTest || session.runMode === 'calibration';

  tempoPresetStrip.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', Number(btn.dataset.bpm) === s.bpm);
  });

  instrumentGrid.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.inst === s.instrument);
  });

  patternGrid.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.pat === s.patternKey);
    const isContBtn = btn.dataset.pat === 'continuation8x8';
    btn.disabled = s.muteTest && !isContBtn;
  });
  patternNote.textContent = s.muteTest ? '靜音考驗鎖定測試回歸第 1 拍' : '';

  toleranceGrid.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.tol === s.tolerance);
  });

  progressionGrid.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.prog === s.progressionId);
  });

  const canUsePrepBar = !s.muteTest && !cues.isEveryBeat && !cues.isContinuationTest;
  prepBarSwitch.disabled = !canUsePrepBar;
  prepBarSwitch.setAttribute('aria-pressed', String(canUsePrepBar && s.prepBarMode));
  prepBarDesc.textContent = !canUsePrepBar
    ? '切至「正拍／後半拍／空一拍／弱起」進唱模式時可切換'
    : (s.prepBarMode
      ? '已開啟：前一小節只聽不按，僅於進唱小節亮紅格並計分'
      : '已關閉：每一小節對應拍點皆計分，按在第一拍就會立刻算分');

  muteSwitch.disabled = cues.isContinuationTest;
  muteSwitch.setAttribute('aria-pressed', String(!cues.isContinuationTest && s.muteTest));
  pingSwitch.setAttribute('aria-pressed', String(s.pingEnabled));

  const inst = getInstrument(s.instrument);
  subClickSwitch.disabled = !inst.supportsSubClick;
  subClickSwitch.setAttribute('aria-pressed', String(inst.supportsSubClick && s.subClickGuide));
  subClickDesc.textContent = inst.supportsSubClick
    ? '於 & 後半拍加入柔和導引點，練穩後可關閉'
    : '鼓組已內建 & 細分 Hi-hat，切換其他樂器時可啟用';

  const sign = s.manualOffsetMs >= 0 ? '+' : '';
  latValue.textContent = `${sign}${s.manualOffsetMs} ms`;

  checklistEl.querySelectorAll('.check-item').forEach((row) => {
    const id = row.dataset.checkRow;
    const done = Boolean(s.checks[id]);
    row.classList.toggle('is-done', done);
    const cb = row.querySelector('input');
    if (cb) cb.checked = done;
  });

  // Crucial Bug #5 fix: only reconfigures clock when bpm/meter/bars ACTUALLY changed
  syncClockConfig();

  if (session.runMode !== 'calibration' && session.runMode !== 'continuation') {
    sequencerView.rebuild(s);
    if (session.runMode === 'standard' && session.lastVisualStep) {
      sequencerView.renderStep(s, session.lastVisualStep);
    } else {
      sequencerView.resetVisual(s);
    }
  }

  meterView.syncMode({
    mode: isSpecialMode ? (session.runMode === 'calibration' ? 'calibration' : 'continuation') : 'standard',
    muteTest: s.muteTest,
    isEveryBeat: cues.isEveryBeat,
    tier: getToleranceTier(s.tolerance),
  });
}

// --- Bind Events ---
playBtn.addEventListener('click', () => {
  if (isActive()) stopAll({ resetView: true });
  else startPlayback();
});

calibrateBtn.addEventListener('click', () => {
  startCalibration();
});

soundCheckBtn.addEventListener('click', () => {
  audioEngine.runSoundCheck();
  soundCheckBtn.blur();
});

themeBtn.addEventListener('click', () => {
  const cur = store.get().theme;
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
  const effectiveDark = cur === 'dark' || (cur === 'auto' && prefersDark);
  store.update({ theme: effectiveDark ? 'light' : 'dark' });
  themeBtn.blur();
});

bpmSlider.addEventListener('input', (e) => {
  store.update({ bpm: Number(e.target.value) });
});

bpmMinus.addEventListener('click', () => {
  store.update({ bpm: store.get().bpm - 2 });
  bpmMinus.blur();
});

bpmPlus.addEventListener('click', () => {
  store.update({ bpm: store.get().bpm + 2 });
  bpmPlus.blur();
});

prepBarSwitch.addEventListener('click', () => {
  store.update({ prepBarMode: !store.get().prepBarMode });
  resetPracticeStats();
  prepBarSwitch.blur();
});

muteSwitch.addEventListener('click', () => {
  store.update({ muteTest: !store.get().muteTest });
  resetPracticeStats();
  muteSwitch.blur();
});

subClickSwitch.addEventListener('click', () => {
  store.update({ subClickGuide: !store.get().subClickGuide });
  subClickSwitch.blur();
});

pingSwitch.addEventListener('click', () => {
  store.update({ pingEnabled: !store.get().pingEnabled });
  pingSwitch.blur();
});

latMinus.addEventListener('click', () => {
  store.update({ manualOffsetMs: store.get().manualOffsetMs - 20 });
  resetPracticeStats();
  latMinus.blur();
});

latPlus.addEventListener('click', () => {
  store.update({ manualOffsetMs: store.get().manualOffsetMs + 20 });
  resetPracticeStats();
  latPlus.blur();
});

latReset.addEventListener('click', () => {
  store.update({ manualOffsetMs: 0 });
  resetPracticeStats();
  latReset.blur();
});

applyAutoCalBtn.addEventListener('click', () => {
  if (Number.isFinite(session.suggestedCalMs)) {
    store.update({ manualOffsetMs: session.suggestedCalMs });
    resetPracticeStats();
  }
  applyAutoCalBtn.blur();
});

resetChecksBtn.addEventListener('click', () => {
  store.resetChecks();
  resetChecksBtn.blur();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && isActive()) {
    stopAll({ resetView: true });
  }
});

// Inject geometric SVG icons & version label
document.getElementById('soundIconSlot').innerHTML = ICONS.volume;
document.getElementById('themeIconSlot').innerHTML = ICONS.theme;
document.getElementById('installIconSlot').innerHTML = ICONS.install;
document.getElementById('closeDialogIcon').innerHTML = ICONS.close;
document.getElementById('micRoadmapIcon').innerHTML = ICONS.mic;
appVersionPill.textContent = APP_VERSION;

initInstallModal({
  openBtn: installBtn,
  dialogEl: installDialog,
  closeBtn: closeInstallDialog,
  diagEl: diagGrid,
  getDiagnostics: () => audioEngine.getDiagnostics(store.get().instrument),
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Initial render
buildControlLists();
store.subscribe(syncUI);
syncUI(store.get());
renderPlayButton();
resetPracticeStats();

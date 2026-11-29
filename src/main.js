/**
 * Vocal Rhythm Studio — Application Orchestrator
 * Connects Store, RhythmClock, AudioEngine, TriggerBus, UI Views, WakeLock, and PWA SW.
 */

import { createStore } from './state/store.js';
import { RhythmClock } from './core/clock.js';
import {
  TOLERANCE_TIERS,
  getToleranceTier,
  evaluateTiming,
  computeAverageOffsetMs,
  suggestLatencyCalibration,
} from './core/evaluator.js';
import { TriggerBus, createPointerPadSource, createSpacebarSource } from './input/triggerBus.js';
import { AudioEngine } from './audio/engine.js';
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

const muteSwitch = document.getElementById('muteSwitch');
const subClickSwitch = document.getElementById('subClickSwitch');
const subClickDesc = document.getElementById('subClickDesc');
const pingSwitch = document.getElementById('pingSwitch');
const latMinus = document.getElementById('latMinus');
const latPlus = document.getElementById('latPlus');
const latReset = document.getElementById('latReset');
const latValue = document.getElementById('latValue');
const applyAutoCalBtn = document.getElementById('applyAutoCalBtn');
const checklistEl = document.getElementById('checklist');
const resetChecksBtn = document.getElementById('resetChecksBtn');

const installDialog = document.getElementById('installDialog');
const closeInstallDialog = document.getElementById('closeInstallDialog');
const diagGrid = document.getElementById('diagGrid');

// Runtime practice session stats
const session = {
  isPlaying: false,
  playSessionId: 0,
  watchdogTimer: null,
  wakeLock: null,
  hits: 0,
  total: 0,
  recentDiffs: [],
  suggestedCalMs: null,
  lastVisualStep: null,
};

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
  barPillsEl: document.getElementById('barPills'),
  cueSummaryEl: document.getElementById('cueSummary'),
  gridEl: document.getElementById('stepGrid'),
  liveCueEl: document.getElementById('liveCueLine'),
});

const meterView = new MeterView({
  tapPadEl: document.getElementById('tapPad'),
  tapTitleEl: document.getElementById('tapPadTitle'),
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
  if (session.isPlaying) {
    playBtn.classList.add('is-playing');
    playBtn.innerHTML = `${ICONS.stop}<span>停止</span>`;
  } else {
    playBtn.classList.remove('is-playing');
    playBtn.innerHTML = `${ICONS.play}<span>開始</span>`;
  }
}

function launchClock(sessionId) {
  if (!session.isPlaying || sessionId !== session.playSessionId) return;
  syncClockConfig();
  const startCtxTime = audioEngine.getNowSec();
  clock.start(0.05);

  clearTimeout(session.watchdogTimer);
  session.watchdogTimer = setTimeout(() => {
    if (!session.isPlaying || sessionId !== session.playSessionId) return;
    if (audioEngine.mode === 'webaudio') {
      const advanced = audioEngine.ctx && audioEngine.ctx.currentTime > startCtxTime + 0.02;
      if (!audioEngine.ctx || audioEngine.ctx.state !== 'running' || !advanced) {
        audioEngine.enableHtml5Fallback();
        clock.start(0.04);
      } else {
        const sysMs = Math.round(audioEngine.getSystemLatencySec() * 1000);
        soundCheckLabel.textContent = sysMs > 0 ? `正常 ${sysMs}ms` : '音訊正常';
        soundCheckBtn.classList.add('is-ok');
      }
    }
  }, 420);
}

function startPlayback() {
  session.playSessionId += 1;
  const sessionId = session.playSessionId;
  session.isPlaying = true;
  renderPlayButton();
  playBtn.blur();
  acquireWakeLock();

  const ready = audioEngine.unlockSync();
  if (audioEngine.mode === 'html5' || (audioEngine.ctx && audioEngine.ctx.state === 'running')) {
    launchClock(sessionId);
  } else {
    let launched = false;
    const go = () => {
      if (launched) return;
      launched = true;
      launchClock(sessionId);
    };
    ready.then(go);
    setTimeout(go, 180);
  }
}

function stopPlayback() {
  session.playSessionId += 1;
  session.isPlaying = false;
  session.lastVisualStep = null;
  clearTimeout(session.watchdogTimer);
  clock.stop();
  audioEngine.releaseSession();
  releaseWakeLock();
  renderPlayButton();
  sequencerView.resetVisual(store.get());
}

function resetPracticeStats() {
  const s = store.get();
  const cues = getCurrentCues();
  const tier = getToleranceTier(s.tolerance);
  session.hits = 0;
  session.total = 0;
  session.recentDiffs = [];
  session.suggestedCalMs = null;
  meterView.reset({ muteTest: s.muteTest, isEveryBeat: cues.isEveryBeat, tier });
}

// --- Input Trigger Bus (Touch + Keyboard; V2 Mic Onset plugs straight in here) ---
const triggerBus = new TriggerBus(() => audioEngine.getNowSec());

triggerBus.onTrigger(({ timestampSec }) => {
  meterView.flashPressed();
  if (!session.isPlaying) {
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

  session.total += 1;
  if (result.isHit) session.hits += 1;

  if (result.isEvaluated) {
    session.recentDiffs.push(result.diffMs);
    if (session.recentDiffs.length > 5) session.recentDiffs.shift();
  }

  const avgOffsetMs = computeAverageOffsetMs(session.recentDiffs);
  const cal = suggestLatencyCalibration(session.recentDiffs, s.manualOffsetMs);
  session.suggestedCalMs = cal ? cal.suggestedOffsetMs : null;

  meterView.renderResult(result, {
    recentDiffs: session.recentDiffs,
    avgOffsetMs,
    hits: session.hits,
    total: session.total,
    tier,
    calibrationSuggestion: cal,
  });
});

triggerBus.registerSource('touch', createPointerPadSource(document.getElementById('tapPad')));
triggerBus.registerSource('keyboard', createSpacebarSource(window, {
  isPlaying: () => session.isPlaying,
  onStart: () => startPlayback(),
}));

// --- Build Static Control Buttons from Data Modules ---
function buildControlLists() {
  // Tempo presets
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

  // Instrument plugins (Woodblock spans full width on top, followed by 2x2 instruments)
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

  // Entry patterns (Every-Beat spans full width on top, followed by 2x2 entry points)
  patternGrid.innerHTML = '';
  Object.values(ENTRY_PATTERNS).forEach((pat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `seg-btn${pat.fullWidth ? ' seg-span-full' : ''}`;
    btn.dataset.pat = pat.id;
    btn.innerHTML = `<span class="seg-main">${pat.label}（${pat.shortBeat}）</span><span class="seg-sub">${pat.breathLabel}</span>`;
    btn.addEventListener('click', () => {
      if (store.get().muteTest) return;
      store.update({ patternKey: pat.id });
      resetPracticeStats();
      btn.blur();
    });
    patternGrid.appendChild(btn);
  });

  // Tolerance tiers (Relaxed / Standard / Strict)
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

  // Chord progressions (2-bar vs 4-bar)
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

  // Daily 10-min checklist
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

  tempoPresetStrip.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', Number(btn.dataset.bpm) === s.bpm);
  });

  instrumentGrid.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.inst === s.instrument);
  });

  patternGrid.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.pat === s.patternKey);
    btn.disabled = s.muteTest;
  });
  patternNote.textContent = s.muteTest ? '靜音考驗鎖定測試回歸第 1 拍' : '';

  toleranceGrid.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.tol === s.tolerance);
  });

  progressionGrid.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.prog === s.progressionId);
  });

  muteSwitch.setAttribute('aria-pressed', String(s.muteTest));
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

  syncClockConfig();
  sequencerView.rebuild(s);
  if (session.isPlaying && session.lastVisualStep) {
    sequencerView.renderStep(s, session.lastVisualStep);
  } else {
    sequencerView.resetVisual(s);
  }
  const cues = getCurrentCues();
  meterView.syncMode({
    muteTest: s.muteTest,
    isEveryBeat: cues.isEveryBeat,
    tier: getToleranceTier(s.tolerance),
  });
}

// --- Bind Events ---
playBtn.addEventListener('click', () => {
  if (session.isPlaying) stopPlayback();
  else startPlayback();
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
  if (document.hidden && session.isPlaying) {
    stopPlayback();
  }
});

// Inject geometric SVG icons into static chrome
document.getElementById('soundIconSlot').innerHTML = ICONS.volume;
document.getElementById('themeIconSlot').innerHTML = ICONS.theme;
document.getElementById('installIconSlot').innerHTML = ICONS.install;
document.getElementById('closeDialogIcon').innerHTML = ICONS.close;
document.getElementById('micRoadmapIcon').innerHTML = ICONS.mic;

initInstallModal({
  openBtn: installBtn,
  dialogEl: installDialog,
  closeBtn: closeInstallDialog,
  diagEl: diagGrid,
  getDiagnostics: () => audioEngine.getDiagnostics(),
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

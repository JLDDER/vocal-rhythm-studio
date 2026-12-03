/**
 * Data-driven vocal entry drill patterns, tempo presets, and daily checklist.
 * Supports:
 * - Every-Beat continuous warm-up (every main beat scored + live Jitter)
 * - 8+8 Synchronization-Continuation test (latency-immune Jitter & Tempo Drift)
 * - 4 pop vocal entry points (every bar scored by default; optional Prep Bar switch)
 */

export const TIME_SIGNATURES = {
  '4/4': {
    id: '4/4',
    label: '4/4 拍',
    beatsPerBar: 4,
    subPerBeat: 2,
    stepLabels: ['1', '&', '2', '&', '3', '&', '4', '&'],
  },
  '3/4': {
    id: '3/4',
    label: '3/4 拍',
    beatsPerBar: 3,
    subPerBeat: 2,
    stepLabels: ['1', '&', '2', '&', '3', '&'],
  },
};

export const ENTRY_PATTERNS = {
  everyBeat: {
    id: 'everyBeat',
    label: '每拍跟打',
    shortBeat: '',
    breathLabel: '1·2·3·4 連續鎖拍',
    hint: '跟著 1、2、3、4 每拍連續按下',
    featured: true,
    everyMainBeat: true,
  },
  continuation8x8: {
    id: 'continuation8x8',
    label: '8+8 續拍測驗',
    shortBeat: '',
    breathLabel: '跟打 8 拍 → 靜音續打 8 拍',
    hint: '同步 8 拍 → 停聲續打 8 拍（測穩度與漂移）',
    featured: true,
    isContinuationTest: true,
  },
  downbeat: {
    id: 'downbeat',
    label: '正拍進',
    shortBeat: '1',
    breathLabel: '4& 吸氣',
    hint: '4& 吸氣 → 1 開口',
    breathOffset: -1,
    singOffset: 0,
  },
  offbeat: {
    id: 'offbeat',
    label: '後半拍進',
    shortBeat: '1&',
    breathLabel: '1 吸氣',
    hint: '1 吸氣 → 1& 開口',
    breathOffset: 0,
    singOffset: 1,
  },
  beat2: {
    id: 'beat2',
    label: '空一拍進',
    shortBeat: '2',
    breathLabel: '1& 吸氣',
    hint: '1& 吸氣 → 2 開口',
    breathOffset: 1,
    singOffset: 2,
  },
  pickup: {
    id: 'pickup',
    label: '弱起搶拍',
    shortBeat: '4&',
    breathLabel: '4 吸氣',
    hint: '4 吸氣 → 4& 開口',
    breathOffset: -2,
    singOffset: -1,
  },
};

export const TEMPO_PRESETS = [
  { label: '慢抒情', bpm: 68 },
  { label: '中慢', bpm: 78 },
  { label: '流行', bpm: 92 },
  { label: '標準測拍', bpm: 100 },
];

export const DAILY_CHECKLIST = [
  {
    id: 'c1',
    stage: '5 秒延遲校準＋8+8 續拍測驗',
    desc: '先完成硬體歸零校準，再測出自己的真實穩度（±ms）與速度漂移',
  },
  {
    id: 'c2',
    stage: '木魚單音 · 每拍跟打暖身',
    desc: '92–100 BPM 連續跟打 16 下，把穩度壓進 ±30ms',
  },
  {
    id: 'c3',
    stage: '鼓組 · 正拍與後半拍 1&',
    desc: '第 1 拍吸氣、1& 開口唱「啦—」並同步落下觸控板',
  },
  {
    id: 'c4',
    stage: '鋼琴／吉他 · 4 小節流行進行',
    desc: '感受吉他切分留白與鋼琴和弦，穩穩抓準每段進唱點',
  },
  {
    id: 'c5',
    stage: '2·4 反拍＋開啟預備小節／靜音考驗',
    desc: '空一小節不靠提示音，準確撞上目標小節進唱拍',
  },
];

/**
 * Resolves exact cycle step indices for breath cues, scored vocal entry targets,
 * active visual target bars, and silent-bar mute mask.
 *
 * Key v2.0 fix:
 * - When `prepBarMode === false` (default), EVERY bar's matching step is scored so
 *   tapping on Bar 1 Beat 1 always counts as Beat 1!
 * - When `prepBarMode === true`, only `entryBarIndex` is scored, and `activeEntryBars`
 *   lets the UI hide the red "進唱" tag during prep bars (100% WYSIWYG parity).
 */
export function resolveDrillCueIndices({
  patternKey,
  barsPerCycle,
  entryBarIndex,
  stepsPerBar,
  subPerBeat = 2,
  muteTest = false,
  prepBarMode = false,
}) {
  const totalSteps = barsPerCycle * stepsPerBar;

  if (muteTest) {
    const silentBarIndex = barsPerCycle - 1;
    return {
      totalSteps,
      isEveryBeat: false,
      isContinuationTest: false,
      prepBarMode: true,
      breathCycleSteps: [totalSteps - 1],
      targetCycleSteps: [0],
      breathBarStep: stepsPerBar - 1,
      singBarSteps: [0],
      activeEntryBars: [0],
      silentBarIndex,
      hint: `第 ${silentBarIndex + 1} 小節靜音 → 預判回歸第 1 拍`,
    };
  }

  const pat = ENTRY_PATTERNS[patternKey] || ENTRY_PATTERNS.downbeat;

  if (pat.isContinuationTest) {
    return {
      totalSteps,
      isEveryBeat: false,
      isContinuationTest: true,
      prepBarMode: false,
      breathCycleSteps: [],
      targetCycleSteps: [],
      breathBarStep: -1,
      singBarSteps: [],
      activeEntryBars: [],
      silentBarIndex: -1,
      hint: pat.hint,
    };
  }

  if (pat.everyMainBeat) {
    const targetCycleSteps = [];
    for (let s = 0; s < totalSteps; s += subPerBeat) {
      targetCycleSteps.push(s);
    }
    const singBarSteps = [];
    for (let s = 0; s < stepsPerBar; s += subPerBeat) {
      singBarSteps.push(s);
    }
    const allBars = Array.from({ length: barsPerCycle }, (_, i) => i);
    return {
      totalSteps,
      isEveryBeat: true,
      isContinuationTest: false,
      prepBarMode: false,
      breathCycleSteps: [],
      targetCycleSteps,
      breathBarStep: -1,
      singBarSteps,
      activeEntryBars: allBars,
      silentBarIndex: -1,
      hint: pat.hint,
    };
  }

  if (prepBarMode) {
    const entryBase = entryBarIndex * stepsPerBar;
    const breathStep = (entryBase + pat.breathOffset + totalSteps) % totalSteps;
    const singStep = (entryBase + pat.singOffset + totalSteps) % totalSteps;
    const singBar = Math.floor(singStep / stepsPerBar);
    return {
      totalSteps,
      isEveryBeat: false,
      isContinuationTest: false,
      prepBarMode: true,
      breathCycleSteps: [breathStep],
      targetCycleSteps: [singStep],
      breathBarStep: breathStep % stepsPerBar,
      singBarSteps: [singStep % stepsPerBar],
      activeEntryBars: [singBar],
      silentBarIndex: -1,
      hint: `小節 ${singBar + 1} 進唱 · ${pat.hint}`,
    };
  }

  // Default: EVERY bar's matching step is a valid scored target!
  const targetCycleSteps = [];
  const breathCycleSteps = [];
  const activeEntryBars = [];
  for (let b = 0; b < barsPerCycle; b++) {
    const base = b * stepsPerBar;
    const singStep = (base + pat.singOffset + totalSteps) % totalSteps;
    const breathStep = (base + pat.breathOffset + totalSteps) % totalSteps;
    targetCycleSteps.push(singStep);
    breathCycleSteps.push(breathStep);
    activeEntryBars.push(Math.floor(singStep / stepsPerBar));
  }

  return {
    totalSteps,
    isEveryBeat: false,
    isContinuationTest: false,
    prepBarMode: false,
    breathCycleSteps,
    targetCycleSteps,
    breathBarStep: breathCycleSteps[0] % stepsPerBar,
    singBarSteps: [targetCycleSteps[0] % stepsPerBar],
    activeEntryBars: Array.from(new Set(activeEntryBars)),
    silentBarIndex: -1,
    hint: `每小節皆測 · ${pat.hint}`,
  };
}

/**
 * Data-driven vocal entry drill patterns, tempo presets, and daily checklist.
 * Designed so custom Song Presets (intro bars + exact entry step + breath step)
 * can be registered without modifying the clock or UI layers.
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
    shortBeat: '1·2·3·4',
    breathLabel: '連續鎖拍暖身（每拍皆測）',
    hint: '跟著 1、2、3、4 每拍連續按下',
    fullWidth: true,
    everyMainBeat: true,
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
  { label: '輕快', bpm: 110 },
];

export const DAILY_CHECKLIST = [
  {
    id: 'c1',
    stage: '木魚單音 · 每拍跟打暖身',
    desc: '78 BPM，跟著「答—嗒—嗒—嗒」連續跟打 16 下穩住速度',
  },
  {
    id: 'c2',
    stage: '鼓組 · 正拍與後半拍 1&',
    desc: '第 1 拍吸氣、1& 開口唱「啦—」並同步按下觸控板',
  },
  {
    id: 'c3',
    stage: '鋼琴 · 後半拍 1&',
    desc: '關閉細分導引，靠心裡默數 1 & 2 & 3 & 4 & 切入',
  },
  {
    id: 'c4',
    stage: '吉他 · 4 小節刷扣',
    desc: '第 3 拍空拍留白不慌亂，穩穩接進副歌進唱點',
  },
  {
    id: 'c5',
    stage: '2·4 反拍 / 靜音考驗',
    desc: '開啟靜音考驗，默數完靜音小節後準確撞上回歸第 1 拍',
  },
];

/**
 * Resolves exact cycle step indices for breath cue, vocal entry target(s),
 * and silent-bar mute mask given current progression & mute-test mode.
 */
export function resolveDrillCueIndices({
  patternKey,
  barsPerCycle,
  entryBarIndex,
  stepsPerBar,
  subPerBeat = 2,
  muteTest,
}) {
  const totalSteps = barsPerCycle * stepsPerBar;

  if (muteTest) {
    const silentBarIndex = barsPerCycle - 1;
    return {
      totalSteps,
      isEveryBeat: false,
      breathCycleStep: totalSteps - 1,
      singCycleStep: 0,
      targetCycleSteps: [0],
      breathBarStep: stepsPerBar - 1,
      singBarSteps: [0],
      silentBarIndex,
      hint: `第 ${silentBarIndex + 1} 小節靜音 → 預判回歸第 1 拍`,
    };
  }

  const pat = ENTRY_PATTERNS[patternKey] || ENTRY_PATTERNS.downbeat;

  if (pat.everyMainBeat) {
    const targetCycleSteps = [];
    for (let s = 0; s < totalSteps; s += subPerBeat) {
      targetCycleSteps.push(s);
    }
    const singBarSteps = [];
    for (let s = 0; s < stepsPerBar; s += subPerBeat) {
      singBarSteps.push(s);
    }
    return {
      totalSteps,
      isEveryBeat: true,
      breathCycleStep: -1,
      singCycleStep: 0,
      targetCycleSteps,
      breathBarStep: -1,
      singBarSteps,
      silentBarIndex: -1,
      hint: pat.hint,
    };
  }

  const entryBase = entryBarIndex * stepsPerBar;
  const breathCycleStep = (entryBase + pat.breathOffset + totalSteps) % totalSteps;
  const singCycleStep = (entryBase + pat.singOffset + totalSteps) % totalSteps;

  return {
    totalSteps,
    isEveryBeat: false,
    breathCycleStep,
    singCycleStep,
    targetCycleSteps: [singCycleStep],
    breathBarStep: breathCycleStep % stepsPerBar,
    singBarSteps: [singCycleStep % stepsPerBar],
    silentBarIndex: -1,
    hint: pat.hint,
  };
}

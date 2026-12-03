/**
 * Pure-function timing evaluation:
 * 1. Phase-based evaluation against P-Center aligned target timestamps (with tolerance tiers)
 * 2. Hardware-latency-immune Inter-Tap Interval (ITI) evaluation: Jitter (±ms) & Tempo Drift (%)
 * 3. Robust median-based hardware/Bluetooth/NMA calibration solver
 */

export const TOLERANCE_TIERS = Object.freeze({
  relaxed: {
    id: 'relaxed',
    label: '入門寬鬆',
    rangeLabel: '±90ms',
    perfectMs: 45,
    goodMs: 90,
    closeMs: 150,
    maxEvalMs: 360,
  },
  standard: {
    id: 'standard',
    label: '標準練唱',
    rangeLabel: '±70ms',
    perfectMs: 35,
    goodMs: 70,
    closeMs: 130,
    maxEvalMs: 340,
  },
  strict: {
    id: 'strict',
    label: '專業嚴格',
    rangeLabel: '±45ms',
    perfectMs: 22,
    goodMs: 45,
    closeMs: 100,
    maxEvalMs: 320,
  },
});

export function getToleranceTier(id) {
  return TOLERANCE_TIERS[id] || TOLERANCE_TIERS.standard;
}

export const DEFAULT_THRESHOLDS = TOLERANCE_TIERS.standard;

export function evaluateTiming({
  triggerTimeSec,
  targetTimestamps,
  outputLatencySec = 0,
  thresholds = DEFAULT_THRESHOLDS,
}) {
  if (!Array.isArray(targetTimestamps) || targetTimestamps.length === 0) {
    return {
      diffMs: 0,
      absMs: 0,
      zone: 'miss',
      isHit: false,
      direction: 'none',
      meterPct: 50,
      isEvaluated: false,
    };
  }

  let bestDiffSec = Infinity;
  for (const t of targetTimestamps) {
    if (!Number.isFinite(t)) continue;
    const heardTime = t + outputLatencySec;
    const diff = triggerTimeSec - heardTime;
    if (Math.abs(diff) < Math.abs(bestDiffSec)) {
      bestDiffSec = diff;
    }
  }

  if (!Number.isFinite(bestDiffSec)) {
    return {
      diffMs: 0,
      absMs: 0,
      zone: 'miss',
      isHit: false,
      direction: 'none',
      meterPct: 50,
      isEvaluated: false,
    };
  }

  const diffMs = Math.round(bestDiffSec * 1000);
  const absMs = Math.abs(diffMs);
  const clamped = Math.max(-200, Math.min(200, diffMs));
  const meterPct = 50 + (clamped / 200) * 44;
  const goodMs = Number.isFinite(thresholds.goodMs) ? thresholds.goodMs : thresholds.perfectMs;

  let zone = 'miss';
  if (absMs <= thresholds.perfectMs) zone = 'perfect';
  else if (absMs <= goodMs) zone = 'good';
  else if (absMs <= thresholds.closeMs) zone = 'close';
  else if (absMs <= thresholds.maxEvalMs) zone = 'far';

  const direction = diffMs < 0 ? 'early' : (diffMs > 0 ? 'late' : 'exact');

  return {
    diffMs,
    absMs,
    zone,
    isHit: zone === 'perfect' || zone === 'good',
    direction,
    meterPct,
    isEvaluated: absMs <= thresholds.maxEvalMs,
  };
}

export function computeAverageOffsetMs(recentDiffsMs) {
  if (!Array.isArray(recentDiffsMs) || recentDiffsMs.length === 0) return null;
  const sum = recentDiffsMs.reduce((acc, v) => acc + v, 0);
  return Math.round(sum / recentDiffsMs.length);
}

export function computeMedian(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function stats(arr) {
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / arr.length;
  return { mean, sd: Math.sqrt(variance) };
}

/**
 * Hardware-latency-immune Inter-Tap Interval (ITI) evaluation.
 * Modeled on the Synchronization-Continuation paradigm (same core math as pitch.termcavetw.com):
 * - jitterMs = SD of inter-tap intervals (how steady your internal pulse is, 100% immune to device/Bluetooth delay)
 * - driftPct = % tempo drift during silent continuation (< 0 rushing / 越打越快, > 0 dragging / 越打越慢)
 */
export function evaluateIntervals({
  tapTimestampsSec,
  beatDurationSec,
  continuationBoundarySec = null,
}) {
  if (!Array.isArray(tapTimestampsSec) || tapTimestampsSec.length < 2 || !Number.isFinite(beatDurationSec) || beatDurationSec <= 0) {
    return {
      valid: false,
      intervalCount: 0,
      contIntervalCount: 0,
      jitterMs: null,
      meanIntervalMs: null,
      driftPct: null,
      steadinessLabel: '',
      driftLabel: '',
    };
  }

  const allIntervalsMs = [];
  const contIntervalsMs = [];
  const minDt = beatDurationSec * 0.4;
  const maxDt = beatDurationSec * 1.8;

  for (let i = 1; i < tapTimestampsSec.length; i++) {
    const dt = tapTimestampsSec[i] - tapTimestampsSec[i - 1];
    if (dt > minDt && dt < maxDt) {
      const dtMs = dt * 1000;
      allIntervalsMs.push(dtMs);
      if (continuationBoundarySec !== null && tapTimestampsSec[i] > continuationBoundarySec) {
        contIntervalsMs.push(dtMs);
      }
    }
  }

  if (allIntervalsMs.length === 0) {
    return {
      valid: false,
      intervalCount: 0,
      contIntervalCount: 0,
      jitterMs: null,
      meanIntervalMs: null,
      driftPct: null,
      steadinessLabel: '',
      driftLabel: '',
    };
  }

  const allStat = stats(allIntervalsMs);
  const jitterMs = Math.round(allStat.sd);
  const meanIntervalMs = Math.round(allStat.mean);

  let driftPct = null;
  let driftLabel = '';
  if (contIntervalsMs.length >= 2) {
    const contStat = stats(contIntervalsMs);
    const beatMs = beatDurationSec * 1000;
    driftPct = Math.round(((contStat.mean - beatMs) / beatMs) * 1000) / 10; // 1 decimal
    const absDrift = Math.abs(driftPct);
    if (absDrift < 3) driftLabel = '速度極穩';
    else if (driftPct < 0) driftLabel = `越打越快 ${Math.round(absDrift)}%`;
    else driftLabel = `越打越慢 ${Math.round(absDrift)}%`;
  }

  let steadinessLabel = '起伏較大';
  if (jitterMs <= 22) steadinessLabel = '樂手級穩度';
  else if (jitterMs <= 38) steadinessLabel = '非常穩定';
  else if (jitterMs <= 58) steadinessLabel = '節奏不錯';
  else if (jitterMs <= 85) steadinessLabel = '稍有波動';

  return {
    valid: true,
    intervalCount: allIntervalsMs.length,
    contIntervalCount: contIntervalsMs.length,
    jitterMs,
    meanIntervalMs,
    driftPct,
    steadinessLabel,
    driftLabel,
  };
}

/**
 * Computes robust median personal device+earphone+NMA offset from a calibration tap run.
 * Discards first 1–2 acquisition taps when enough samples exist.
 */
export function computeCalibrationFromOffsets(offsetsMs) {
  const valid = (offsetsMs || []).filter((v) => Number.isFinite(v) && Math.abs(v) <= 400);
  if (valid.length < 4) {
    return { valid: false, reason: '有效拍點不足（至少需跟打 4 下）' };
  }

  // Drop first 1 warm-up tap if we have >= 6 valid taps
  const sample = valid.length >= 6 ? valid.slice(1) : valid;
  const med = computeMedian(sample);
  const deviations = sample.map((v) => Math.abs(v - med));
  const mad = computeMedian(deviations);
  const { sd } = stats(sample);

  if (mad > 55 || sd > 75) {
    return {
      valid: false,
      reason: `落點太分散（波動 ±${Math.round(Math.max(mad, sd))}ms），請穩定跟著木魚再測一次`,
    };
  }

  const rounded = Math.round(med / 5) * 5;
  const clamped = Math.max(-80, Math.min(320, rounded));

  return {
    valid: true,
    calibratedOffsetMs: clamped,
    spreadMs: Math.round(mad),
    sampleCount: sample.length,
  };
}

export function suggestLatencyCalibration(recentDiffsMs, currentOffsetMs) {
  if (!Array.isArray(recentDiffsMs) || recentDiffsMs.length < 4) {
    return null;
  }

  const avg = recentDiffsMs.reduce((sum, v) => sum + v, 0) / recentDiffsMs.length;
  const spread = Math.max(...recentDiffsMs) - Math.min(...recentDiffsMs);

  if (Math.abs(avg) < 60 || spread > 95) {
    return null;
  }

  const proposed = Math.round((currentOffsetMs + avg) / 10) * 10;
  const clamped = Math.max(-80, Math.min(320, proposed));
  if (clamped === currentOffsetMs) {
    return null;
  }

  return {
    averageDiffMs: Math.round(avg),
    spreadMs: Math.round(spread),
    suggestedOffsetMs: clamped,
  };
}

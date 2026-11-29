/**
 * Pure-function timing evaluation, realistic vocal tolerance tiers, and smart Bluetooth calibration.
 * Input-source agnostic: works identically for touch, keyboard, or future V2 microphone onset detection.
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

/**
 * Evaluates a trigger timestamp against candidate target beat timestamps
 * after compensating for output audio latency.
 * Zones:
 * - 'perfect' (<= perfectMs): Dead center ("神準")
 * - 'good' (<= goodMs): Musically on-beat ("在拍上") — counts as a hit!
 * - 'close' (<= closeMs): Slightly early/late
 * - 'far' (<= maxEvalMs): Noticeably early/late
 * - 'miss' (> maxEvalMs): Off target beat
 */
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

/**
 * Computes average offset (ms) across recent evaluated taps so singers can see
 * whether they have a consistent directional bias (rushing/dragging/Bluetooth lag).
 */
export function computeAverageOffsetMs(recentDiffsMs) {
  if (!Array.isArray(recentDiffsMs) || recentDiffsMs.length === 0) return null;
  const sum = recentDiffsMs.reduce((acc, v) => acc + v, 0);
  return Math.round(sum / recentDiffsMs.length);
}

/**
 * Detects steady systematic offset across the last 4–5 taps (e.g., Bluetooth headphone latency).
 * Returns null if rhythm spread is wide or already well-centered.
 */
export function suggestLatencyCalibration(recentDiffsMs, currentOffsetMs) {
  if (!Array.isArray(recentDiffsMs) || recentDiffsMs.length < 4) {
    return null;
  }

  const avg = recentDiffsMs.reduce((sum, v) => sum + v, 0) / recentDiffsMs.length;
  const spread = Math.max(...recentDiffsMs) - Math.min(...recentDiffsMs);

  // Trigger only when taps are tightly clustered (spread <= 95ms) yet systematically off by >= 60ms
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

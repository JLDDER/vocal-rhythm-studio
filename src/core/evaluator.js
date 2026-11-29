/**
 * Pure-function timing evaluation and smart Bluetooth/device offset detector.
 * Input-source agnostic: works identically for touch, keyboard, or future V2 microphone onset detection.
 */

export const DEFAULT_THRESHOLDS = Object.freeze({
  perfectMs: 48,
  closeMs: 115,
  maxEvalMs: 340,
});

/**
 * Evaluates a trigger timestamp against candidate target beat timestamps
 * after compensating for output audio latency.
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
      direction: 'none',
      meterPct: 50,
      isEvaluated: false,
    };
  }

  const diffMs = Math.round(bestDiffSec * 1000);
  const absMs = Math.abs(diffMs);
  const clamped = Math.max(-200, Math.min(200, diffMs));
  const meterPct = 50 + (clamped / 200) * 44;

  let zone = 'miss';
  if (absMs <= thresholds.perfectMs) zone = 'perfect';
  else if (absMs <= thresholds.closeMs) zone = 'close';
  else if (absMs <= thresholds.maxEvalMs) zone = 'far';

  const direction = diffMs < 0 ? 'early' : (diffMs > 0 ? 'late' : 'exact');

  return {
    diffMs,
    absMs,
    zone,
    direction,
    meterPct,
    isEvaluated: absMs <= thresholds.maxEvalMs,
  };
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

  // Trigger only when taps are tightly clustered (spread <= 90ms) yet systematically off by >= 65ms
  if (Math.abs(avg) < 65 || spread > 90) {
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

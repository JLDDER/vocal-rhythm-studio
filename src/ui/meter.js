/**
 * Renders the Hardware Tap Pad, Studio Center-Zero Timing Rail,
 * 5-tap scatter distribution marks, and smart Bluetooth calibration prompt.
 */

export class MeterView {
  constructor({
    tapPadEl,
    tapTitleEl,
    feedbackEl,
    streakEl,
    scatterEl,
    needleEl,
    calBannerEl,
    calTextEl,
  }) {
    this.tapPadEl = tapPadEl;
    this.tapTitleEl = tapTitleEl;
    this.feedbackEl = feedbackEl;
    this.streakEl = streakEl;
    this.scatterEl = scatterEl;
    this.needleEl = needleEl;
    this.calBannerEl = calBannerEl;
    this.calTextEl = calTextEl;
    this.pressTimer = null;
  }

  flashPressed() {
    this.tapPadEl.classList.add('is-pressed');
    clearTimeout(this.pressTimer);
    this.pressTimer = setTimeout(() => {
      this.tapPadEl.classList.remove('is-pressed');
    }, 95);
  }

  syncMode(muteTest) {
    this.tapTitleEl.textContent = muteTest
      ? '預判「回歸第 1 拍」同時按下'
      : '預判「進唱點」同時按下';
  }

  showIdleNotice() {
    this.feedbackEl.className = 'tap-feedback';
    this.feedbackEl.textContent = '請先按「開始」，再於進唱點同時按下測試';
  }

  renderResult(result, { recentDiffs, hits, total, calibrationSuggestion }) {
    const sign = result.diffMs > 0 ? '+' : '';
    const colorVar = result.zone === 'perfect'
      ? 'var(--ok)'
      : (result.zone === 'close' ? 'var(--warn)' : 'var(--err)');

    this.needleEl.style.opacity = '1';
    this.needleEl.style.left = `${result.meterPct}%`;
    this.needleEl.style.backgroundColor = colorVar;

    // Render faded scatter marks of the last 5 evaluated taps directly on the rail
    this.scatterEl.innerHTML = '';
    recentDiffs.forEach((d) => {
      const dot = document.createElement('span');
      const clamped = Math.max(-200, Math.min(200, d));
      const pct = 50 + (clamped / 200) * 44;
      const abs = Math.abs(d);
      const dotColor = abs <= 48 ? 'var(--ok)' : (abs <= 115 ? 'var(--warn)' : 'var(--err)');
      dot.className = 'scatter-mark';
      dot.style.left = `${pct}%`;
      dot.style.backgroundColor = dotColor;
      this.scatterEl.appendChild(dot);
    });

    this.feedbackEl.className = `tap-feedback zone-${result.zone}`;
    if (result.zone === 'perfect') {
      this.feedbackEl.textContent = `精準命中（${sign}${result.diffMs} ms）`;
    } else if (result.zone === 'close') {
      this.feedbackEl.textContent = result.direction === 'early'
        ? `略搶拍（${result.diffMs} ms，早了一點）`
        : `略拖拍（+${result.diffMs} ms，晚了一點）`;
    } else if (result.zone === 'far') {
      this.feedbackEl.textContent = result.direction === 'early'
        ? `明顯搶拍（${result.diffMs} ms）— 吸氣後穩住再出聲`
        : `明顯拖拍（+${result.diffMs} ms）— 試著預判提早落手`;
    } else {
      this.feedbackEl.textContent = '偏離目標拍太多，先聽 1 小節伴奏再試';
    }

    this.streakEl.textContent = `${hits}/${total} 精準`;

    if (calibrationSuggestion) {
      const avgSign = calibrationSuggestion.averageDiffMs > 0 ? '+' : '';
      const propSign = calibrationSuggestion.suggestedOffsetMs >= 0 ? '+' : '';
      this.calTextEl.textContent = `最近幾次節奏很穩，但固定偏移 ${avgSign}${calibrationSuggestion.averageDiffMs} ms（可能是藍牙或裝置延遲），要自動調整補償為 ${propSign}${calibrationSuggestion.suggestedOffsetMs} ms 嗎？`;
      this.calBannerEl.classList.remove('is-hidden');
    } else {
      this.calBannerEl.classList.add('is-hidden');
    }
  }

  reset(muteTest) {
    this.syncMode(muteTest);
    this.feedbackEl.className = 'tap-feedback';
    this.feedbackEl.textContent = muteTest
      ? '靜音 1 小節後，預判第 1 拍回歸同時按下'
      : '預判拍點落下，即時顯示搶拍 / 拖拍毫秒數';
    this.streakEl.textContent = '';
    this.scatterEl.innerHTML = '';
    this.needleEl.style.opacity = '0';
    this.calBannerEl.classList.add('is-hidden');
  }
}

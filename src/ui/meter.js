/**
 * Renders the Hardware Tap Pad, dynamic tolerance sweetspot on the Center-Zero Timing Rail,
 * 5-tap scatter distribution marks, average offset readout, and smart Bluetooth calibration prompt.
 */

export class MeterView {
  constructor({
    tapPadEl,
    tapTitleEl,
    feedbackEl,
    streakEl,
    sweetspotEl,
    scatterEl,
    needleEl,
    calBannerEl,
    calTextEl,
  }) {
    this.tapPadEl = tapPadEl;
    this.tapTitleEl = tapTitleEl;
    this.feedbackEl = feedbackEl;
    this.streakEl = streakEl;
    this.sweetspotEl = sweetspotEl;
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

  syncMode({ muteTest, isEveryBeat, tier }) {
    if (muteTest) {
      this.tapTitleEl.textContent = '預判「回歸第 1 拍」同時按下';
    } else if (isEveryBeat) {
      this.tapTitleEl.textContent = '跟著 1、2、3、4 每拍連續按下';
    } else {
      this.tapTitleEl.textContent = '預判「進唱點」同時按下';
    }

    // Dynamically resize the green on-beat sweetspot rail to match tolerance tier (±90 / ±70 / ±45ms)
    if (this.sweetspotEl && tier) {
      const halfWidthPct = (Math.min(200, tier.goodMs) / 200) * 44;
      this.sweetspotEl.style.left = `${(50 - halfWidthPct).toFixed(2)}%`;
      this.sweetspotEl.style.width = `${(halfWidthPct * 2).toFixed(2)}%`;
    }
  }

  showIdleNotice() {
    this.feedbackEl.className = 'tap-feedback';
    this.feedbackEl.textContent = '請先按「開始」，再照著拍子按下測試';
  }

  renderResult(result, { recentDiffs, avgOffsetMs, hits, total, tier, calibrationSuggestion }) {
    const sign = result.diffMs > 0 ? '+' : '';
    const colorVar = result.isHit
      ? 'var(--ok)'
      : (result.zone === 'close' ? 'var(--warn)' : 'var(--err)');

    this.needleEl.style.opacity = '1';
    this.needleEl.style.left = `${result.meterPct}%`;
    this.needleEl.style.backgroundColor = colorVar;

    // Render faded scatter marks of recent evaluated taps directly on the rail
    this.scatterEl.innerHTML = '';
    recentDiffs.forEach((d) => {
      const dot = document.createElement('span');
      const clamped = Math.max(-200, Math.min(200, d));
      const pct = 50 + (clamped / 200) * 44;
      const abs = Math.abs(d);
      const dotColor = abs <= tier.goodMs ? 'var(--ok)' : (abs <= tier.closeMs ? 'var(--warn)' : 'var(--err)');
      dot.className = 'scatter-mark';
      dot.style.left = `${pct}%`;
      dot.style.backgroundColor = dotColor;
      this.scatterEl.appendChild(dot);
    });

    this.feedbackEl.className = `tap-feedback zone-${result.isHit ? 'perfect' : result.zone}`;
    if (result.zone === 'perfect') {
      this.feedbackEl.textContent = `神準正中（${sign}${result.diffMs} ms）`;
    } else if (result.zone === 'good') {
      this.feedbackEl.textContent = `在拍上（${sign}${result.diffMs} ms）`;
    } else if (result.zone === 'close') {
      this.feedbackEl.textContent = result.direction === 'early'
        ? `略搶拍（${result.diffMs} ms，再穩半絲）`
        : `略拖拍（+${result.diffMs} ms，再早半絲）`;
    } else if (result.zone === 'far') {
      this.feedbackEl.textContent = result.direction === 'early'
        ? `明顯搶拍（${result.diffMs} ms）— 別急，靠腳尖穩住`
        : `明顯拖拍（+${result.diffMs} ms）— 預判拍點提早落手`;
    } else {
      this.feedbackEl.textContent = '偏離目標拍太多，先聽 1 小節再試';
    }

    const avgLabel = Number.isFinite(avgOffsetMs)
      ? ` · 平均 ${avgOffsetMs > 0 ? '+' : ''}${avgOffsetMs}ms`
      : '';
    this.streakEl.textContent = `${hits}/${total} 在拍上${avgLabel}`;

    if (calibrationSuggestion) {
      const avgSign = calibrationSuggestion.averageDiffMs > 0 ? '+' : '';
      const propSign = calibrationSuggestion.suggestedOffsetMs >= 0 ? '+' : '';
      this.calTextEl.textContent = `你的穩定度其實很好，只是固定偏移 ${avgSign}${calibrationSuggestion.averageDiffMs} ms（很可能是藍牙或手機延遲），要將補償調成 ${propSign}${calibrationSuggestion.suggestedOffsetMs} ms 嗎？`;
      this.calBannerEl.classList.remove('is-hidden');
    } else {
      this.calBannerEl.classList.add('is-hidden');
    }
  }

  reset({ muteTest, isEveryBeat, tier }) {
    this.syncMode({ muteTest, isEveryBeat, tier });
    this.feedbackEl.className = 'tap-feedback';
    this.feedbackEl.textContent = muteTest
      ? '靜音 1 小節後，預判第 1 拍回歸同時按下'
      : (isEveryBeat ? '跟著 1、2、3、4 連續點按，快速鎖住穩定節拍' : `預判拍點落下，綠區 ${tier.rangeLabel} 內皆算在拍上`);
    this.streakEl.textContent = '';
    this.scatterEl.innerHTML = '';
    this.needleEl.style.opacity = '0';
    this.calBannerEl.classList.add('is-hidden');
  }
}

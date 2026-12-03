/**
 * Renders the Hardware Tap Pad (with 0ms status color flash), dynamic tolerance sweetspot,
 * 5-tap scatter distribution marks, live latency-immune Jitter readout, and Bluetooth calibration banner.
 */

export class MeterView {
  constructor({
    tapPadEl,
    tapTitleEl,
    meterBlockEl,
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
    this.meterBlockEl = meterBlockEl;
    this.feedbackEl = feedbackEl;
    this.streakEl = streakEl;
    this.sweetspotEl = sweetspotEl;
    this.scatterEl = scatterEl;
    this.needleEl = needleEl;
    this.calBannerEl = calBannerEl;
    this.calTextEl = calTextEl;
    this.pressTimer = null;
  }

  /**
   * Immediate 0ms tactile visual pulse on pointerdown, color-coded by result zone.
   */
  flashPressed(zone = 'neutral') {
    this.tapPadEl.classList.remove('is-pressed', 'flash-hit', 'flash-close', 'flash-far');
    this.tapPadEl.classList.add('is-pressed');
    if (zone === 'perfect' || zone === 'good') this.tapPadEl.classList.add('flash-hit');
    else if (zone === 'close') this.tapPadEl.classList.add('flash-close');
    else if (zone === 'far' || zone === 'miss') this.tapPadEl.classList.add('flash-far');

    clearTimeout(this.pressTimer);
    this.pressTimer = setTimeout(() => {
      this.tapPadEl.classList.remove('is-pressed', 'flash-hit', 'flash-close', 'flash-far');
    }, 110);
  }

  syncMode({ mode, muteTest, isEveryBeat, tier }) {
    if (this.meterBlockEl) {
      this.meterBlockEl.classList.toggle('is-rail-hidden', mode === 'calibration' || mode === 'continuation');
    }

    if (mode === 'calibration') {
      this.tapTitleEl.textContent = '校準中：跟著木魚連續按下';
    } else if (mode === 'continuation') {
      this.tapTitleEl.textContent = '跟打 8 拍 → 停聲後繼續點 8 拍';
    } else if (muteTest) {
      this.tapTitleEl.textContent = '預判「回歸第 1 拍」同時按下';
    } else if (isEveryBeat) {
      this.tapTitleEl.textContent = '跟著 1、2、3、4 每拍連續按下';
    } else {
      this.tapTitleEl.textContent = '預判「進唱點」同時按下';
    }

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

  showSimpleStatus(text, subRight = '') {
    this.feedbackEl.className = 'tap-feedback';
    this.feedbackEl.textContent = text;
    this.streakEl.textContent = subRight;
  }

  renderResult(result, { recentDiffs, avgOffsetMs, liveJitterMs, hits, total, tier, calibrationSuggestion }) {
    const sign = result.diffMs > 0 ? '+' : '';
    const colorVar = result.isHit
      ? 'var(--ok)'
      : (result.zone === 'close' ? 'var(--warn)' : 'var(--err)');

    this.needleEl.style.opacity = '1';
    this.needleEl.style.left = `${result.meterPct}%`;
    this.needleEl.style.backgroundColor = colorVar;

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
        ? `略搶拍（${result.diffMs} ms，再穩一點）`
        : `略拖拍（+${result.diffMs} ms，再早一點）`;
    } else if (result.zone === 'far') {
      this.feedbackEl.textContent = result.direction === 'early'
        ? `明顯搶拍（${result.diffMs} ms）— 別急，用腳尖穩住`
        : `明顯拖拍（+${result.diffMs} ms）— 預判拍點提早落手`;
    } else {
      this.feedbackEl.textContent = '偏離目標拍太多，先聽 1 小節再試';
    }

    const parts = [`${hits}/${total} 在拍上`];
    if (Number.isFinite(liveJitterMs)) {
      parts.push(`穩度 ±${liveJitterMs}ms`);
    } else if (Number.isFinite(avgOffsetMs)) {
      parts.push(`平均 ${avgOffsetMs > 0 ? '+' : ''}${avgOffsetMs}ms`);
    }
    this.streakEl.textContent = parts.join(' · ');

    if (calibrationSuggestion) {
      const avgSign = calibrationSuggestion.averageDiffMs > 0 ? '+' : '';
      const propSign = calibrationSuggestion.suggestedOffsetMs >= 0 ? '+' : '';
      this.calTextEl.textContent = `你的穩定度很好，只是固定偏移 ${avgSign}${calibrationSuggestion.averageDiffMs} ms（可能是裝置或藍牙延遲），要將補償調成 ${propSign}${calibrationSuggestion.suggestedOffsetMs} ms 嗎？`;
      this.calBannerEl.classList.remove('is-hidden');
    } else {
      this.calBannerEl.classList.add('is-hidden');
    }
  }

  reset({ mode = 'standard', muteTest, isEveryBeat, tier }) {
    this.syncMode({ mode, muteTest, isEveryBeat, tier });
    this.feedbackEl.className = 'tap-feedback';
    if (mode === 'calibration') {
      this.feedbackEl.textContent = '前 2 拍先聽，第 3 拍起跟著木魚連續點 8 下';
    } else if (mode === 'continuation') {
      this.feedbackEl.textContent = '同步 8 拍後聲音會消失，請照原本速度繼續點完 8 下';
    } else if (muteTest) {
      this.feedbackEl.textContent = '靜音 1 小節後，預判第 1 拍回歸同時按下';
    } else if (isEveryBeat) {
      this.feedbackEl.textContent = '跟著 1、2、3、4 連續點按，同步量測準度與穩度';
    } else {
      this.feedbackEl.textContent = `預判拍點落下，綠區 ${tier.rangeLabel} 內皆算在拍上`;
    }
    this.streakEl.textContent = '';
    this.scatterEl.innerHTML = '';
    this.needleEl.style.opacity = '0';
    this.calBannerEl.classList.add('is-hidden');
  }
}

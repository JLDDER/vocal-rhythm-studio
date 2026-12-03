/**
 * Renders:
 * 1. Standard Bar Progression + 8-Step Subdivision Sequencer Grid (with 100% WYSIWYG Prep-Bar parity)
 * 2. 16-LED Synchronization-Continuation Strip (8+8 test)
 * 3. 10-LED 5-Second Hardware Calibration Strip
 */

import { TIME_SIGNATURES, resolveDrillCueIndices } from '../presets/drills.js';
import { getProgression, getChordForBar } from '../presets/progressions.js';
import { getInstrument } from '../audio/instruments/registry.js';

export class SequencerView {
  constructor({
    barStripEl,
    barPillsEl,
    cueSummaryEl,
    gridEl,
    specialStripEl,
    liveCueEl,
  }) {
    this.barStripEl = barStripEl;
    this.barPillsEl = barPillsEl;
    this.cueSummaryEl = cueSummaryEl;
    this.gridEl = gridEl;
    this.specialStripEl = specialStripEl;
    this.liveCueEl = liveCueEl;
    this.barChipEls = [];
    this.stepEls = [];
    this.currentCues = null;
  }

  _setStepRoles({ showBreath, showSing, isMute, isEveryBeat }) {
    const cues = this.currentCues;
    if (!cues) return;
    const singSet = new Set(cues.singBarSteps);

    this.stepEls.forEach((el, idx) => {
      const isSingCell = showSing && singSet.has(idx);
      const isBreathCell = showBreath && idx === cues.breathBarStep;

      el.classList.toggle('role-sing', isSingCell);
      el.classList.toggle('role-breath', !isSingCell && isBreathCell);

      const roleEl = el.querySelector('.step-role');
      if (!roleEl) return;

      if (isSingCell) {
        roleEl.className = 'step-role is-sing';
        roleEl.textContent = isMute ? '回歸' : (isEveryBeat ? '點拍' : '進唱');
      } else if (isBreathCell) {
        roleEl.className = 'step-role is-breath';
        roleEl.textContent = isMute ? '預備' : '吸氣';
      } else {
        roleEl.className = 'step-role';
        roleEl.textContent = '';
      }
    });
  }

  showStandardMode(state) {
    this.specialStripEl.classList.add('is-hidden');
    this.barStripEl.classList.remove('is-hidden');
    this.gridEl.classList.remove('is-hidden');
    this.rebuild(state);
  }

  rebuild(state) {
    const meter = TIME_SIGNATURES['4/4'];
    const prog = getProgression(state.progressionId);
    const inst = getInstrument(state.instrument);
    const stepsPerBar = meter.beatsPerBar * meter.subPerBeat;
    const cues = resolveDrillCueIndices({
      patternKey: state.patternKey,
      barsPerCycle: prog.bars,
      entryBarIndex: prog.entryBarIndex,
      stepsPerBar,
      subPerBeat: meter.subPerBeat,
      muteTest: state.muteTest,
      prepBarMode: state.prepBarMode,
    });
    this.currentCues = cues;

    if (cues.isContinuationTest) {
      this.renderContinuationIdle(state.bpm);
      return;
    }

    this.specialStripEl.classList.add('is-hidden');
    this.barStripEl.classList.remove('is-hidden');
    this.gridEl.classList.remove('is-hidden');

    // 1. Bar Progression Chips
    this.barPillsEl.innerHTML = '';
    this.barChipEls = [];
    const activeBarsSet = new Set(cues.activeEntryBars);

    for (let b = 0; b < prog.bars; b++) {
      const chip = document.createElement('span');
      const isSilentBar = b === cues.silentBarIndex;
      chip.className = `bar-chip${isSilentBar ? ' is-silent-chip' : ''}`;
      const chord = getChordForBar(state.progressionId, b);

      const isScoredBar = !state.muteTest && !cues.isEveryBeat && activeBarsSet.has(b);
      let labelHtml = `<span>小節 ${b + 1}</span>`;
      if (isSilentBar) {
        labelHtml += `<span class="chord-tag">靜音</span>`;
      } else if (inst.usesChords) {
        labelHtml += `<span class="chord-tag">${chord.name}</span>`;
      } else if (cues.prepBarMode && !isScoredBar && !state.muteTest) {
        labelHtml += `<span class="chord-tag">預備</span>`;
      }
      if (isScoredBar) {
        labelHtml += `<span class="entry-dot" title="計分進唱小節"></span>`;
      }

      chip.innerHTML = labelHtml;
      this.barPillsEl.appendChild(chip);
      this.barChipEls.push(chip);
    }

    this.cueSummaryEl.textContent = cues.hint;

    // 2. 8-Step Sequencer Keys
    this.gridEl.innerHTML = '';
    this.stepEls = [];

    meter.stepLabels.forEach((label, idx) => {
      const el = document.createElement('div');
      const isMain = idx % meter.subPerBeat === 0;
      el.className = `step-key${isMain ? ' is-main' : ''}`;
      el.innerHTML = `
        <span class="step-num">${label}</span>
        <span class="step-cue">${inst.stepCues[idx] || '·'}</span>
        <span class="step-role"></span>
      `;
      this.gridEl.appendChild(el);
      this.stepEls.push(el);
    });

    this._setStepRoles({
      showBreath: true,
      showSing: true,
      isMute: state.muteTest,
      isEveryBeat: cues.isEveryBeat,
    });
  }

  renderStep(state, { cycleStep, barIndex, stepInBar }) {
    const cues = this.currentCues;
    if (!cues || cues.isContinuationTest) return;

    const inst = getInstrument(state.instrument);
    const isSilentNow = barIndex === cues.silentBarIndex;
    const activeBarsSet = new Set(cues.activeEntryBars);
    const isScoredBarNow = activeBarsSet.has(barIndex);
    const breathBarsSet = new Set(cues.breathCycleSteps.map((s) => Math.floor(s / 8)));
    const isBreathBarNow = breathBarsSet.has(barIndex);

    this.barChipEls.forEach((chip, idx) => {
      chip.classList.toggle('is-current', idx === barIndex);
    });

    // WYSIWYG parity: only display red "進唱" tag on bars where tapping actually scores!
    this._setStepRoles({
      showBreath: !isSilentNow && isBreathBarNow,
      showSing: !isSilentNow && isScoredBarNow,
      isMute: state.muteTest,
      isEveryBeat: cues.isEveryBeat,
    });

    this.stepEls.forEach((el, idx) => {
      el.classList.toggle('is-silent', isSilentNow);
      el.classList.toggle('is-active', !isSilentNow && idx === stepInBar);
    });

    if (isSilentNow) {
      this.liveCueEl.innerHTML = '<strong>靜音自數中</strong> — 心裡穩住 1 &amp; 2 &amp; 3 &amp; 4 &amp;，預判下一個第 1 拍同時按下';
      return;
    }

    if (cues.isEveryBeat) {
      this.liveCueEl.innerHTML = '<strong>每拍跟打</strong> — 跟著 1、2、3、4 連續穩定按下，同時量測準度與穩度（Jitter）';
      return;
    }

    if (cues.breathCycleSteps.includes(cycleStep)) {
      this.liveCueEl.innerHTML = '<strong>吸氣點</strong> — 快速放鬆吸氣，準備預判進唱';
    } else if (cues.targetCycleSteps.includes(cycleStep)) {
      this.liveCueEl.innerHTML = state.muteTest
        ? '<strong>第 1 拍回歸</strong> — 感受拍點是否與你心裡數的對齊'
        : '<strong>進唱點</strong> — 與伴奏同時開口唱「啦—」並落下觸控板';
    } else if (cues.prepBarMode && !isScoredBarNow) {
      const targetBar = cues.activeEntryBars[0] + 1;
      this.liveCueEl.innerHTML = `<strong>預備小節（此小節先聽、不按）</strong> — 準備於小節 ${targetBar} 進唱`;
    } else {
      this.liveCueEl.textContent = inst.idleTip;
    }
  }

  resetVisual(state) {
    const cues = this.currentCues;
    if (cues && cues.isContinuationTest) {
      this.renderContinuationIdle(state.bpm);
      return;
    }
    const inst = getInstrument(state.instrument);
    this.barChipEls.forEach((chip) => chip.classList.remove('is-current'));
    this.stepEls.forEach((el) => el.classList.remove('is-active', 'is-silent'));
    if (cues) {
      this._setStepRoles({
        showBreath: true,
        showSing: true,
        isMute: state.muteTest,
        isEveryBeat: cues.isEveryBeat,
      });
    }
    if (state.patternKey === 'everyBeat' && !state.muteTest) {
      this.liveCueEl.textContent = `按「開始」，跟著 1、2、3、4 每拍連續按下（目前：${inst.label}）`;
    } else if (state.prepBarMode && !state.muteTest) {
      const targetBar = (cues?.activeEntryBars?.[0] ?? 1) + 1;
      this.liveCueEl.textContent = `預備小節已開啟：先聽小節 1 抓速度，於小節 ${targetBar} 進唱點落下（目前：${inst.label}）`;
    } else {
      this.liveCueEl.textContent = `每小節對應拍點皆計分（目前：${inst.label} · 已對齊聽覺重心）`;
    }
  }

  // --- 8+8 Synchronization-Continuation Strip ---
  renderContinuationIdle(bpm) {
    this.barStripEl.classList.add('is-hidden');
    this.gridEl.classList.add('is-hidden');
    this.specialStripEl.classList.remove('is-hidden');
    this.specialStripEl.innerHTML = `
      <div class="special-head">
        <span class="special-title">8+8 續拍測驗（${bpm} BPM · 不受手機延遲影響）</span>
        <span class="cue-summary">同步 0/8 · 續拍 0/8</span>
      </div>
      <div class="led-strip" aria-label="16 拍進度">
        ${Array.from({ length: 16 }, (_, i) => `<i class="led-pip${i === 8 ? ' is-gap' : ''}"></i>`).join('')}
      </div>
    `;
    this.liveCueEl.innerHTML = '按「開始」：先跟著清脆木魚<strong>同步點 8 拍</strong>，聲音停掉後<strong>自己照原速度再點 8 拍</strong>。';
  }

  renderContinuationProgress({ phase, heardBeats, syncTaps, contTaps, syncTotal, contTotal }) {
    this.barStripEl.classList.add('is-hidden');
    this.gridEl.classList.add('is-hidden');
    this.specialStripEl.classList.remove('is-hidden');

    const pips = [];
    for (let i = 0; i < syncTotal + contTotal; i++) {
      let cls = 'led-pip';
      if (i === syncTotal) cls += ' is-gap';
      if (i < syncTotal) {
        if (i < heardBeats) cls += ' is-beat';
      } else {
        if (i - syncTotal < contTaps) cls += ' is-tap';
      }
      pips.push(`<i class="${cls}"></i>`);
    }

    this.specialStripEl.innerHTML = `
      <div class="special-head">
        <span class="special-title">8+8 續拍測驗</span>
        <span class="cue-summary">同步 ${syncTaps}/${syncTotal} · 續拍 ${contTaps}/${contTotal}</span>
      </div>
      <div class="led-strip">${pips.join('')}</div>
    `;

    if (phase === 'ready') {
      this.liveCueEl.innerHTML = '<strong>準備開始…</strong> — 手指放在下方觸控板，聽到木魚立刻跟打';
    } else if (phase === 'sync') {
      this.liveCueEl.innerHTML = '<strong>跟著節拍同步點！</strong> — 穩定跟打前 8 拍，記住這個速度';
    } else {
      this.liveCueEl.innerHTML = '<strong>節拍消失了，繼續點！</strong> — 照剛才的速度自己再點完 8 下';
    }
  }

  renderContinuationResult(result) {
    this.barStripEl.classList.add('is-hidden');
    this.gridEl.classList.add('is-hidden');
    this.specialStripEl.classList.remove('is-hidden');

    if (!result.valid) {
      this.specialStripEl.innerHTML = `
        <div class="special-head">
          <span class="special-title">8+8 續拍測驗 — 未完成</span>
        </div>
        <p class="special-error">${result.reason}</p>
      `;
      this.liveCueEl.textContent = '再按一次「開始」重新測驗即可。';
      return;
    }

    const driftSign = result.driftPct > 0 ? '+' : '';
    this.specialStripEl.innerHTML = `
      <div class="special-head">
        <span class="special-title">8+8 續拍測驗結果（${result.bpm} BPM）</span>
        <span class="cue-summary">裝置延遲 0 影響</span>
      </div>
      <div class="result-grid">
        <div class="result-metric">
          <span class="result-label">間隔穩定度（Jitter）</span>
          <span class="result-value">±${result.jitterMs} ms</span>
          <span class="result-sub">${result.steadinessLabel}</span>
        </div>
        <div class="result-metric">
          <span class="result-label">無聲續拍速度漂移</span>
          <span class="result-value">${result.driftLabel}</span>
          <span class="result-sub">平均 ${result.meanIntervalMs}ms（${driftSign}${result.driftPct}%）</span>
        </div>
      </div>
    `;
    this.liveCueEl.textContent = '這兩項指標只看你的點擊間隔，不受手機喇叭或藍牙延遲影響；可按「開始」再測一次。';
  }

  // --- 5-Second Calibration Strip ---
  renderCalibrationProgress({ beatIndex, totalBeats, prepBeats, tapCount, phase }) {
    this.barStripEl.classList.add('is-hidden');
    this.gridEl.classList.add('is-hidden');
    this.specialStripEl.classList.remove('is-hidden');

    const pips = [];
    for (let i = 0; i < totalBeats; i++) {
      let cls = 'led-pip';
      if (i === prepBeats) cls += ' is-gap';
      if (i < prepBeats) {
        if (i <= beatIndex) cls += ' is-prep';
      } else if (i - prepBeats < tapCount) {
        cls += ' is-tap';
      } else if (i <= beatIndex) {
        cls += ' is-beat';
      }
      pips.push(`<i class="${cls}"></i>`);
    }

    this.specialStripEl.innerHTML = `
      <div class="special-head">
        <span class="special-title">5 秒延遲自動校準（100 BPM 木魚）</span>
        <span class="cue-summary">已取樣 ${tapCount}/${totalBeats - prepBeats}</span>
      </div>
      <div class="led-strip">${pips.join('')}</div>
    `;

    if (phase === 'ready' || phase === 'prep') {
      this.liveCueEl.innerHTML = '<strong>前 2 拍先聽速度…</strong> — 第 3 拍起跟著木魚連續點 8 下';
    } else {
      this.liveCueEl.innerHTML = '<strong>跟著木魚穩定點下去！</strong> — 不要看燈，閉眼用耳朵聽最準';
    }
  }

  renderCalibrationResult(result) {
    this.barStripEl.classList.add('is-hidden');
    this.gridEl.classList.add('is-hidden');
    this.specialStripEl.classList.remove('is-hidden');

    if (!result.valid) {
      this.specialStripEl.innerHTML = `
        <div class="special-head">
          <span class="special-title">校準未完成</span>
        </div>
        <p class="special-error">${result.reason}</p>
      `;
      this.liveCueEl.textContent = '請再點一次「5 秒校準」，或直接按「開始」練習。';
      return;
    }

    const sign = result.calibratedOffsetMs >= 0 ? '+' : '';
    this.specialStripEl.innerHTML = `
      <div class="special-head">
        <span class="special-title">校準完成並已自動套用</span>
        <span class="cue-summary">共取樣 ${result.sampleCount} 拍</span>
      </div>
      <div class="result-grid">
        <div class="result-metric">
          <span class="result-label">個人硬體延遲零點</span>
          <span class="result-value">${sign}${result.calibratedOffsetMs} ms</span>
          <span class="result-sub">已儲存至耳機／藍牙補償</span>
        </div>
        <div class="result-metric">
          <span class="result-label">校準過程穩定度</span>
          <span class="result-value">±${result.jitterMs ?? result.spreadMs} ms</span>
          <span class="result-sub">${result.steadinessLabel || '取樣有效'}</span>
        </div>
      </div>
    `;
    this.liveCueEl.textContent = '之後按「開始」就會以這個零點為基準，所有樂器的第一拍都已對齊你的耳朵！';
  }
}

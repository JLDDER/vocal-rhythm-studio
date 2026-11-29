/**
 * Renders the Bar Progression Strip and 8-Step Subdivision Sequencer Grid.
 */

import { TIME_SIGNATURES, resolveDrillCueIndices } from '../presets/drills.js';
import { getProgression, getChordForBar } from '../presets/progressions.js';
import { getInstrument } from '../audio/instruments/registry.js';

export class SequencerView {
  constructor({ barPillsEl, cueSummaryEl, gridEl, liveCueEl }) {
    this.barPillsEl = barPillsEl;
    this.cueSummaryEl = cueSummaryEl;
    this.gridEl = gridEl;
    this.liveCueEl = liveCueEl;
    this.barChipEls = [];
    this.stepEls = [];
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
    });

    // 1. Rebuild Bar Progression Chips (2-bar or 4-bar)
    this.barPillsEl.innerHTML = '';
    this.barChipEls = [];
    const entryBar = Math.floor(cues.singCycleStep / stepsPerBar);
    for (let b = 0; b < prog.bars; b++) {
      const chip = document.createElement('span');
      const isSilentBar = b === cues.silentBarIndex;
      chip.className = `bar-chip${isSilentBar ? ' is-silent-chip' : ''}`;
      const chord = getChordForBar(state.progressionId, b);

      const isEntryBar = !state.muteTest && !cues.isEveryBeat && b === entryBar;
      let labelHtml = `<span>小節 ${b + 1}</span>`;
      if (isSilentBar) {
        labelHtml += `<span class="chord-tag">靜音</span>`;
      } else if (inst.usesChords) {
        labelHtml += `<span class="chord-tag">${chord.name}</span>`;
      }
      if (isEntryBar) {
        labelHtml += `<span class="entry-dot" title="進唱小節"></span>`;
      }

      chip.innerHTML = labelHtml;
      this.barPillsEl.appendChild(chip);
      this.barChipEls.push(chip);
    }

    this.cueSummaryEl.textContent = cues.hint;

    // 2. Rebuild 8-Step Hardware Sequencer Keys
    this.gridEl.innerHTML = '';
    this.stepEls = [];
    const singSet = new Set(cues.singBarSteps);

    meter.stepLabels.forEach((label, idx) => {
      const el = document.createElement('div');
      const isMain = idx % meter.subPerBeat === 0;
      const isBreath = idx === cues.breathBarStep;
      const isSing = singSet.has(idx);

      let roleClass = '';
      let roleHtml = '<span class="step-role"></span>';
      if (isSing) {
        roleClass = 'role-sing';
        const tag = state.muteTest ? '回歸' : (cues.isEveryBeat ? '點拍' : '進唱');
        roleHtml = `<span class="step-role is-sing">${tag}</span>`;
      } else if (isBreath) {
        roleClass = 'role-breath';
        roleHtml = `<span class="step-role is-breath">${state.muteTest ? '預備' : '吸氣'}</span>`;
      }

      el.className = `step-key${isMain ? ' is-main' : ''} ${roleClass}`;
      el.innerHTML = `
        <span class="step-num">${label}</span>
        <span class="step-cue">${inst.stepCues[idx] || '·'}</span>
        ${roleHtml}
      `;
      this.gridEl.appendChild(el);
      this.stepEls.push(el);
    });
  }

  renderStep(state, { cycleStep, barIndex, stepInBar }) {
    const meter = TIME_SIGNATURES['4/4'];
    const prog = getProgression(state.progressionId);
    const inst = getInstrument(state.instrument);
    const cues = resolveDrillCueIndices({
      patternKey: state.patternKey,
      barsPerCycle: prog.bars,
      entryBarIndex: prog.entryBarIndex,
      stepsPerBar: meter.beatsPerBar * meter.subPerBeat,
      subPerBeat: meter.subPerBeat,
      muteTest: state.muteTest,
    });

    const isSilentNow = barIndex === cues.silentBarIndex;

    this.barChipEls.forEach((chip, idx) => {
      chip.classList.toggle('is-current', idx === barIndex);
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
      this.liveCueEl.innerHTML = '<strong>每拍跟打暖身</strong> — 跟著 1、2、3、4 連續穩定點下去，先讓身體進入慣性';
      return;
    }

    if (cycleStep === cues.breathCycleStep) {
      this.liveCueEl.innerHTML = '<strong>吸氣點</strong> — 快速放鬆吸氣，準備預判進唱';
    } else if (cycleStep === cues.singCycleStep) {
      this.liveCueEl.innerHTML = state.muteTest
        ? '<strong>第 1 拍回歸</strong> — 感受拍點是否與你心裡數的對齊'
        : '<strong>進唱點</strong> — 與伴奏同時開口唱「啦—」並落下觸控板';
    } else {
      this.liveCueEl.textContent = inst.idleTip;
    }
  }

  resetVisual(state) {
    const inst = getInstrument(state.instrument);
    this.barChipEls.forEach((chip) => chip.classList.remove('is-current'));
    this.stepEls.forEach((el) => el.classList.remove('is-active', 'is-silent'));
    this.liveCueEl.textContent = state.patternKey === 'everyBeat' && !state.muteTest
      ? `按「開始」，跟著 1、2、3、4 每拍連續按下（目前：${inst.label}）`
      : `按「開始」聽 1 小節抓速度，再預判進唱點同時落下（目前：${inst.label}）`;
  }
}

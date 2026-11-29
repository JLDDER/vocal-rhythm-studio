/**
 * Manages the iPhone Add-to-Home-Screen guide & Audio Diagnostics dialog.
 * Automatically hides the install shortcut once launched in standalone PWA mode.
 */

export function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
}

export function initInstallModal({ openBtn, dialogEl, closeBtn, diagEl, getDiagnostics }) {
  if (isRunningStandalone() && openBtn) {
    openBtn.classList.add('is-hidden');
  }

  function renderDiag() {
    if (!diagEl || !getDiagnostics) return;
    const d = getDiagnostics();
    diagEl.innerHTML = `
      <dt>音訊引擎</dt><dd>${d.mode === 'webaudio' ? 'Web Audio API' : 'HTML5 相容模式'}</dd>
      <dt>引擎狀態</dt><dd>${d.ctxState}</dd>
      <dt>取樣率</dt><dd>${d.sampleRate ? d.sampleRate + ' Hz' : '—'}</dd>
      <dt>系統偵測延遲</dt><dd>${d.sysLatencyMs} ms</dd>
      <dt>iOS 聲道</dt><dd>${d.audioSessionType}</dd>
    `;
  }

  if (openBtn && dialogEl) {
    openBtn.addEventListener('click', () => {
      renderDiag();
      if (typeof dialogEl.showModal === 'function') {
        dialogEl.showModal();
      } else {
        dialogEl.setAttribute('open', '');
      }
    });
  }

  if (closeBtn && dialogEl) {
    closeBtn.addEventListener('click', () => {
      if (typeof dialogEl.close === 'function') dialogEl.close();
      else dialogEl.removeAttribute('open');
    });
  }

  if (dialogEl) {
    dialogEl.addEventListener('click', (e) => {
      if (e.target === dialogEl && typeof dialogEl.close === 'function') {
        dialogEl.close();
      }
    });
  }

  return { renderDiag };
}

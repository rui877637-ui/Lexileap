/* ==========================================================================
   LexiLeap 7.0 Spotlight Coach-Marks Tour Engine (window.LexiTour)
   - Supports multi-step (1/3 -> 2/3 -> 3/3) & single-step contextual callouts
   - Dynamically highlights exact DOM target(s) via spotlight box-shadow cutout
   - Auto-positions tooltip bubble above or below target with aligned arrow
   - Built-in queue so overlapping guides never collide on screen
   ========================================================================== */
(function () {
  let activeTour = null;   // { steps, index, onDone }
  let pendingQueue = [];   // Queued tours if one is already open
  let resizeBound = false;

  function $(id) { return document.getElementById(id); }

  function resolveRect(targetSpec) {
    const selectors = Array.isArray(targetSpec) ? targetSpec : [targetSpec];
    const rects = [];
    for (const sel of selectors) {
      const el = typeof sel === 'string'
        ? (document.getElementById(sel) || document.querySelector(sel))
        : sel;
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push(r);
    }
    if (!rects.length) return null;

    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const r of rects) {
      left = Math.min(left, r.left);
      top = Math.min(top, r.top);
      right = Math.max(right, r.right);
      bottom = Math.max(bottom, r.bottom);
    }
    const pad = 6;
    return {
      left: Math.max(4, left - pad),
      top: Math.max(4, top - pad),
      right: Math.min(window.innerWidth - 4, right + pad),
      bottom: Math.min(window.innerHeight - 4, bottom + pad),
      width: Math.min(window.innerWidth - 8, right - left + pad * 2),
      height: Math.min(window.innerHeight - 8, bottom - top + pad * 2)
    };
  }

  function renderActiveStep() {
    const layer = $('tour-layer');
    const spot = $('tour-spotlight');
    const pop = $('tour-popover');
    const arrow = $('tour-arrow');
    if (!layer || !spot || !pop || !activeTour) return;

    const step = activeTour.steps[activeTour.index];
    if (!step) { finishTour(); return; }

    const total = activeTour.steps.length;
    const isLast = activeTour.index >= total - 1;

    // Text content (supports explicit newlines via \n)
    const msgEl = $('tour-message');
    msgEl.innerHTML = window.LexiConfig.escapeHtml(step.text).replace(/\n/g, '<br>');

    // Progress badge (only shown when multi-step, e.g. 1/3)
    const stepBadge = $('tour-step-badge');
    if (total > 1) {
      stepBadge.textContent = `${activeTour.index + 1} / ${total}`;
      stepBadge.classList.remove('hidden');
    } else {
      stepBadge.classList.add('hidden');
    }

    // Skip button (only shown when multi-step)
    const skipBtn = $('btn-tour-skip');
    skipBtn.classList.toggle('hidden', total <= 1);

    // Next / Done button
    const nextBtn = $('btn-tour-next');
    if (step.buttonText) {
      nextBtn.textContent = step.buttonText;
    } else if (total > 1) {
      nextBtn.textContent = isLast ? `知道了 (${total}/${total})` : `下一步 (${activeTour.index + 1}/${total})`;
    } else {
      nextBtn.textContent = '知道了';
    }

    layer.classList.remove('hidden');

    const rect = resolveRect(step.target);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popWidth = Math.min(300, vw - 28);
    pop.style.width = `${popWidth}px`;

    if (!rect) {
      // Fallback: center popover if target not visible
      spot.style.opacity = '0';
      arrow.classList.add('hidden');
      pop.style.left = `${Math.round((vw - popWidth) / 2)}px`;
      pop.style.top = `${Math.round(vh * 0.42)}px`;
      return;
    }

    // Position spotlight cutout
    spot.style.opacity = '1';
    spot.style.left = `${Math.round(rect.left)}px`;
    spot.style.top = `${Math.round(rect.top)}px`;
    spot.style.width = `${Math.round(rect.width)}px`;
    spot.style.height = `${Math.round(rect.height)}px`;

    // Measure popover height after rendering text
    pop.style.visibility = 'hidden';
    pop.style.left = '0px';
    pop.style.top = '0px';
    const popH = pop.offsetHeight || 110;
    pop.style.visibility = 'visible';

    const targetCenterX = rect.left + rect.width / 2;
    const spaceBelow = vh - rect.bottom;
    const spaceAbove = rect.top;

    let place = step.placement || 'auto';
    if (place === 'auto') {
      place = (spaceBelow >= popH + 22 || spaceBelow >= spaceAbove) ? 'bottom' : 'top';
    } else if (place === 'bottom' && spaceBelow < popH + 18 && spaceAbove > spaceBelow) {
      place = 'top';
    } else if (place === 'top' && spaceAbove < popH + 18 && spaceBelow > spaceAbove) {
      place = 'bottom';
    }

    let popTop = place === 'bottom' ? rect.bottom + 14 : rect.top - popH - 14;
    popTop = Math.max(12, Math.min(vh - popH - 12, popTop));

    let popLeft = targetCenterX - popWidth / 2;
    popLeft = Math.max(14, Math.min(vw - popWidth - 14, popLeft));

    pop.style.left = `${Math.round(popLeft)}px`;
    pop.style.top = `${Math.round(popTop)}px`;

    // Position arrow pointing cleanly to target center
    arrow.classList.remove('hidden', 'arrow-top', 'arrow-bottom');
    arrow.classList.add(place === 'bottom' ? 'arrow-top' : 'arrow-bottom');
    const arrowLeft = Math.max(20, Math.min(popWidth - 24, targetCenterX - popLeft - 6));
    arrow.style.left = `${Math.round(arrowLeft)}px`;
  }

  function finishTour() {
    const finished = activeTour;
    activeTour = null;
    const layer = $('tour-layer');
    if (layer) layer.classList.add('hidden');
    if (finished && typeof finished.onDone === 'function') {
      finished.onDone();
    }
    if (pendingQueue.length > 0) {
      const next = pendingQueue.shift();
      setTimeout(() => start(next.steps, next.onDone), 120);
    }
  }

  function nextStep() {
    if (!activeTour) return;
    if (activeTour.index < activeTour.steps.length - 1) {
      activeTour.index++;
      renderActiveStep();
    } else {
      finishTour();
    }
  }

  function bindEvents() {
    if (resizeBound) return;
    resizeBound = true;

    const nextBtn = $('btn-tour-next');
    const skipBtn = $('btn-tour-skip');
    if (nextBtn) nextBtn.addEventListener('click', (e) => { e.stopPropagation(); nextStep(); });
    if (skipBtn) skipBtn.addEventListener('click', (e) => { e.stopPropagation(); finishTour(); });

    window.addEventListener('resize', () => {
      if (activeTour) renderActiveStep();
    });
  }

  function start(steps, onDone) {
    if (!Array.isArray(steps) || !steps.length) return;
    bindEvents();
    if (activeTour) {
      pendingQueue.push({ steps, onDone });
      return;
    }
    activeTour = { steps, index: 0, onDone };
    // Delay slightly so layout transitions finish before measuring rects
    setTimeout(() => {
      if (activeTour) renderActiveStep();
    }, 80);
  }

  function isActive() {
    return Boolean(activeTour);
  }

  function cancelAll() {
    pendingQueue = [];
    activeTour = null;
    const layer = $('tour-layer');
    if (layer) layer.classList.add('hidden');
  }

  window.LexiTour = {
    start,
    isActive,
    cancelAll
  };
})();

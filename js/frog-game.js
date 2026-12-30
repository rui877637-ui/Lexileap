/* ==========================================================================
   Daily Challenge 4.0: 小蛙跳荷叶
   - 3 attempts per day (no infinite warmup)
   - Fullscreen non-scrollable pond stage with English word in upper-center
   - Authentic Share-to-Continue (1/day): copies GitHub Pages link, shows
     "继续" button -> 3-2-1 countdown -> restores 2 hearts & resumes!
   ========================================================================== */
(function () {
  const TOTAL_STEPS = 15;
  const TIME_PER_WORD_MS = 5000;
  const MAX_HEARTS = 3;
  const REVIVE_HEARTS = 2;

  let poolData = null;
  let rounds = [];
  let currentStep = 0;
  let hearts = MAX_HEARTS;
  let combo = 0;
  let maxCombo = 0;
  let wrongList = [];
  let locked = false;
  let running = false;
  let timerId = null;
  let stepStartTs = 0;
  let currentFrogOffsetX = 0;
  let countdownTimer = null;

  function $(id) { return document.getElementById(id); }

  function setArenaLock(active) {
    document.body.classList.toggle('immersive-mode', active);
    document.body.classList.toggle('pond-playing', active);
  }

  function renderLobby() {
    stopGameTimers();
    clearCountdown();
    running = false;
    setArenaLock(false);

    $('frog-lobby').classList.remove('hidden');
    $('frog-arena').classList.add('hidden');
    $('frog-end-panel').classList.add('hidden');

    const store = window.LexiStore;
    const fc = store.getState().frogChallenge;
    const streak = fc.streak || 0;
    const best = Math.max(streak, fc.bestStreak || 0);
    const remain = store.getFrogRemainingAttempts();

    $('frog-streak-pill').textContent = `小蛙连胜 ${streak} 天`;
    $('frog-attempts-chip').textContent = `今日剩余 ${remain}/3 次`;
    $('frog-lobby-svg').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: fc.lastWonDate === window.LexiConfig.getDateKey(0) ? 'happy' : 'idle',
      accessory: fc.equippedAccessory || 'none'
    });

    poolData = store.buildFrogChallengePool();
    $('frog-source-banner').textContent = `本轮词源：${poolData.summary}`;

    // Updated 5 milestone rewards: 3d小嫩芽 / 7d学士帽 / 14d金丝眼镜 / 21d荷叶伞 / 30d小皇冠
    const track = $('frog-milestone-track');
    track.innerHTML = '';
    window.LexiConfig.MILESTONES.filter(m => m.days > 0).forEach(m => {
      const unlocked = best >= m.days;
      const div = document.createElement('div');
      div.className = `ms-node${unlocked ? ' unlocked' : ''}`;
      div.innerHTML = `
        <div class="ms-icon">${m.emoji}</div>
        <div class="ms-day">${m.days}天</div>
        <div class="ms-reward">${window.LexiConfig.escapeHtml(m.accessoryName)}</div>
      `;
      track.appendChild(div);
    });

    const startBtn = $('btn-start-frog-game');
    if (remain <= 0) {
      startBtn.disabled = true;
      startBtn.textContent = '今日挑战已用完';
    } else {
      startBtn.disabled = false;
      startBtn.textContent = remain === 3 ? '开始今日挑战' : `开始挑战（剩 ${remain} 次）`;
    }
  }

  function buildRounds(words) {
    const all = window.LexiStore.getAllWordsForBook();
    return words.map(wordObj => {
      const correctShort = window.LexiConfig.shortenMeaning(wordObj.cn);
      const distractors = [];
      const usedLabels = new Set([correctShort]);
      let guard = 0;

      while (distractors.length < 3 && guard < 150 && all.length > 4) {
        guard++;
        const cand = all[Math.floor(Math.random() * all.length)];
        if (cand && cand.w !== wordObj.w && cand.cn) {
          const shortCn = window.LexiConfig.shortenMeaning(cand.cn);
          if (!usedLabels.has(shortCn)) {
            usedLabels.add(shortCn);
            distractors.push({ w: cand.w, label: shortCn, correct: false });
          }
        }
      }

      const options = window.LexiConfig.shuffle([
        { w: wordObj.w, label: correctShort, correct: true },
        ...distractors
      ]);
      return { wordObj, options };
    });
  }

  function renderEcologyBonuses() {
    const layer = $('pond-ecology-layer');
    layer.innerHTML = '';
    const fc = window.LexiStore.getState().frogChallenge;
    const best = Math.max(fc.streak || 0, fc.bestStreak || 0);

    if (best >= 14) {
      layer.innerHTML += `
        <span class="eco-lotus" style="top:34%; left:5%;">🪷</span>
        <span class="eco-lotus" style="top:46%; right:5%; animation-delay:1.5s;">🪷</span>
      `;
    }
    if (best >= 21) {
      layer.innerHTML += `
        <span class="eco-firefly" style="top:30%; left:22%;"></span>
        <span class="eco-firefly" style="top:42%; right:20%; animation-delay:1.2s;"></span>
      `;
    }
    if (best >= 30) {
      layer.innerHTML += `<span class="eco-koi" style="top:64%; left:0;">🐟</span>`;
    }
  }

  function startNewChallenge() {
    const store = window.LexiStore;
    if (store.getFrogRemainingAttempts() <= 0) {
      window.LexiApp.toast('今日 3 次挑战机会已用完，明天再来吧！');
      return;
    }

    poolData = store.buildFrogChallengePool();
    if (!poolData.words.length) {
      window.LexiApp.toast('词库尚未加载完成，请稍候');
      return;
    }

    store.consumeFrogAttempt();
    rounds = buildRounds(poolData.words.slice(0, TOTAL_STEPS));
    currentStep = 0;
    hearts = MAX_HEARTS;
    combo = 0;
    maxCombo = 0;
    wrongList = [];
    locked = false;
    running = true;
    currentFrogOffsetX = 0;

    setArenaLock(true);
    $('frog-lobby').classList.add('hidden');
    $('frog-end-panel').classList.add('hidden');
    $('pond-countdown-overlay').classList.add('hidden');
    $('frog-arena').classList.remove('hidden');

    renderEcologyBonuses();
    updateHeartsUI();
    setFrogSprite('idle', 0);
    renderStep();
    window.LexiApp.refreshHome();
  }

  function setFrogSprite(mood, offsetX = currentFrogOffsetX) {
    const acc = window.LexiStore.getState().frogChallenge.equippedAccessory || 'none';
    const sprite = $('pond-frog-sprite');
    const basePad = document.querySelector('.pond-frog-base-pad');
    sprite.innerHTML = window.LexiFrog.renderFrogSVG({ mood, accessory: acc });
    sprite.style.transform = `translateX(${offsetX}px)`;
    if (basePad) basePad.style.transform = `translateX(${offsetX}px)`;
  }

  function updateHeartsUI() {
    const nodes = $('pond-hearts').querySelectorAll('.heart');
    nodes.forEach((n, i) => {
      n.classList.toggle('alive', i < hearts);
      n.classList.toggle('lost', i >= hearts);
    });
  }

  function renderStep() {
    if (!running) return;
    if (currentStep >= rounds.length) { finishChallenge(true); return; }

    locked = false;
    const round = rounds[currentStep];
    $('pond-step-text').textContent = `${currentStep + 1} / ${rounds.length}`;

    const comboEl = $('pond-combo');
    if (combo >= 2) {
      comboEl.classList.remove('hidden');
      comboEl.textContent = `×${combo}`;
    } else {
      comboEl.classList.add('hidden');
    }

    $('pond-word-text').textContent = round.wordObj.w;
    $('pond-word-pos').textContent = round.wordObj.pos ? `${round.wordObj.pos}.` : '';
    $('pond-word-ph').textContent = round.wordObj.ph || '';

    const track = $('pond-rows-track');
    track.classList.remove('advancing');
    track.innerHTML = '';

    const rowSpecs = [
      { idx: currentStep + 2, cls: 'row-far', showText: false },
      { idx: currentStep + 1, cls: 'row-mid', showText: false },
      { idx: currentStep, cls: 'row-active', showText: true }
    ];

    rowSpecs.forEach(spec => {
      const rowDiv = document.createElement('div');
      rowDiv.className = `pad-row ${spec.cls}`;
      const rowData = rounds[spec.idx];

      if (!rowData) {
        rowDiv.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:rgba(255,255,255,0.9);font-size:13px;font-weight:700;">🌿 彼岸荷塘终点 🌿</div>`;
      } else {
        rowData.options.forEach((opt, colIdx) => {
          const padBtn = document.createElement('button');
          padBtn.type = 'button';
          padBtn.className = 'lily-pad';
          padBtn.dataset.col = String(colIdx);
          padBtn.dataset.correct = opt.correct ? '1' : '0';

          if (spec.showText) {
            padBtn.innerHTML = `<span class="pad-key-hint">${colIdx + 1}</span><span>${window.LexiConfig.escapeHtml(opt.label)}</span>`;
            padBtn.onclick = () => handlePadSelect(colIdx, padBtn, opt.correct);
          } else {
            padBtn.innerHTML = `<span style="opacity:0.32;">✦</span>`;
            padBtn.disabled = true;
          }
          rowDiv.appendChild(padBtn);
        });
      }
      track.appendChild(rowDiv);
    });

    const s = window.LexiStore.getState().settings;
    if (s.autoSpeak) window.LexiSpeech.speak(round.wordObj.w, { accent: s.accent, rate: s.speed });
    startStepTimer();
  }

  function startStepTimer() {
    stopGameTimers();
    stepStartTs = performance.now();
    const fill = $('pond-timer-fill');
    const secEl = $('pond-timer-sec');

    const tick = () => {
      if (!running || locked) return;
      const elapsed = performance.now() - stepStartTs;
      const remain = Math.max(0, TIME_PER_WORD_MS - elapsed);
      fill.style.width = `${(remain / TIME_PER_WORD_MS) * 100}%`;
      fill.classList.toggle('urgent', remain <= 1800);
      secEl.textContent = `${(remain / 1000).toFixed(1)}s`;

      if (remain <= 0) handleTimeout();
      else timerId = requestAnimationFrame(tick);
    };
    timerId = requestAnimationFrame(tick);
  }

  function stopGameTimers() {
    if (timerId) { cancelAnimationFrame(timerId); timerId = null; }
  }

  function clearCountdown() {
    if (countdownTimer) { clearTimeout(countdownTimer); countdownTimer = null; }
    $('pond-countdown-overlay').classList.add('hidden');
  }

  function computeColOffsetX(colIdx) {
    const viewport = $('pond-pads-viewport');
    const width = viewport ? viewport.clientWidth : 340;
    const unit = Math.min(width / 4.2, 115);
    return Math.round((colIdx - 1.5) * unit);
  }

  function handlePadSelect(colIdx, padBtn, isCorrect) {
    if (locked || !running) return;
    locked = true;
    stopGameTimers();

    const round = rounds[currentStep];
    const activeRow = $('pond-rows-track').querySelector('.row-active');

    if (isCorrect) {
      combo++;
      if (combo > maxCombo) maxCombo = combo;
      padBtn.classList.add('pad-correct');
      window.LexiStore.recordQuizOutcome(round.wordObj.w, true);

      const targetX = computeColOffsetX(colIdx);
      const midX = Math.round((currentFrogOffsetX + targetX) / 2);
      const sprite = $('pond-frog-sprite');
      const basePad = document.querySelector('.pond-frog-base-pad');
      const acc = window.LexiStore.getState().frogChallenge.equippedAccessory || 'none';

      sprite.innerHTML = window.LexiFrog.renderFrogSVG({ mood: 'jump', accessory: acc });
      sprite.style.setProperty('--leap-from-x', `${currentFrogOffsetX}px`);
      sprite.style.setProperty('--leap-mid-x', `${midX}px`);
      sprite.style.setProperty('--leap-to-x', `${targetX}px`);
      sprite.classList.remove('leaping');
      void sprite.offsetWidth;
      sprite.classList.add('leaping');
      if (basePad) basePad.style.transform = `translateX(${targetX}px)`;

      $('pond-rows-track').classList.add('advancing');
      currentFrogOffsetX = targetX;

      setTimeout(() => {
        sprite.classList.remove('leaping');
        setFrogSprite('idle', currentFrogOffsetX);
        currentStep++;
        renderStep();
      }, 420);
    } else {
      padBtn.classList.add('pad-wrong');
      if (activeRow) {
        const rightPad = activeRow.querySelector('[data-correct="1"]');
        if (rightPad) rightPad.classList.add('pad-correct');
      }
      applyMistakePenalty(round.wordObj);
    }
  }

  function handleTimeout() {
    if (locked || !running) return;
    locked = true;
    stopGameTimers();

    const round = rounds[currentStep];
    const activeRow = $('pond-rows-track').querySelector('.row-active');
    if (activeRow) {
      const rightPad = activeRow.querySelector('[data-correct="1"]');
      if (rightPad) rightPad.classList.add('pad-correct');
    }
    window.LexiApp.toast(`超时 · 答案：${window.LexiConfig.shortenMeaning(round.wordObj.cn)}`);
    applyMistakePenalty(round.wordObj);
  }

  function applyMistakePenalty(wordObj) {
    combo = 0;
    hearts = Math.max(0, hearts - 1);
    updateHeartsUI();
    wrongList.push(wordObj);
    window.LexiStore.recordQuizOutcome(wordObj.w, false);

    setFrogSprite('sad', currentFrogOffsetX);
    const splash = $('pond-splash');
    splash.classList.remove('hidden');
    setTimeout(() => splash.classList.add('hidden'), 460);

    if (hearts <= 0) {
      setTimeout(() => finishChallenge(false), 820);
    } else {
      setTimeout(() => {
        $('pond-rows-track').classList.add('advancing');
        setTimeout(() => {
          setFrogSprite('idle', currentFrogOffsetX);
          currentStep++;
          renderStep();
        }, 350);
      }, 760);
    }
  }

  function finishChallenge(won) {
    running = false;
    stopGameTimers();
    setArenaLock(false);

    $('frog-arena').classList.add('hidden');
    $('frog-end-panel').classList.remove('hidden');

    const store = window.LexiStore;
    const fc = store.getState().frogChallenge;

    let streakDisplay = fc.streak || 0;
    let newlyUnlocked = null;

    if (won) {
      const res = store.recordFrogChallengeWin(currentStep, maxCombo);
      streakDisplay = res.streak;
      newlyUnlocked = res.newlyUnlocked;
    }

    const updatedAcc = store.getState().frogChallenge.equippedAccessory || 'none';
    $('frog-end-mascot').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: won ? 'happy' : 'sad',
      accessory: updatedAcc
    });

    const remainAttempts = store.getFrogRemainingAttempts();
    $('frog-end-title').textContent = won ? '🎉 恭喜通关！' : '💦 生命点已耗尽';
    $('frog-end-desc').textContent = won
      ? (remainAttempts > 0 ? `今日小蛙连胜已点亮，还剩 ${remainAttempts} 次挑战机会` : '今日小蛙连胜已点亮，明天再来继续保持！')
      : '答错单词已收入错题本，明日优先复习';

    $('frog-stat-cleared').textContent = `${currentStep}/${rounds.length}`;
    $('frog-stat-combo').textContent = String(maxCombo);
    $('frog-stat-streak').textContent = `${streakDisplay} 天`;

    const unlockBox = $('unlock-celebration');
    if (won && newlyUnlocked) {
      unlockBox.classList.remove('hidden');
      $('unlock-title').textContent = `${newlyUnlocked.emoji} 解锁「${newlyUnlocked.accessoryName}」`;
      $('unlock-desc').textContent = newlyUnlocked.desc;
    } else {
      unlockBox.classList.add('hidden');
    }

    // Revive button (only on failure when daily 1-time share revive unused)
    const reviveBox = $('revive-box');
    reviveBox.classList.toggle('hidden', !(!won && store.canReviveFrogToday()));

    // Play again button (only if remaining daily attempts > 0)
    const againBtn = $('btn-frog-again');
    if (remainAttempts > 0) {
      againBtn.classList.remove('hidden');
      againBtn.textContent = `再挑战一局（剩 ${remainAttempts} 次）`;
    } else {
      againBtn.classList.add('hidden');
    }

    const wrongBox = $('frog-wrong-list');
    if (wrongList.length > 0) {
      wrongBox.classList.remove('hidden');
      wrongBox.innerHTML = `<strong>本轮错题（已收录错题本）：</strong><br>` +
        wrongList.map(w => `• <strong>${window.LexiConfig.escapeHtml(w.w)}</strong>：${window.LexiConfig.escapeHtml(window.LexiConfig.shortenMeaning(w.cn))}`).join('<br>');
    } else {
      wrongBox.classList.add('hidden');
    }

    window.LexiApp.refreshHome();
  }

  /* ========================================================================
     AUTHENTIC SHARE-TO-CONTINUE FLOW (Copy Link -> "继续" -> 3-2-1 -> +2 Hearts)
     ======================================================================== */
  function openShareReviveModal() {
    if (!window.LexiStore.canReviveFrogToday()) {
      window.LexiApp.toast('今日复活机会已用完');
      return;
    }
    const acc = window.LexiStore.getState().frogChallenge.equippedAccessory || 'none';
    $('share-revive-frog').innerHTML = window.LexiFrog.renderFrogSVG({ mood: 'wink', accessory: acc });
    $('share-step-copy').classList.remove('hidden');
    $('share-step-continue').classList.add('hidden');
    $('modal-share-revive').classList.remove('hidden');
  }

  async function copyShareTextAndUnlockContinue() {
    const text = window.LexiConfig.SHARE_COPY_TEXT;
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (err) {}
      document.body.removeChild(ta);
    }

    window.LexiApp.toast('分享文案已复制，快发给好友吧！');
    $('share-step-copy').classList.add('hidden');
    $('share-step-continue').classList.remove('hidden');
  }

  function resumeChallengeWithCountdown() {
    window.LexiStore.consumeFrogReviveToday();
    $('modal-share-revive').classList.add('hidden');
    $('frog-end-panel').classList.add('hidden');
    $('frog-arena').classList.remove('hidden');
    setArenaLock(true);

    // Restore 2 hearts as confirmed, advance past failed step (or keep last step if at final)
    hearts = REVIVE_HEARTS;
    if (currentStep < rounds.length - 1) {
      currentStep++;
    }
    updateHeartsUI();
    setFrogSprite('idle', currentFrogOffsetX);

    // Run 3 -> 2 -> 1 countdown before unlocking & starting timer
    const overlay = $('pond-countdown-overlay');
    const numEl = $('pond-countdown-num');
    overlay.classList.remove('hidden');
    locked = true;
    running = true;

    const steps = [3, 2, 1];
    let idx = 0;

    const showNextTick = () => {
      if (!running) { clearCountdown(); return; }
      if (idx >= steps.length) {
        overlay.classList.add('hidden');
        renderStep();
        return;
      }
      numEl.textContent = String(steps[idx]);
      numEl.style.animation = 'none';
      void numEl.offsetWidth;
      numEl.style.animation = 'countPop 0.7s ease';
      idx++;
      countdownTimer = setTimeout(showNextTick, 780);
    };

    showNextTick();
  }

  function bindFrogGameEvents() {
    $('btn-start-frog-game').addEventListener('click', startNewChallenge);
    $('btn-frog-again').addEventListener('click', startNewChallenge);
    $('btn-share-revive').addEventListener('click', openShareReviveModal);
    $('btn-copy-share-link').addEventListener('click', copyShareTextAndUnlockContinue);
    $('btn-resume-after-share').addEventListener('click', resumeChallengeWithCountdown);

    $('btn-quit-frog').addEventListener('click', () => {
      stopGameTimers();
      clearCountdown();
      running = false;
      setArenaLock(false);
      renderLobby();
    });

    $('btn-pond-speak').addEventListener('click', () => {
      const round = rounds[currentStep];
      if (!round) return;
      const s = window.LexiStore.getState().settings;
      window.LexiSpeech.speak(round.wordObj.w, { accent: s.accent, rate: s.speed });
    });

    document.addEventListener('keydown', (e) => {
      if (!running || locked) return;
      if (e.key >= '1' && e.key <= '4') {
        const colIdx = Number(e.key) - 1;
        const activeRow = $('pond-rows-track').querySelector('.row-active');
        if (!activeRow) return;
        const btn = activeRow.querySelectorAll('.lily-pad')[colIdx];
        if (btn) btn.click();
      }
    });
  }

  window.LexiFrogGame = {
    bindFrogGameEvents,
    renderLobby,
    stopGame: () => {
      stopGameTimers();
      clearCountdown();
      running = false;
      setArenaLock(false);
    }
  };
})();

/* ==========================================================================
   Daily Challenge 2.0: 小蛙跳荷叶 (Official 1/day + Unlimited Warmup + Mock Share Revive)
   ========================================================================== */
(function () {
  const TOTAL_STEPS = 15;
  const TIME_PER_WORD_MS = 5000;
  const MAX_HEARTS = 3;

  let currentMode = 'official'; // 'official' | 'warmup_random' | 'warmup_mistake'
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

  function $(id) { return document.getElementById(id); }

  function renderLobby() {
    stopGameTimers();
    running = false;
    $('frog-lobby').classList.remove('hidden');
    $('frog-arena').classList.add('hidden');
    $('frog-end-panel').classList.add('hidden');

    const store = window.LexiStore;
    const fc = store.getState().frogChallenge;
    const streak = fc.streak || 0;
    const best = Math.max(streak, fc.bestStreak || 0);
    const todayKey = window.LexiConfig.getDateKey(0);
    const wonToday = fc.lastWonDate === todayKey;
    const playedOfficialToday = store.hasUsedOfficialChallengeToday();
    const canRevive = store.canReviveFrogToday();

    $('frog-streak-pill').textContent = `小蛙连胜 ${streak} 天`;
    $('frog-lobby-svg').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: wonToday ? 'happy' : 'idle',
      accessory: fc.equippedAccessory || 'none'
    });

    poolData = store.buildFrogChallengePool(undefined, 'official');
    $('frog-source-banner').textContent = `正式挑战词源预览（${poolData.words.length} 词）：${poolData.summary}`;

    // Milestone track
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

    // Configure official challenge button state (Strict 1 official challenge per day + 1 mock revive)
    const officialBtn = $('btn-start-frog-official');
    officialBtn.disabled = false;
    if (wonToday) {
      officialBtn.disabled = true;
      officialBtn.textContent = '✅ 今日正式挑战已通关（可在下方无限热身）';
    } else if (playedOfficialToday && canRevive) {
      officialBtn.textContent = '🔗 模拟分享给好友，复活重战今日正式挑战（1/1）';
    } else if (playedOfficialToday && !canRevive) {
      officialBtn.disabled = true;
      officialBtn.textContent = '今日正式挑战机会已用完（可在下方无限热身）';
    } else {
      officialBtn.textContent = '🐸 开始今日正式挑战（每日 1 次）';
    }

    // Update mistake warmup button count
    const mistakeCount = store.getMistakeWords().length;
    $('btn-warmup-mistake').textContent = `📌 专攻错题热身（${mistakeCount} 词）`;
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
        <span class="eco-lotus" style="top:18%; left:6%;">🪷</span>
        <span class="eco-lotus" style="top:42%; right:5%; animation-delay:1.5s;">🪷</span>
      `;
    }
    if (best >= 21) {
      layer.innerHTML += `
        <span class="eco-firefly" style="top:22%; left:24%;"></span>
        <span class="eco-firefly" style="top:34%; right:22%; animation-delay:1.2s;"></span>
        <span class="eco-firefly" style="top:54%; left:14%; animation-delay:2.6s;"></span>
      `;
    }
    if (best >= 30) {
      layer.innerHTML += `<span class="eco-koi" style="top:64%; left:0;">🐟</span>`;
    }
  }

  function startChallenge(mode = 'official', isRevive = false) {
    const store = window.LexiStore;
    currentMode = mode;

    if (mode === 'official' && !isRevive) {
      store.markOfficialChallengeStarted();
    }

    poolData = store.buildFrogChallengePool(undefined, mode);
    if (!poolData.words.length) {
      window.LexiApp.toast('词库尚未加载完成，请稍候');
      return;
    }

    rounds = buildRounds(poolData.words.slice(0, TOTAL_STEPS));
    currentStep = 0;
    hearts = MAX_HEARTS;
    combo = 0;
    maxCombo = 0;
    wrongList = [];
    locked = false;
    running = true;
    currentFrogOffsetX = 0;

    $('frog-lobby').classList.add('hidden');
    $('frog-end-panel').classList.add('hidden');
    $('frog-arena').classList.remove('hidden');
    $('pond-mode-tag').textContent = mode === 'official' ? '正式' : '热身';
    $('pond-source-pill').textContent = mode === 'official'
      ? poolData.summary
      : (mode === 'warmup_mistake' ? `热身模式 · ${poolData.summary}` : '热身模式 · 随机词库 15 词');

    renderEcologyBonuses();
    updateHeartsUI();
    setFrogSprite('idle', 0);
    renderStep();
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
      comboEl.textContent = `Combo ×${combo}`;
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
        rowDiv.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:rgba(255,255,255,0.88);font-size:13px;font-weight:700;">🌿 彼岸荷塘终点 🌿</div>`;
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
      }, 430);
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
    window.LexiApp.toast(`超时啦！正确答案：${window.LexiConfig.shortenMeaning(round.wordObj.cn)}`);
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
    setTimeout(() => splash.classList.add('hidden'), 480);

    if (hearts <= 0) {
      setTimeout(() => finishChallenge(false), 850);
    } else {
      setTimeout(() => {
        $('pond-rows-track').classList.add('advancing');
        setTimeout(() => {
          setFrogSprite('idle', currentFrogOffsetX);
          currentStep++;
          renderStep();
        }, 360);
      }, 780);
    }
  }

  function finishChallenge(won) {
    running = false;
    stopGameTimers();
    $('frog-arena').classList.add('hidden');
    $('frog-end-panel').classList.remove('hidden');

    const store = window.LexiStore;
    const fc = store.getState().frogChallenge;
    const isOfficial = currentMode === 'official';

    let streakDisplay = fc.streak || 0;
    let newlyUnlocked = null;

    if (won && isOfficial) {
      const res = store.recordFrogChallengeWin(currentStep, maxCombo);
      streakDisplay = res.streak;
      newlyUnlocked = res.newlyUnlocked;
    }

    const updatedAcc = store.getState().frogChallenge.equippedAccessory || 'none';
    $('frog-end-mascot').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: won ? 'happy' : 'sad',
      accessory: updatedAcc
    });

    if (isOfficial) {
      $('frog-end-title').textContent = won ? '🎉 今日正式挑战通关！' : '💦 生命点已耗尽，今日挑战失败';
      $('frog-end-desc').textContent = won
        ? '隔夜记忆留存超稳！今日小蛙连胜已记录，之后可随时进入热身模式继续练手。'
        : '答错的单词已收入错题本（明日优先复习）。';
    } else {
      $('frog-end-title').textContent = won ? '🔥 荷塘热身圆满通关！' : '🔥 本轮热身结束！';
      $('frog-end-desc').textContent = '热身模式不限次数且不消耗正式机会，答错的词已帮你收录到错题本。';
    }

    $('frog-stat-cleared').textContent = `${currentStep}/${rounds.length}`;
    $('frog-stat-combo').textContent = String(maxCombo);
    $('frog-stat-streak').textContent = `${streakDisplay} 天`;

    const unlockBox = $('unlock-celebration');
    if (won && isOfficial && newlyUnlocked) {
      unlockBox.classList.remove('hidden');
      $('unlock-title').textContent = `${newlyUnlocked.emoji} 解锁「${newlyUnlocked.badge}」`;
      $('unlock-desc').textContent = `已为小跃穿戴「${newlyUnlocked.accessoryName}」· ${newlyUnlocked.desc}`;
    } else {
      unlockBox.classList.add('hidden');
    }

    // Revive only on Official fail when daily revive unused (uses safe Mock Share Modal!)
    const reviveBox = $('revive-box');
    if (!won && isOfficial && store.canReviveFrogToday()) {
      reviveBox.classList.remove('hidden');
    } else {
      reviveBox.classList.add('hidden');
      if (!won && isOfficial && !store.canReviveFrogToday()) {
        $('frog-end-desc').textContent += ' 今日分享复活机会已用完，可以先热身练手，明天再来正式挑战！';
      }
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

  function openMockShareModal() {
    if (!window.LexiStore.canReviveFrogToday()) {
      window.LexiApp.toast('今日复活机会已用完，明天再来正式挑战吧！');
      return;
    }
    const acc = window.LexiStore.getState().frogChallenge.equippedAccessory || 'none';
    $('share-mock-frog').innerHTML = window.LexiFrog.renderFrogSVG({ mood: 'wink', accessory: acc });
    $('modal-share-mock').classList.remove('hidden');
  }

  function confirmMockShareRevive() {
    window.LexiStore.consumeFrogReviveToday();
    $('modal-share-mock').classList.add('hidden');
    window.LexiApp.toast('模拟分享成功！小跃满血复活，立即开启重战 🐸');
    setTimeout(() => startChallenge('official', true), 280);
  }

  function bindFrogGameEvents() {
    $('btn-start-frog-official').addEventListener('click', () => {
      const store = window.LexiStore;
      const todayKey = window.LexiConfig.getDateKey(0);
      if (store.getState().frogChallenge.lastWonDate === todayKey) return;
      if (store.hasUsedOfficialChallengeToday()) {
        if (store.canReviveFrogToday()) openMockShareModal();
        return;
      }
      startChallenge('official', false);
    });

    $('btn-warmup-random').addEventListener('click', () => startChallenge('warmup_random', false));
    $('btn-warmup-mistake').addEventListener('click', () => {
      if (window.LexiStore.getMistakeWords().length === 0) {
        window.LexiApp.toast('错题本目前为空，已为你切换为随机词库热身！');
        startChallenge('warmup_random', false);
      } else {
        startChallenge('warmup_mistake', false);
      }
    });

    $('btn-frog-warmup-again').addEventListener('click', () => startChallenge('warmup_random', false));
    $('btn-share-revive').addEventListener('click', openMockShareModal);
    $('btn-confirm-mock-share').addEventListener('click', confirmMockShareRevive);

    $('btn-quit-frog').addEventListener('click', () => {
      stopGameTimers();
      running = false;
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
    stopGame: () => { stopGameTimers(); running = false; }
  };
})();

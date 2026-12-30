/* ==========================================================================
   LexiLeap 2.0 Learn (In-Group Repetition + Trash + Undo) & Mixed Quiz
   ========================================================================== */
(function () {
  // ---- LEARN GROUP SESSION STATE ----
  let activeGroupIdx = 0;
  let groupTotalWords = 0;
  let groupBasePassed = 0;
  let groupOriginalWords = []; // Word strings in this group (excluding trashed for quiz)
  let sessionQueue = [];       // [{ wordObj, firstChoice, targetRepeats, remainingPasses }]
  let undoStack = [];          // [{ item, wasCompleted, wasTrashed, prevRecSnapshot }]
  let cardFlipped = false;

  // ---- QUIZ SESSION STATE ----
  let quizItems = [];
  let quizIndex = 0;
  let quizCorrectCount = 0;
  let quizWrongWords = [];
  let quizLocked = false;
  let quizMode = 'daily'; // 'daily' | 'group' | 'mistake'
  let quizGroupIdx = null;

  function $(id) { return document.getElementById(id); }

  function maskWordInSentence(sentence, word) {
    if (!sentence || !word) return sentence || '';
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}[a-z]*\\b`, 'ig');
    return regex.test(sentence)
      ? sentence.replace(regex, '<span class="cloze-blank">______</span>')
      : sentence;
  }

  function setCompanionFrog(targetId, mood = 'idle') {
    const el = $(targetId);
    if (!el) return;
    const acc = window.LexiStore.getState().frogChallenge.equippedAccessory || 'none';
    el.innerHTML = window.LexiFrog.renderFrogSVG({ mood, accessory: acc, mini: true });
    if (mood !== 'idle') {
      el.style.transform = 'scale(1.16)';
      setTimeout(() => {
        el.style.transform = 'scale(1)';
        el.innerHTML = window.LexiFrog.renderFrogSVG({ mood: 'idle', accessory: acc, mini: true });
      }, 650);
    }
  }

  /* ========================================================================
     1. IN-GROUP REPETITIVE FLASHCARD LEARNING
     Rules:
     - "不认识": re-appear 2 more times (need 2x "认识" to clear)
     - "有印象": re-appear 1 more time (need 1x "认识" to clear)
     - "认识": decrease remaining passes by 1 (if first sight, clear immediately)
     - Trash icon 🗑️: permanently mastered, skip forever (with 3.5s Undo toast)
     ======================================================================== */
  function startLearnGroup(groupIdx = null) {
    const store = window.LexiStore;
    const groups = store.getTodayGroups();
    if (!groups.length) {
      window.LexiApp.toast('当前词库已无可学词条');
      window.LexiApp.navigate('home');
      return;
    }

    const plan = store.getTodayPlan();
    const targetIdx = typeof groupIdx === 'number'
      ? Math.max(0, Math.min(groupIdx, groups.length - 1))
      : store.getNextUnfinishedGroupIndex();

    const group = groups[targetIdx];
    activeGroupIdx = targetIdx;
    groupTotalWords = group.words.length;
    groupOriginalWords = group.words.slice();

    const unlearnedInGroup = group.words.filter(w => !plan.learned.includes(w));
    const listToStudy = unlearnedInGroup.length > 0 ? unlearnedInGroup : group.words;
    groupBasePassed = unlearnedInGroup.length > 0 ? (groupTotalWords - unlearnedInGroup.length) : 0;

    sessionQueue = listToStudy
      .map(w => store.findWordObj(w))
      .filter(Boolean)
      .map(wordObj => ({
        wordObj,
        firstChoice: null,
        targetRepeats: 0,
        remainingPasses: 1
      }));

    undoStack = [];
    cardFlipped = false;

    syncLearnToolbar();
    syncMicWidgetUI();
    setCompanionFrog('learn-companion-frog', 'idle');

    if (!sessionQueue.length) {
      openGroupDoneModal();
      return;
    }
    renderCurrentCard();
  }

  function syncLearnToolbar() {
    const s = window.LexiStore.getState().settings;
    $('btn-accent-toggle').textContent = s.accent === 'en-GB' ? '英音' : '美音';
    $('btn-speed-toggle').textContent = `${s.speed}x`;
    $('btn-cloze-toggle').classList.toggle('active', Boolean(s.clozeMode));
  }

  function syncMicWidgetUI() {
    const s = window.LexiStore.getState().settings;
    const toggle = $('toggle-mic-scoring');
    const controls = $('speech-controls');
    const hint = $('speech-support-hint');
    toggle.checked = Boolean(s.micScoring);

    hint.textContent = !window.LexiSpeech.isRecognitionSupported()
      ? '当前浏览器不支持语音识别'
      : (s.micScoring ? '已开启' : '默认关闭，按需开启');

    controls.classList.toggle('hidden', !s.micScoring);
    $('speech-result').classList.add('hidden');
  }

  function renderRepeatDots(item) {
    const els = [$('card-repeat-dots'), $('card-repeat-dots-back')];
    if (item.targetRepeats <= 0) {
      els.forEach(el => el.classList.add('hidden'));
      return;
    }
    const doneCount = Math.max(0, item.targetRepeats - item.remainingPasses);
    const dots = '●'.repeat(doneCount) + '○'.repeat(Math.max(1, item.remainingPasses));
    els.forEach(el => {
      el.classList.remove('hidden');
      el.textContent = `组内巩固 ${dots}`;
    });
  }

  function renderCurrentCard() {
    window.LexiSpeech.stopRecognition();
    const item = sessionQueue[0];
    if (!item) {
      openGroupDoneModal();
      return;
    }

    const { wordObj } = item;
    const store = window.LexiStore;
    const state = store.getState();
    const bState = store.getBookState();
    const rec = bState.words[wordObj.w] || {};
    const isReview = Boolean(rec.learnedDate && rec.learnedDate !== window.LexiConfig.getDateKey(0));

    cardFlipped = false;
    $('flashcard').classList.remove('flipped');
    $('btn-undo-prev').classList.toggle('hidden', undoStack.length === 0);

    // Group real cleared progress
    const clearedCount = Math.max(0, groupTotalWords - sessionQueue.length);
    $('learn-progress-pill').textContent = `第 ${activeGroupIdx + 1} 组 · ${clearedCount} / ${groupTotalWords}`;
    $('learn-bar-fill').style.width = `${Math.round((clearedCount / Math.max(groupTotalWords, 1)) * 100)}%`;

    // Type badge
    const typeLabel = rec.inMistake ? '错题优先复习' : (isReview ? '记忆曲线复习' : '今日新词');
    [$('card-type-badge'), $('card-type-badge-back')].forEach(el => {
      el.textContent = typeLabel;
      el.classList.toggle('is-review', isReview || Boolean(rec.inMistake));
    });

    renderRepeatDots(item);

    // Star button
    const starred = Boolean(rec.starred);
    [$('btn-star-word'), $('btn-star-word-back')].forEach(btn => {
      btn.textContent = starred ? '★' : '☆';
      btn.classList.toggle('starred', starred);
    });

    // Front & back content
    $('card-word').textContent = wordObj.w;
    $('card-pos').textContent = wordObj.pos ? `${wordObj.pos}.` : '';
    $('card-phonetic').textContent = wordObj.ph || '';

    const cloze = state.settings.clozeMode;
    $('card-en-front').innerHTML = cloze
      ? maskWordInSentence(window.LexiConfig.escapeHtml(wordObj.en || ''), wordObj.w)
      : window.LexiConfig.escapeHtml(wordObj.en || '暂无例句');

    $('card-word-back').textContent = wordObj.w;
    $('card-phonetic-back').textContent = wordObj.ph || '';
    $('card-pos-back').textContent = wordObj.pos ? `${wordObj.pos}.` : '释义';
    $('card-cn').textContent = wordObj.cn || '';
    $('card-en-back').textContent = wordObj.en || '';
    $('card-zh-back').textContent = wordObj.zh || '';

    $('speech-result').classList.add('hidden');
    $('btn-mic-record').classList.remove('recording');
    $('mic-btn-text').textContent = '点击跟读当前单词';

    if (state.settings.autoSpeak) {
      setTimeout(() => speakCurrentWord(), 160);
    }
  }

  function speakCurrentWord() {
    const item = sessionQueue[0];
    if (!item) return;
    const s = window.LexiStore.getState().settings;
    window.LexiSpeech.speak(item.wordObj.w, { accent: s.accent, rate: s.speed });
  }

  function speakCurrentSentence() {
    const item = sessionQueue[0];
    if (!item || !item.wordObj.en) return;
    const s = window.LexiStore.getState().settings;
    window.LexiSpeech.speak(item.wordObj.en, { accent: s.accent, rate: s.speed });
  }

  function toggleCardFlip() {
    cardFlipped = !cardFlipped;
    $('flashcard').classList.toggle('flipped', cardFlipped);
  }

  /**
   * Spaced re-insertion inside the active group queue (never immediately next when >=2 words remain)
   */
  function reinsertInQueue(item) {
    if (sessionQueue.length <= 1) {
      sessionQueue.push(item);
      return;
    }
    const gap = Math.min(sessionQueue.length, 3);
    sessionQueue.splice(gap, 0, item);
  }

  function handleGrade(grade) {
    const current = sessionQueue.shift();
    if (!current) return;

    const snapshotItem = { ...current };
    const prevRec = window.LexiStore.getBookState().words[current.wordObj.w]
      ? { ...window.LexiStore.getBookState().words[current.wordObj.w] }
      : null;

    if (!current.firstChoice) {
      current.firstChoice = grade;
    }

    let clearedNow = false;
    if (grade === 'forgot') {
      current.targetRepeats = 2;
      current.remainingPasses = 2;
      reinsertInQueue(current);
      setCompanionFrog('learn-companion-frog', 'sad');
      window.LexiApp.toast(`「${current.wordObj.w}」稍后会再出现 2 次帮你加深印象`);
    } else if (grade === 'vague') {
      current.targetRepeats = Math.max(current.targetRepeats, 1);
      current.remainingPasses = 1;
      reinsertInQueue(current);
      setCompanionFrog('learn-companion-frog', 'wink');
      window.LexiApp.toast(`「${current.wordObj.w}」稍后会再出现 1 次巩固`);
    } else {
      // 'known' ("认识")
      current.remainingPasses = Math.max(0, current.remainingPasses - 1);
      setCompanionFrog('learn-companion-frog', 'happy');
      if (current.remainingPasses === 0) {
        clearedNow = true;
        window.LexiStore.completeWordStudy(current.wordObj.w, current.firstChoice);
      } else {
        reinsertInQueue(current);
      }
    }

    undoStack.push({
      item: snapshotItem,
      wasCompleted: clearedNow,
      wasTrashed: false,
      prevRecSnapshot: prevRec
    });
    if (undoStack.length > 20) undoStack.shift();

    if (sessionQueue.length === 0) {
      $('learn-bar-fill').style.width = '100%';
      openGroupDoneModal();
    } else {
      renderCurrentCard();
    }
  }

  function handleTrashCurrentWord() {
    const current = sessionQueue.shift();
    if (!current) return;

    const prevRec = window.LexiStore.trashWord(current.wordObj.w);
    const snapshotItem = { ...current };

    undoStack.push({
      item: snapshotItem,
      wasCompleted: true,
      wasTrashed: true,
      prevRecSnapshot: prevRec
    });

    setCompanionFrog('learn-companion-frog', 'happy');
    window.LexiApp.toast(`已斩词「${current.wordObj.w}」，不再重复出现`, {
      actionText: '撤销',
      onAction: () => {
        window.LexiStore.restoreTrashedWord(snapshotItem.wordObj.w, prevRec);
        // Remove from undoStack if top matches
        if (undoStack.length && undoStack[undoStack.length - 1].item.wordObj.w === snapshotItem.wordObj.w) {
          undoStack.pop();
        }
        $('modal-group-done').classList.add('hidden');
        sessionQueue.unshift(snapshotItem);
        renderCurrentCard();
        window.LexiApp.refreshHome();
      }
    });

    if (sessionQueue.length === 0) {
      $('learn-bar-fill').style.width = '100%';
      openGroupDoneModal();
    } else {
      renderCurrentCard();
    }
  }

  function handleUndoPrevWord() {
    if (!undoStack.length) return;
    const last = undoStack.pop();
    const w = last.item.wordObj.w;

    // Remove any re-inserted duplicate of this word from sessionQueue
    sessionQueue = sessionQueue.filter(x => x.wordObj.w !== w);

    if (last.wasTrashed) {
      window.LexiStore.restoreTrashedWord(w, last.prevRecSnapshot);
    } else if (last.wasCompleted) {
      const bState = window.LexiStore.getBookState();
      if (last.prevRecSnapshot) bState.words[w] = last.prevRecSnapshot;
      else delete bState.words[w];
      const plan = window.LexiStore.getTodayPlan();
      plan.learned = plan.learned.filter(item => item !== w);
      window.LexiStore.saveState();
    }

    sessionQueue.unshift(last.item);
    renderCurrentCard();
    window.LexiApp.toast(`已回到上一个单词「${w}」`);
  }

  /* ========================================================================
     2. GROUP COMPLETION CHECKPOINT MODAL (Optimized Copy & Free Quiz Choice)
     ======================================================================== */
  function openGroupDoneModal() {
    const store = window.LexiStore;
    const state = store.getState();
    const plan = store.getTodayPlan();
    const groups = store.getTodayGroups();
    const totalToday = plan.queue.length;
    const doneToday = plan.learned.length;
    const remainingToday = Math.max(0, totalToday - doneToday);

    const acc = state.frogChallenge.equippedAccessory || 'none';
    $('group-done-frog').innerHTML = window.LexiFrog.renderFrogSVG({ mood: 'happy', accessory: acc });

    const pct = totalToday ? Math.round((doneToday / totalToday) * 100) : 100;
    $('group-done-bar').style.width = `${pct}%`;
    $('group-done-ratio').textContent = `${doneToday} / ${totalToday} 词`;

    const primaryBtn = $('btn-gd-primary');
    const secondaryBtn = $('btn-gd-secondary');

    // Filter out trashed words for group quiz
    const bState = store.getBookState();
    const testableGroupWords = groupOriginalWords.filter(w => !bState.words[w]?.trashed);

    if (remainingToday > 0) {
      const nextIdx = store.getNextUnfinishedGroupIndex();
      const nextGroupSize = groups[nextIdx] ? groups[nextIdx].words.length : store.getEffectiveGroupSize();

      $('group-done-title').textContent = `第 ${activeGroupIdx + 1} 组 ${groupTotalWords} 个词搞定啦！`;
      $('group-done-desc').innerHTML = `这组单词已经稳稳收进荷塘！今天还剩 <strong>${remainingToday}</strong> 个词待背，歇一口气还是趁热继续？`;

      const preferGroupQuiz = state.settings.quizMode === 'group';
      secondaryBtn.classList.remove('hidden');

      if (preferGroupQuiz && testableGroupWords.length > 0) {
        primaryBtn.textContent = `✍️ 先快测本组（${testableGroupWords.length} 词）`;
        primaryBtn.onclick = () => {
          $('modal-group-done').classList.add('hidden');
          window.LexiApp.navigate('quiz');
          startQuizSession('group', { groupIdx: activeGroupIdx, words: testableGroupWords });
        };
        secondaryBtn.textContent = `继续第 ${nextIdx + 1} 组（${nextGroupSize} 词）`;
        secondaryBtn.onclick = () => {
          $('modal-group-done').classList.add('hidden');
          startLearnGroup(nextIdx);
        };
      } else {
        primaryBtn.textContent = `继续第 ${nextIdx + 1} 组（${nextGroupSize} 词）`;
        primaryBtn.onclick = () => {
          $('modal-group-done').classList.add('hidden');
          startLearnGroup(nextIdx);
        };
        if (testableGroupWords.length > 0) {
          secondaryBtn.textContent = `✍️ 先快测本组（${testableGroupWords.length} 词）`;
          secondaryBtn.onclick = () => {
            $('modal-group-done').classList.add('hidden');
            window.LexiApp.navigate('quiz');
            startQuizSession('group', { groupIdx: activeGroupIdx, words: testableGroupWords });
          };
        } else {
          secondaryBtn.classList.add('hidden');
        }
      }
    } else {
      $('group-done-title').textContent = `🎉 今日 ${totalToday} 个词全部过关！`;
      $('group-done-desc').textContent = '太稳了！所有分组都已选到认识并完成巩固，去做一次混合小测就能点亮今日打卡并导出高清战绩卡。';

      primaryBtn.textContent = '✍️ 立即开始混合小测';
      primaryBtn.onclick = () => {
        $('modal-group-done').classList.add('hidden');
        window.LexiApp.navigate('quiz');
        if (state.settings.quizMode === 'group' && testableGroupWords.length > 0 && groups.length > 1) {
          startQuizSession('group', { groupIdx: activeGroupIdx, words: testableGroupWords });
        } else {
          startQuizSession('daily');
        }
      };

      if (groups.length > 1) {
        secondaryBtn.classList.remove('hidden');
        secondaryBtn.textContent = '做今日全量综合小测';
        secondaryBtn.onclick = () => {
          $('modal-group-done').classList.add('hidden');
          window.LexiApp.navigate('quiz');
          startQuizSession('daily');
        };
      } else {
        secondaryBtn.classList.add('hidden');
      }
    }

    $('modal-group-done').classList.remove('hidden');
    window.LexiApp.refreshHome();
  }

  /* ========================================================================
     3. DAILY / GROUP / MISTAKE MIXED QUIZ
     ======================================================================== */
  function startQuizSession(mode = 'daily', opts = {}) {
    const store = window.LexiStore;
    const state = store.getState();
    const bState = store.getBookState();
    quizMode = mode;
    quizGroupIdx = typeof opts.groupIdx === 'number' ? opts.groupIdx : null;

    let sourceObjs = [];
    if (mode === 'mistake') {
      sourceObjs = store.getMistakeWords();
    } else if (mode === 'group' && Array.isArray(opts.words)) {
      sourceObjs = opts.words
        .filter(w => !bState.words[w]?.trashed)
        .map(w => store.findWordObj(w))
        .filter(Boolean);
    } else {
      const plan = store.getTodayPlan();
      const targetWords = (plan.learned.length > 0 ? plan.learned : plan.queue)
        .filter(w => !bState.words[w]?.trashed);
      sourceObjs = targetWords.map(w => store.findWordObj(w)).filter(Boolean);
    }

    if (!sourceObjs.length) {
      window.LexiApp.toast(mode === 'mistake' ? '错题本目前是空的，太棒了！' : '本组词均已彻底斩词，已直接完成打卡！');
      if (mode !== 'mistake') {
        store.completeQuizAndCheckin({ mode, groupIdx: quizGroupIdx, accuracy: 100, wrongWords: [], totalTested: 0 });
      }
      window.LexiApp.navigate('home');
      return;
    }

    const cap = mode === 'group' ? 20 : 20;
    const shuffled = window.LexiConfig.shuffle(sourceObjs).slice(0, cap);
    const includeSpell = state.settings.includeSpelling;
    $('toggle-quiz-spell').checked = includeSpell;

    quizItems = shuffled.map((wordObj, idx) => {
      const hasSentence = wordObj.en && wordObj.en.toLowerCase().includes(wordObj.w.toLowerCase());
      const types = ['en2cn', 'audio'];
      if (hasSentence) types.push('cloze');
      if (includeSpell && wordObj.w.length <= 12 && /^[a-zA-Z]+$/.test(wordObj.w)) types.push('spell');
      return { wordObj, qType: types[idx % types.length] };
    });

    quizIndex = 0;
    quizCorrectCount = 0;
    quizWrongWords = [];
    quizLocked = false;

    $('quiz-stage').classList.remove('hidden');
    $('quiz-result').classList.add('hidden');
    setCompanionFrog('quiz-companion-frog', 'idle');
    renderQuizQuestion();
  }

  function pickDistractors(targetObj, count = 3) {
    const all = window.LexiStore.getAllWordsForBook();
    const res = [];
    const used = new Set([targetObj.w]);
    let guard = 0;
    while (res.length < count && guard < 120 && all.length > count) {
      guard++;
      const candidate = all[Math.floor(Math.random() * all.length)];
      if (candidate && !used.has(candidate.w) && candidate.cn) {
        used.add(candidate.w);
        res.push(candidate);
      }
    }
    return res;
  }

  function renderQuizQuestion() {
    quizLocked = false;
    const item = quizItems[quizIndex];
    if (!item) { finishQuiz(); return; }

    const { wordObj, qType } = item;
    const s = window.LexiStore.getState().settings;
    $('quiz-progress-pill').textContent = `${quizIndex + 1} / ${quizItems.length}`;
    $('quiz-bar-fill').style.width = `${Math.round((quizIndex / quizItems.length) * 100)}%`;
    $('quiz-score-live').textContent = `答对 ${quizCorrectCount}`;
    $('quiz-feedback').classList.add('hidden');

    const promptEl = $('quiz-prompt');
    const optionsEl = $('quiz-options');
    const spellWrap = $('quiz-spell-wrap');
    optionsEl.innerHTML = '';

    const typeLabels = { en2cn: '看英选汉', audio: '听音辨义', cloze: '例句挖空选词', spell: '释义拼写回想' };
    $('quiz-type-badge').textContent = typeLabels[qType] || '混合小测';

    if (qType === 'spell') {
      optionsEl.classList.add('hidden');
      spellWrap.classList.remove('hidden');
      const hintMask = wordObj.w[0] + ' _ '.repeat(Math.max(1, wordObj.w.length - 1));
      promptEl.innerHTML = `
        <div class="quiz-sentence">${window.LexiConfig.escapeHtml(wordObj.cn)}</div>
        <div class="quiz-sub-hint">${window.LexiConfig.escapeHtml(wordObj.pos ? wordObj.pos + '.' : '')} ${window.LexiConfig.escapeHtml(wordObj.ph || '')} · 提示：<strong>${hintMask}</strong></div>
      `;
      const input = $('quiz-spell-input');
      input.value = '';
      setTimeout(() => {
        input.focus();
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
      return;
    }

    optionsEl.classList.remove('hidden');
    spellWrap.classList.add('hidden');

    const distractors = pickDistractors(wordObj, 3);
    const choices = window.LexiConfig.shuffle([wordObj, ...distractors]);

    if (qType === 'en2cn') {
      promptEl.innerHTML = `
        <div class="quiz-word-big">${window.LexiConfig.escapeHtml(wordObj.w)}</div>
        <div class="quiz-sub-hint">${window.LexiConfig.escapeHtml(wordObj.pos ? wordObj.pos + '.' : '')} ${window.LexiConfig.escapeHtml(wordObj.ph || '')} <button type="button" class="btn-text-sm" id="btn-quiz-replay">🔊 朗读</button></div>
      `;
      $('btn-quiz-replay').onclick = () => window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
      if (s.autoSpeak) window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
    } else if (qType === 'audio') {
      promptEl.innerHTML = `
        <button type="button" class="quiz-audio-big" id="btn-quiz-audio-play" title="点击重听">🔊</button>
        <div class="quiz-sub-hint">点击上方喇叭听发音，选出正确中文释义</div>
      `;
      $('btn-quiz-audio-play').onclick = () => window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
      window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
    } else if (qType === 'cloze') {
      const masked = maskWordInSentence(window.LexiConfig.escapeHtml(wordObj.en), wordObj.w);
      promptEl.innerHTML = `
        <div class="quiz-sentence">${masked}</div>
        <div class="quiz-sub-hint">${window.LexiConfig.escapeHtml(wordObj.zh || '')}</div>
      `;
    }

    const keys = ['A', 'B', 'C', 'D'];
    choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-opt-btn';
      const label = qType === 'cloze' ? `${choice.w}  ${choice.ph ? choice.ph : ''}` : choice.cn;
      btn.innerHTML = `<span class="quiz-opt-key">${keys[idx]}</span><span>${window.LexiConfig.escapeHtml(label)}</span>`;
      btn.dataset.word = choice.w;
      btn.onclick = () => handleQuizChoice(choice.w === wordObj.w, btn, wordObj);
      optionsEl.appendChild(btn);
    });
  }

  function handleQuizChoice(isCorrect, clickedBtn, wordObj) {
    if (quizLocked) return;
    quizLocked = true;

    Array.from($('quiz-options').querySelectorAll('.quiz-opt-btn')).forEach(b => {
      b.disabled = true;
      if (b.dataset.word === wordObj.w) b.classList.add('correct');
    });

    const fb = $('quiz-feedback');
    fb.classList.remove('hidden', 'ok', 'bad');
    window.LexiStore.recordQuizOutcome(wordObj.w, isCorrect);

    if (isCorrect) {
      quizCorrectCount++;
      setCompanionFrog('quiz-companion-frog', 'happy');
      fb.classList.add('ok');
      fb.textContent = `✓ 回答正确！${wordObj.w}：${wordObj.cn}`;
    } else {
      if (clickedBtn) clickedBtn.classList.add('wrong');
      quizWrongWords.push(wordObj);
      setCompanionFrog('quiz-companion-frog', 'sad');
      fb.classList.add('bad');
      fb.textContent = `✕ 正确答案：${wordObj.w}（${wordObj.cn}）· 已收入错题本，明日优先复习`;
    }

    setTimeout(() => { quizIndex++; renderQuizQuestion(); }, isCorrect ? 650 : 1320);
  }

  function handleSpellSubmit() {
    if (quizLocked) return;
    const item = quizItems[quizIndex];
    if (!item) return;
    const val = ($('quiz-spell-input').value || '').trim().toLowerCase();
    if (!val) return;

    quizLocked = true;
    const isCorrect = val === item.wordObj.w.toLowerCase();
    window.LexiStore.recordQuizOutcome(item.wordObj.w, isCorrect);

    const fb = $('quiz-feedback');
    fb.classList.remove('hidden', 'ok', 'bad');
    if (isCorrect) {
      quizCorrectCount++;
      setCompanionFrog('quiz-companion-frog', 'happy');
      fb.classList.add('ok');
      fb.textContent = `✓ 拼写完全正确！${item.wordObj.w}`;
    } else {
      quizWrongWords.push(item.wordObj);
      setCompanionFrog('quiz-companion-frog', 'sad');
      fb.classList.add('bad');
      fb.textContent = `✕ 正确拼写是「${item.wordObj.w}」· 已收入错题本，明日优先复习`;
    }

    setTimeout(() => { quizIndex++; renderQuizQuestion(); }, isCorrect ? 700 : 1350);
  }

  function finishQuiz() {
    $('quiz-stage').classList.add('hidden');
    $('quiz-result').classList.remove('hidden');
    $('quiz-bar-fill').style.width = '100%';

    const store = window.LexiStore;
    const total = Math.max(quizItems.length, 1);
    const acc = Math.round((quizCorrectCount / total) * 100);
    const wrongNames = quizWrongWords.map(x => x.w);

    const checkedInToday = quizMode === 'mistake'
      ? false
      : store.completeQuizAndCheckin({ mode: quizMode, groupIdx: quizGroupIdx, accuracy: acc, wrongWords: wrongNames, totalTested: total });

    const plan = store.getTodayPlan();
    const remainingToday = Math.max(0, plan.queue.length - plan.learned.length);

    if (quizMode === 'mistake') {
      $('quiz-result-title').textContent = '📌 错题突击测完成！';
      $('quiz-result-desc').textContent = '错题连续答对 2 次将自动移出错题本，继续保持！';
    } else if (checkedInToday) {
      $('quiz-result-title').textContent = '🎉 今日打卡已点亮！';
      $('quiz-result-desc').textContent = '今天所有分组学习与小测都已圆满完成，去生成你的专属高清战绩卡吧！';
    } else {
      $('quiz-result-title').textContent = `✅ 第 ${(quizGroupIdx ?? 0) + 1} 组快测完成！`;
      $('quiz-result-desc').textContent = `今天还剩 ${remainingToday} 个词待背，全部背完并测完后即可点亮今日打卡。`;
    }

    const nextGroupBtn = $('btn-quiz-next-group');
    const posterBtn = $('btn-open-poster-after-quiz');
    if (remainingToday > 0 && quizMode === 'group') {
      const nextIdx = store.getNextUnfinishedGroupIndex();
      nextGroupBtn.classList.remove('hidden');
      nextGroupBtn.textContent = `继续背第 ${nextIdx + 1} 组（剩 ${remainingToday} 词）`;
      nextGroupBtn.onclick = () => {
        window.LexiApp.navigate('learn');
        startLearnGroup(nextIdx);
      };
      posterBtn.classList.add('hidden');
    } else {
      nextGroupBtn.classList.add('hidden');
      posterBtn.classList.remove('hidden');
    }

    const accSvg = store.getState().frogChallenge.equippedAccessory || 'none';
    $('quiz-result-frog').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: acc >= 70 ? 'happy' : 'wink',
      accessory: accSvg
    });

    $('res-acc').textContent = `${acc}%`;
    $('res-count').textContent = String(total);
    $('res-wrong').textContent = String(quizWrongWords.length);

    const weakEl = $('result-weak-list');
    if (quizWrongWords.length > 0) {
      weakEl.classList.remove('hidden');
      weakEl.innerHTML = `<strong>本次错题（已加入错题本 · 明日优先复习）：</strong><br>` +
        quizWrongWords.map(w => `• <strong>${window.LexiConfig.escapeHtml(w.w)}</strong>：${window.LexiConfig.escapeHtml(window.LexiConfig.shortenMeaning(w.cn))}`).join('<br>');
    } else {
      weakEl.classList.add('hidden');
    }

    window.LexiApp.refreshHome();
  }

  /* ========================================================================
     4. EVENT BINDINGS & KEYBOARD FLOW
     ======================================================================== */
  function bindLearnEvents() {
    $('flashcard').addEventListener('click', (e) => {
      if (e.target.closest('button, label, input')) return;
      toggleCardFlip();
    });

    [$('btn-play-word-front'), $('btn-play-word-back')].forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); speakCurrentWord(); });
    });
    [$('btn-play-sent-front'), $('btn-play-sent-back')].forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); speakCurrentSentence(); });
    });
    [$('btn-trash-word-front'), $('btn-trash-word-back')].forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); handleTrashCurrentWord(); });
    });
    [$('btn-star-word'), $('btn-star-word-back')].forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = sessionQueue[0];
        if (!item) return;
        const starred = window.LexiStore.toggleStarWord(item.wordObj.w);
        [$('btn-star-word'), $('btn-star-word-back')].forEach(b => {
          b.textContent = starred ? '★' : '☆';
          b.classList.toggle('starred', starred);
        });
        window.LexiApp.toast(starred ? `已将「${item.wordObj.w}」加入优先复习队列` : '已取消星标');
      });
    });

    $('btn-undo-prev').addEventListener('click', handleUndoPrevWord);

    $('btn-accent-toggle').addEventListener('click', () => {
      const s = window.LexiStore.getState().settings;
      s.accent = s.accent === 'en-US' ? 'en-GB' : 'en-US';
      window.LexiStore.saveState();
      syncLearnToolbar();
      speakCurrentWord();
    });

    $('btn-speed-toggle').addEventListener('click', () => {
      const s = window.LexiStore.getState().settings;
      s.speed = s.speed === 1.0 ? 0.8 : 1.0;
      window.LexiStore.saveState();
      syncLearnToolbar();
      speakCurrentWord();
    });

    $('btn-cloze-toggle').addEventListener('click', () => {
      const s = window.LexiStore.getState().settings;
      s.clozeMode = !s.clozeMode;
      window.LexiStore.saveState();
      syncLearnToolbar();
      renderCurrentCard();
    });

    $('toggle-mic-scoring').addEventListener('change', (e) => {
      window.LexiStore.getState().settings.micScoring = e.target.checked;
      window.LexiStore.saveState();
      syncMicWidgetUI();
    });

    $('btn-mic-record').addEventListener('click', (e) => {
      e.stopPropagation();
      const item = sessionQueue[0];
      if (!item) return;
      const s = window.LexiStore.getState().settings;
      const btn = $('btn-mic-record');
      const txt = $('mic-btn-text');
      const resBox = $('speech-result');

      if (btn.classList.contains('recording')) {
        window.LexiSpeech.stopRecognition();
        btn.classList.remove('recording');
        txt.textContent = '点击跟读当前单词';
        return;
      }

      window.LexiSpeech.startFollowRead(item.wordObj.w, {
        accent: s.accent,
        onStart: () => {
          btn.classList.add('recording');
          txt.textContent = '正在聆听，请清晰朗读...';
          resBox.classList.add('hidden');
        },
        onResult: ({ score, heard }) => {
          btn.classList.remove('recording');
          txt.textContent = '再读一次';
          resBox.classList.remove('hidden');
          const badge = $('speech-score-badge');
          badge.textContent = `${score} 分`;
          badge.style.background = score >= 80 ? 'var(--success-soft)' : 'rgba(245,158,11,0.16)';
          badge.style.color = score >= 80 ? 'var(--success)' : 'var(--review-color)';
          const comment = score >= 90 ? '发音非常地道！' : (score >= 75 ? '准确度不错，继续保持' : '再听一遍标准音试试');
          $('speech-feedback').textContent = `识别到 “${heard}” · ${comment}`;
        },
        onError: (msg) => {
          btn.classList.remove('recording');
          txt.textContent = '点击跟读当前单词';
          window.LexiApp.toast(msg);
        },
        onEnd: () => {
          btn.classList.remove('recording');
          if (txt.textContent.includes('正在聆听')) txt.textContent = '点击跟读当前单词';
        }
      });
    });

    document.querySelectorAll('.mastery-btn').forEach(btn => {
      btn.addEventListener('click', () => handleGrade(btn.dataset.grade));
    });

    $('btn-gd-home').addEventListener('click', () => {
      $('modal-group-done').classList.add('hidden');
      window.LexiApp.navigate('home');
    });

    // Quiz bindings
    $('toggle-quiz-spell').addEventListener('change', (e) => {
      window.LexiStore.getState().settings.includeSpelling = e.target.checked;
      window.LexiStore.saveState();
      window.LexiApp.toast('设置已保存，将在下次小测生效');
    });
    $('btn-spell-submit').addEventListener('click', handleSpellSubmit);
    $('quiz-spell-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleSpellSubmit();
    });
    $('btn-open-poster-after-quiz').addEventListener('click', () => window.LexiPoster.openPosterModal());
    $('btn-go-frog-after-quiz').addEventListener('click', () => window.LexiApp.navigate('frog'));

    // PC Keyboard Flow
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (!$('view-learn').classList.contains('active')) return;
      if (!$('modal-group-done').classList.contains('hidden')) return;

      if (e.code === 'Space') { e.preventDefault(); toggleCardFlip(); }
      else if (e.key === '1') handleGrade('forgot');
      else if (e.key === '2') handleGrade('vague');
      else if (e.key === '3') handleGrade('known');
      else if (e.key.toLowerCase() === 'r') speakCurrentWord();
    });
  }

  window.LexiLearn = {
    bindLearnEvents,
    startLearnGroup,
    startQuizSession
  };
})();

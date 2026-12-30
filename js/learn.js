/* ==========================================================================
   LexiLeap 7.0 Learn, Word-Detail & Interactive Mixed Quiz Engine
   - Learn Mode:
     * Spotlight 3-step coach marks (1/3 -> 2/3 -> 3/3) on first entry
     * Locked front face before grading; left-swipe blocked (first-time modal)
     * Right-swipe directly opens previous word on Back face (no re-grading)
     * Auto-hides "读例句" on entries without an example sentence
   - Word Detail Mode (opened by tapping any word card in 生词本 / 词库 / 今日词表):
     * Centered frog in topbar, NO 1/10 pill, NO progress bar, NO bottom dock
     * Directly displays full back face + root expansion + auto-speaks word
   - Mixed Quiz Mode:
     * Manual progression via "下一题 →" button or Left swipe (NO auto-jump!)
     * Right swipe reviews already-answered questions with full feedback
     * Cloze questions: NO phonetics on options, click "中文释义" to reveal CN,
       after answering ALL 4 options reveal English POS + clean CN meaning
     * 3 spotlight guides: 拼写 toggle, 中文释义 reveal, and left/right swipe
   ========================================================================== */
(function () {
  // Learn & Detail state
  let wordDetailMode = false;
  let detailReturnView = 'home';
  let detailWordObj = null;
  let detailList = [];
  let detailIndex = 0;

  let activeGroupIdx = 0;
  let groupTotalWords = 0;
  let groupOriginalWords = [];
  let sessionQueue = [];     // [{ wordObj, firstChoice, targetRepeats, remainingPasses }]
  let reviewHistory = [];    // [{ wordObj }]
  let historyCursor = -1;    // -1 = current active card; >= 0 = reviewing history back face
  let hasGradedCurrent = false;
  let pendingGrade = null;

  // Quiz state
  let quizItems = [];        // [{ wordObj, qType, choices, answered, isCorrect, selectedWord, typedText, cnRevealed }]
  let quizIndex = 0;
  let quizCorrectCount = 0;
  let quizWrongWords = [];
  let quizMode = 'daily';    // 'daily' | 'group' | 'vocab' | 'spot'
  let quizGroupIdx = null;

  function $(id) { return document.getElementById(id); }

  function maskWordInSentence(sentence, word) {
    if (!sentence || !word) return sentence || '';
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}[a-z]*\\b`, 'ig');
    return regex.test(sentence) ? sentence.replace(regex, '<span class="cloze-blank">______</span>') : sentence;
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
      }, 620);
    }
  }

  function syncLearnToolbar() {
    const s = window.LexiStore.getState().settings;
    $('btn-accent-toggle').textContent = s.accent === 'en-GB' ? '英音' : '美音';
    $('btn-speed-toggle').textContent = `${s.speed}x`;
  }

  function setDetailChrome(isDetail) {
    $('learn-topbar').classList.toggle('detail-mode', isDetail);
    $('learn-progress-pill').classList.toggle('hidden', isDetail);
    $('learn-thin-progress').classList.toggle('hidden', isDetail);
    $('learn-bottom-dock').classList.toggle('hidden', isDetail);
  }

  function renderRepeatDots(item) {
    const els = [$('card-repeat-dots'), $('card-repeat-dots-back')];
    if (!item || item.targetRepeats <= 0) {
      els.forEach(el => el.classList.add('hidden'));
      return;
    }
    const doneCount = Math.max(0, item.targetRepeats - item.remainingPasses);
    const dots = '●'.repeat(doneCount) + '○'.repeat(Math.max(1, item.remainingPasses));
    els.forEach(el => {
      el.classList.remove('hidden');
      el.textContent = `巩固 ${dots}`;
    });
  }

  function renderCleanBackMeanings(cn) {
    const container = $('card-cn');
    const segments = window.LexiConfig.cleanMeaningSegments(cn);
    container.innerHTML = segments
      .map((seg, i) => `<div class="word-cn-item">${segments.length > 1 ? `${i + 1}. ` : ''}${window.LexiConfig.escapeHtml(seg)}</div>`)
      .join('');
  }

  function renderRootExpansion(wordObj) {
    const card = $('root-expand-card');
    const allWords = window.LexiStore.getAllWordsForBook();
    const data = window.LexiRoots.findRelatedWords(wordObj.w, allWords, 4);
    if (!data || !data.items.length) {
      card.classList.add('hidden');
      return;
    }
    $('root-expand-title').textContent = `🌱 ${data.kindLabel}`;
    $('root-expand-badge').textContent = data.rootBadge;

    const grid = $('root-items-grid');
    grid.innerHTML = '';
    const s = window.LexiStore.getState().settings;
    data.items.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'root-chip-btn';
      btn.innerHTML = `
        <span class="root-chip-w"><span>${window.LexiConfig.escapeHtml(item.w)}</span><span style="font-size:11px;opacity:0.65;">🔊</span></span>
        <span class="root-chip-cn-row">${item.pos ? `<span class="root-chip-pos">${window.LexiConfig.escapeHtml(item.pos)}</span>` : ''}<span class="root-chip-cn">${window.LexiConfig.escapeHtml(item.cn)}</span></span>
      `;
      btn.onclick = () => window.LexiSpeech.speak(item.w, { accent: s.accent, rate: s.speed });
      grid.appendChild(btn);
    });
    card.classList.remove('hidden');
  }

  function isInHistoryMode() {
    return !wordDetailMode && historyCursor >= 0 && historyCursor < reviewHistory.length;
  }

  function getDisplayedWordObj() {
    if (wordDetailMode) return detailWordObj;
    if (isInHistoryMode()) return reviewHistory[historyCursor].wordObj;
    return sessionQueue[0] ? sessionQueue[0].wordObj : null;
  }

  function isShowingBackFace() {
    return wordDetailMode || isInHistoryMode() || hasGradedCurrent;
  }

  function applyCardFlipImmediate(shouldFlip) {
    const card = $('flashcard');
    card.classList.add('no-flip-anim');
    card.classList.toggle('flipped', shouldFlip);
    void card.offsetWidth;
    card.classList.remove('no-flip-anim');
  }

  function populateCardContent(wordObj, { isHistory = false, isDetail = false, repeatItem = null, previewStarred = false } = {}) {
    const store = window.LexiStore;
    const rec = store.getBookState().words[wordObj.w] || {};
    const isReview = Boolean(rec.learnedDate && rec.learnedDate !== window.LexiConfig.getDateKey(0));

    let typeLabel = '今日新词';
    if (isHistory) typeLabel = '回看上一词';
    else if (isDetail) {
      if (rec.trashed) typeLabel = '已掌握';
      else if (rec.inVocab) typeLabel = '生词本';
      else if (rec.learnedDate) typeLabel = '复习中';
      else typeLabel = '词库查词';
    } else if (rec.inVocab) {
      typeLabel = '生词本复习';
    } else if (isReview) {
      typeLabel = '记忆曲线复习';
    }

    [$('card-type-badge'), $('card-type-badge-back')].forEach(el => {
      el.textContent = typeLabel;
      el.classList.toggle('is-history', isHistory);
      el.classList.toggle('is-review', !isHistory && (isReview || Boolean(rec.inVocab)));
    });

    renderRepeatDots(repeatItem);

    const inVocab = previewStarred || Boolean(rec.inVocab);
    [$('btn-star-word'), $('btn-star-word-back')].forEach(btn => {
      btn.textContent = inVocab ? '★' : '☆';
      btn.classList.toggle('starred', inVocab);
    });

    const hasEn = Boolean(wordObj.en && wordObj.en.trim());
    $('btn-sent-speak-front').classList.toggle('hidden', !hasEn);
    $('btn-sent-speak-back').classList.toggle('hidden', !hasEn);

    // Front
    $('card-word').textContent = wordObj.w;
    $('card-pos').textContent = wordObj.pos ? `${wordObj.pos}.` : '';
    $('card-phonetic').textContent = wordObj.ph || '';
    $('card-en-front').textContent = hasEn ? wordObj.en : '该词暂无例句';

    // Back
    $('card-word-back').textContent = wordObj.w;
    $('card-phonetic-back').textContent = wordObj.ph || '';
    $('card-pos-back').textContent = wordObj.pos ? `${wordObj.pos}.` : '释义';
    renderCleanBackMeanings(wordObj.cn);
    $('card-en-back').textContent = hasEn ? wordObj.en : '该词暂无例句';
    $('card-zh-back').textContent = hasEn ? (wordObj.zh || '') : '';
  }

  /* ========================================================================
     1A. WORD DETAIL MODE (From 生词本 / 词库 / 今日词表 — Supports Left/Right Swipe!)
     ======================================================================== */
  function renderDetailCard() {
    const wordObj = detailList[detailIndex];
    if (!wordObj) return;
    detailWordObj = wordObj;
    window.LexiSpeech.stop();

    populateCardContent(wordObj, { isDetail: true });
    applyCardFlipImmediate(true);
    renderRootExpansion(wordObj);

    const area = $('learn-card-area');
    if (area) area.scrollTop = 0;

    speakCurrentWord();
  }

  function openWordDetail(listOrWord, index = 0, returnView = 'browse') {
    if (Array.isArray(listOrWord)) {
      if (!listOrWord.length) return;
      detailList = listOrWord;
      detailIndex = Math.max(0, Math.min(Number(index) || 0, listOrWord.length - 1));
    } else if (listOrWord) {
      detailList = [listOrWord];
      detailIndex = 0;
      if (typeof index === 'string') returnView = index;
    } else {
      return;
    }

    wordDetailMode = true;
    detailReturnView = returnView || 'browse';
    historyCursor = -1;

    syncLearnToolbar();
    setDetailChrome(true);
    setCompanionFrog('learn-companion-frog', 'idle');
    renderDetailCard();
  }

  function goDetailNext() {
    if (!wordDetailMode) return;
    if (detailIndex < detailList.length - 1) {
      detailIndex++;
      renderDetailCard();
    } else {
      window.LexiApp.toast('已经是最后一个词啦');
    }
  }

  function goDetailPrev() {
    if (!wordDetailMode) return;
    if (detailIndex > 0) {
      detailIndex--;
      renderDetailCard();
    } else {
      window.LexiApp.toast('已经是第一个词啦');
    }
  }

  /* ========================================================================
     1B. LEARN GROUP SESSION
     ======================================================================== */
  function startLearnGroup(groupIdx = null) {
    wordDetailMode = false;
    detailReturnView = 'home';
    detailWordObj = null;
    setDetailChrome(false);

    const store = window.LexiStore;
    const state = store.getState();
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

    sessionQueue = listToStudy
      .map(w => store.findWordObj(w))
      .filter(Boolean)
      .map(wordObj => ({ wordObj, firstChoice: null, targetRepeats: 0, remainingPasses: 1 }));

    reviewHistory = [];
    historyCursor = -1;
    hasGradedCurrent = false;
    pendingGrade = null;

    syncLearnToolbar();
    setCompanionFrog('learn-companion-frog', 'idle');

    if (!sessionQueue.length) {
      openGroupDoneModal();
      return;
    }

    const needLearnTour = !state.guidesSeen?.learn;
    renderCurrentCard({ suppressAutoSpeak: needLearnTour });

    // Launch 3-step Spotlight Coach Marks on first-ever Learn entry
    if (needLearnTour && window.LexiTour) {
      window.LexiTour.start([
        {
          target: 'mastery-bar',
          placement: 'top',
          text: '先选熟悉度翻面看释义；翻面后左滑下一词，右滑回看上一词'
        },
        {
          target: ['hit-word-front', 'hit-sent-front'],
          placement: 'bottom',
          text: '轻点单词或例句区域，听发音'
        },
        {
          target: ['btn-star-word', 'btn-trash-word-front'],
          placement: 'bottom',
          text: '点 ☆ 收入生词本，点 🗑️ 标记已掌握'
        }
      ], () => {
        state.guidesSeen.learn = true;
        store.saveState();
        if (state.settings.autoSpeak) speakCurrentWord();
      });
    }
  }

  function renderHistoryCard() {
    if (!isInHistoryMode()) {
      renderCurrentCard({ preserveState: true });
      return;
    }
    window.LexiSpeech.stop();
    const entry = reviewHistory[historyCursor];
    const wordObj = entry.wordObj;

    populateCardContent(wordObj, { isHistory: true, repeatItem: null });
    applyCardFlipImmediate(true);
    renderRootExpansion(wordObj);

    $('mastery-bar').classList.add('hidden');
    $('next-word-bar').classList.remove('hidden');

    const area = $('learn-card-area');
    if (area) area.scrollTop = 0;
  }

  function renderCurrentCard({ preserveState = false, suppressAutoSpeak = false } = {}) {
    historyCursor = -1;
    window.LexiSpeech.stop();

    const item = sessionQueue[0];
    if (!item) {
      openGroupDoneModal();
      return;
    }

    const { wordObj } = item;
    const state = window.LexiStore.getState();

    if (!preserveState) {
      hasGradedCurrent = false;
      pendingGrade = null;
    }

    const clearedCount = Math.max(0, groupTotalWords - sessionQueue.length);
    $('learn-progress-pill').textContent = `${clearedCount} / ${groupTotalWords}`;
    $('learn-bar-fill').style.width = `${Math.round((clearedCount / Math.max(groupTotalWords, 1)) * 100)}%`;

    const previewStarred = hasGradedCurrent && pendingGrade && pendingGrade !== 'known';
    populateCardContent(wordObj, { isHistory: false, repeatItem: item, previewStarred });

    if (hasGradedCurrent) {
      applyCardFlipImmediate(true);
      renderRootExpansion(wordObj);
      $('mastery-bar').classList.add('hidden');
      $('next-word-bar').classList.remove('hidden');
    } else {
      applyCardFlipImmediate(false);
      $('root-expand-card').classList.add('hidden');
      $('mastery-bar').classList.remove('hidden');
      $('next-word-bar').classList.add('hidden');
    }

    const area = $('learn-card-area');
    if (area) area.scrollTop = 0;

    if (!preserveState && !suppressAutoSpeak && state.settings.autoSpeak && (!window.LexiTour || !window.LexiTour.isActive())) {
      setTimeout(() => {
        if (!wordDetailMode && !isInHistoryMode() && sessionQueue[0]?.wordObj.w === wordObj.w) {
          speakCurrentWord();
        }
      }, 140);
    }
  }

  function speakCurrentWord() {
    const wordObj = getDisplayedWordObj();
    if (!wordObj) return;
    const s = window.LexiStore.getState().settings;
    window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed, isSentence: false });
  }

  function speakCurrentSentence() {
    const wordObj = getDisplayedWordObj();
    if (!wordObj || !wordObj.en || !wordObj.en.trim()) return;
    const s = window.LexiStore.getState().settings;
    window.LexiSpeech.speak(wordObj.en, { accent: s.accent, rate: s.speed, isSentence: true });
  }

  function triggerSwipeLockedFeedback() {
    const state = window.LexiStore.getState();
    if (!state.guidesSeen.swipeLocked) {
      state.guidesSeen.swipeLocked = true;
      window.LexiStore.saveState();
      $('modal-swipe-lock').classList.remove('hidden');
      return;
    }
    const card = $('flashcard');
    card.classList.remove('swipe-nudge');
    void card.offsetWidth;
    card.classList.add('swipe-nudge');
  }

  function handleGradeChoice(grade) {
    if (wordDetailMode || isInHistoryMode() || hasGradedCurrent) return;
    const current = sessionQueue[0];
    if (!current) return;

    hasGradedCurrent = true;
    pendingGrade = grade;

    setCompanionFrog('learn-companion-frog', grade === 'known' ? 'happy' : (grade === 'vague' ? 'wink' : 'sad'));

    $('flashcard').classList.add('flipped');
    renderRootExpansion(current.wordObj);

    $('mastery-bar').classList.add('hidden');
    $('next-word-bar').classList.remove('hidden');

    if (grade !== 'known') {
      [$('btn-star-word'), $('btn-star-word-back')].forEach(btn => {
        btn.textContent = '★';
        btn.classList.add('starred');
      });
    }
  }

  function reinsertInQueue(item) {
    if (sessionQueue.length <= 1) {
      sessionQueue.push(item);
      return;
    }
    const gap = Math.min(sessionQueue.length, 3);
    sessionQueue.splice(gap, 0, item);
  }

  function commitAndNextWord() {
    if (wordDetailMode) return;

    if (isInHistoryMode()) {
      if (historyCursor < reviewHistory.length - 1) {
        historyCursor++;
        renderHistoryCard();
      } else {
        historyCursor = -1;
        renderCurrentCard({ preserveState: true });
      }
      return;
    }

    if (!sessionQueue.length) return;

    if (!hasGradedCurrent) {
      triggerSwipeLockedFeedback();
      return;
    }

    const grade = pendingGrade;
    const current = sessionQueue.shift();
    if (!current.firstChoice) current.firstChoice = grade;

    if (grade === 'forgot') {
      current.targetRepeats = 2;
      current.remainingPasses = 2;
      reinsertInQueue(current);
    } else if (grade === 'vague') {
      current.targetRepeats = Math.max(current.targetRepeats, 1);
      current.remainingPasses = 1;
      reinsertInQueue(current);
    } else {
      current.remainingPasses = Math.max(0, current.remainingPasses - 1);
      if (current.remainingPasses === 0) {
        window.LexiStore.completeWordStudy(current.wordObj.w, current.firstChoice);
      } else {
        reinsertInQueue(current);
      }
    }

    if (!reviewHistory.length || reviewHistory[reviewHistory.length - 1].wordObj.w !== current.wordObj.w) {
      reviewHistory.push({ wordObj: current.wordObj });
      if (reviewHistory.length > 30) reviewHistory.shift();
    }

    if (sessionQueue.length === 0) {
      $('learn-bar-fill').style.width = '100%';
      openGroupDoneModal();
    } else {
      renderCurrentCard();
    }
  }

  function goPreviousWord() {
    if (wordDetailMode) return;

    if (!reviewHistory.length) {
      window.LexiApp.toast('已经是第一个单词啦');
      return;
    }
    if (historyCursor === -1) {
      historyCursor = reviewHistory.length - 1;
      renderHistoryCard();
    } else if (historyCursor > 0) {
      historyCursor--;
      renderHistoryCard();
    } else {
      window.LexiApp.toast('已经是第一个单词啦');
    }
  }

  function handleTrashCurrentWord() {
    if (wordDetailMode && detailWordObj) {
      const w = detailWordObj.w;
      const prevRec = window.LexiStore.trashWord(w);
      populateCardContent(detailWordObj, { isDetail: true });
      setCompanionFrog('learn-companion-frog', 'happy');
      window.LexiApp.toast(`已标记「${w}」为已掌握`, {
        actionText: '撤销',
        onAction: () => {
          window.LexiStore.restoreTrashedWord(w, prevRec);
          populateCardContent(detailWordObj, { isDetail: true });
          window.LexiApp.refreshHome();
        }
      });
      window.LexiApp.refreshHome();
      return;
    }

    if (isInHistoryMode()) {
      const entry = reviewHistory[historyCursor];
      if (!entry) return;
      const w = entry.wordObj.w;
      const prevRec = window.LexiStore.trashWord(w);
      sessionQueue = sessionQueue.filter(x => x.wordObj.w !== w);
      [$('btn-star-word'), $('btn-star-word-back')].forEach(b => {
        b.textContent = '☆';
        b.classList.remove('starred');
      });
      setCompanionFrog('learn-companion-frog', 'happy');
      window.LexiApp.toast(`已标记「${w}」为已掌握`, {
        actionText: '撤销',
        onAction: () => {
          window.LexiStore.restoreTrashedWord(w, prevRec);
          window.LexiApp.refreshHome();
          if (isInHistoryMode()) renderHistoryCard();
        }
      });
      window.LexiApp.refreshHome();
      return;
    }

    const current = sessionQueue.shift();
    if (!current) return;

    const prevRec = window.LexiStore.trashWord(current.wordObj.w);
    const snapshotItem = { ...current };

    if (!reviewHistory.length || reviewHistory[reviewHistory.length - 1].wordObj.w !== current.wordObj.w) {
      reviewHistory.push({ wordObj: current.wordObj });
      if (reviewHistory.length > 30) reviewHistory.shift();
    }

    setCompanionFrog('learn-companion-frog', 'happy');
    window.LexiApp.toast(`已标记「${current.wordObj.w}」为已掌握`, {
      actionText: '撤销',
      onAction: () => {
        window.LexiStore.restoreTrashedWord(snapshotItem.wordObj.w, prevRec);
        if (reviewHistory.length && reviewHistory[reviewHistory.length - 1].wordObj.w === snapshotItem.wordObj.w) {
          reviewHistory.pop();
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

  /* ========================================================================
     2. GROUP COMPLETION MODAL (Supports Unlimited "再来一组"!)
     ======================================================================== */
  function openGroupDoneModal() {
    window.LexiSpeech.stop();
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
    const bState = store.getBookState();
    const testableGroupWords = groupOriginalWords.filter(w => !bState.words[w]?.trashed);

    if (remainingToday > 0) {
      const nextIdx = store.getNextUnfinishedGroupIndex();
      const nextSize = groups[nextIdx] ? groups[nextIdx].words.length : store.getEffectiveGroupSize();

      $('group-done-title').textContent = `第 ${activeGroupIdx + 1} 组搞定啦！`;
      $('group-done-desc').innerHTML = `今天还剩 <strong>${remainingToday}</strong> 个词待背，歇一口气还是趁热继续？`;

      const preferGroupQuiz = state.settings.quizMode === 'group';
      secondaryBtn.classList.remove('hidden');

      if (preferGroupQuiz && testableGroupWords.length > 0) {
        primaryBtn.textContent = `✍️ 先快测本组（${testableGroupWords.length} 词）`;
        primaryBtn.onclick = () => {
          $('modal-group-done').classList.add('hidden');
          window.LexiApp.navigate('quiz');
          startQuizSession('group', { words: testableGroupWords, groupIdx: activeGroupIdx });
        };
        secondaryBtn.textContent = `继续第 ${nextIdx + 1} 组（${nextSize} 词）`;
        secondaryBtn.onclick = () => {
          $('modal-group-done').classList.add('hidden');
          startLearnGroup(nextIdx);
        };
      } else {
        primaryBtn.textContent = `继续第 ${nextIdx + 1} 组（${nextSize} 词）`;
        primaryBtn.onclick = () => {
          $('modal-group-done').classList.add('hidden');
          startLearnGroup(nextIdx);
        };
        if (testableGroupWords.length > 0) {
          secondaryBtn.textContent = `✍️ 先快测本组（${testableGroupWords.length} 词）`;
          secondaryBtn.onclick = () => {
            $('modal-group-done').classList.add('hidden');
            window.LexiApp.navigate('quiz');
            startQuizSession('group', { words: testableGroupWords, groupIdx: activeGroupIdx });
          };
        } else {
          secondaryBtn.classList.add('hidden');
        }
      }
    } else {
      $('group-done-title').textContent = '🎉 今日目标全部学完！';
      $('group-done-desc').innerHTML = `已完成 <strong>${totalToday}</strong> 词学习！现在测一测打卡，或者直接再来一组加餐！`;
      primaryBtn.textContent = '✍️ 进入今日小测 & 打卡';
      primaryBtn.onclick = () => {
        $('modal-group-done').classList.add('hidden');
        window.LexiApp.navigate('quiz');
        startQuizSession('daily');
      };
      secondaryBtn.classList.remove('hidden');
      secondaryBtn.textContent = '➕ 再来一组（不限上限）';
      secondaryBtn.onclick = () => {
        $('modal-group-done').classList.add('hidden');
        window.LexiApp.startExtraGroup();
      };
    }

    $('modal-group-done').classList.remove('hidden');
    window.LexiApp.refreshHome();
  }

  /* ========================================================================
     3. MIXED QUIZ 7.0 (Manual Next + Swipe Review + Cloze Upgrades + Spotlight)
     ======================================================================== */
  function pickDistractors(targetObj, count = 3) {
    const all = window.LexiStore.getAllWordsForBook();
    const res = [];
    const used = new Set([targetObj.w]);
    let guard = 0;
    while (res.length < count && guard < 120 && all.length > count) {
      guard++;
      const cand = all[Math.floor(Math.random() * all.length)];
      if (cand && !used.has(cand.w) && cand.cn) { used.add(cand.w); res.push(cand); }
    }
    return res;
  }

  function startQuizSession(mode = 'daily', opts = {}) {
    const store = window.LexiStore;
    const state = store.getState();
    quizMode = mode;
    quizGroupIdx = typeof opts.groupIdx === 'number' ? opts.groupIdx : null;

    let sourceObjs = [];
    if (mode === 'vocab') {
      sourceObjs = store.getVocabWords();
      if (!sourceObjs.length) {
        window.LexiApp.toast('生词本目前为空，先去背单词吧！');
        window.LexiApp.navigate('vocab');
        return;
      }
    } else if (mode === 'spot') {
      const bState = store.getBookState();
      const pool = store.getAllWordsForBook().filter(w => !bState.words[w.w]?.trashed);
      sourceObjs = window.LexiConfig.shuffle(pool).slice(0, 10);
      if (!sourceObjs.length) {
        window.LexiApp.toast('当前词库无可抽测单词');
        window.LexiApp.navigate('browse');
        return;
      }
    } else if (mode === 'group' && Array.isArray(opts.words) && opts.words.length) {
      sourceObjs = opts.words.map(w => store.findWordObj(w)).filter(Boolean);
    } else {
      const plan = store.getTodayPlan();
      const bState = store.getBookState();
      const learned = plan.learned.length ? plan.learned : plan.queue;
      sourceObjs = learned.filter(w => !bState.words[w]?.trashed).map(w => store.findWordObj(w)).filter(Boolean);
    }

    if (!sourceObjs.length) {
      window.LexiApp.toast('当前暂无可测验单词');
      window.LexiApp.navigate('home');
      return;
    }

    const shuffled = window.LexiConfig.shuffle(sourceObjs).slice(0, 20);
    const includeSpell = state.settings.includeSpelling;
    $('toggle-quiz-spell').checked = includeSpell;

    quizItems = shuffled.map((wordObj, idx) => {
      const hasSentence = wordObj.en && wordObj.en.toLowerCase().includes(wordObj.w.toLowerCase());
      const types = ['en2cn', 'audio'];
      if (hasSentence) types.push('cloze');
      if (includeSpell && wordObj.w.length <= 12 && /^[a-zA-Z]+$/.test(wordObj.w)) types.push('spell');
      const qType = types[idx % types.length];
      const choices = qType === 'spell'
        ? []
        : window.LexiConfig.shuffle([wordObj, ...pickDistractors(wordObj, 3)]);
      return {
        wordObj,
        qType,
        choices,
        answered: false,
        isCorrect: null,
        selectedWord: null,
        typedText: '',
        cnRevealed: false
      };
    });

    quizIndex = 0;
    quizCorrectCount = 0;
    quizWrongWords = [];

    $('quiz-stage').classList.remove('hidden');
    $('quiz-result').classList.add('hidden');
    setCompanionFrog('quiz-companion-frog', 'idle');

    // First-time Quiz Guide 1: Highlight top-right "拼写" toggle
    if (!state.guidesSeen.quizSpell && window.LexiTour) {
      state.guidesSeen.quizSpell = true;
      store.saveState();
      window.LexiTour.start([{
        target: 'quiz-spell-pill',
        placement: 'bottom',
        text: '可自由选择是否开启拼写测试',
        buttonText: '知道了'
      }]);
    }

    renderQuizQuestion();
  }

  function renderOptionExtraHTML(choiceObj, qType) {
    const posShort = window.LexiRoots.formatPosShort(choiceObj.pos);
    const cleanCn = window.LexiConfig.formatCleanMeaning(choiceObj.cn);
    if (qType === 'cloze') {
      // Cloze option main line is English word -> reveal English POS + clean Chinese meaning
      return `<div class="quiz-opt-extra">${posShort ? `<span class="root-chip-pos">${window.LexiConfig.escapeHtml(posShort)}</span>` : ''}<span>${window.LexiConfig.escapeHtml(cleanCn)}</span></div>`;
    }
    // en2cn & audio option main line ALREADY shows Chinese meaning -> only reveal English word + POS (no duplicate CN!)
    return `<div class="quiz-opt-extra"><strong>${window.LexiConfig.escapeHtml(choiceObj.w)}</strong>${posShort ? `<span class="root-chip-pos">${window.LexiConfig.escapeHtml(posShort)}</span>` : ''}</div>`;
  }

  function renderAudioRevealedPrompt(wordObj) {
    const promptEl = $('quiz-prompt');
    const s = window.LexiStore.getState().settings;
    const posShort = window.LexiRoots.formatPosShort(wordObj.pos);
    promptEl.innerHTML = `
      <div class="quiz-audio-revealed" id="quiz-audio-revealed" role="button" tabindex="0" title="点击重听发音">
        <div class="quiz-word-big">${window.LexiConfig.escapeHtml(wordObj.w)}</div>
        <div class="quiz-sub-hint">${posShort ? `${window.LexiConfig.escapeHtml(posShort)} ` : ''}${window.LexiConfig.escapeHtml(wordObj.ph || '')}</div>
      </div>
    `;
    const el = $('quiz-audio-revealed');
    if (el) {
      el.onclick = () => window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
    }
  }

  /**
   * 8.0 Live Spelling Toggle:
   * Immediately converts remaining unanswered quiz items in the active session!
   */
  function applySpellingToggleRealtime(enabled) {
    if (!quizItems.length) return;
    let currentChanged = false;

    for (let i = quizIndex; i < quizItems.length; i++) {
      const item = quizItems[i];
      if (item.answered) continue;
      const wordObj = item.wordObj;

      if (!enabled && item.qType === 'spell') {
        const hasSentence = wordObj.en && wordObj.en.toLowerCase().includes(wordObj.w.toLowerCase());
        const altTypes = hasSentence ? ['en2cn', 'audio', 'cloze'] : ['en2cn', 'audio'];
        item.qType = altTypes[i % altTypes.length];
        item.choices = window.LexiConfig.shuffle([wordObj, ...pickDistractors(wordObj, 3)]);
        if (i === quizIndex) currentChanged = true;
      } else if (enabled && item.qType !== 'spell') {
        const canSpell = wordObj.w.length <= 12 && /^[a-zA-Z]+$/.test(wordObj.w);
        if (canSpell && i % 4 === 3) {
          item.qType = 'spell';
          item.choices = [];
          if (i === quizIndex) currentChanged = true;
        }
      }
    }

    if (currentChanged && $('view-quiz').classList.contains('active') && $('quiz-result').classList.contains('hidden')) {
      renderQuizQuestion();
    }
  }

  function revealOptionDetails(item) {
    const btns = Array.from($('quiz-options').querySelectorAll('.quiz-opt-btn'));
    btns.forEach((btn, idx) => {
      const choice = item.choices[idx];
      if (!choice || btn.querySelector('.quiz-opt-extra')) return;
      btn.insertAdjacentHTML('beforeend', renderOptionExtraHTML(choice, item.qType));
    });
  }

  function showQuizNextDock() {
    const isLast = quizIndex >= quizItems.length - 1;
    $('btn-quiz-next').textContent = isLast ? '查看战绩 →' : '下一题 →';
    $('quiz-next-wrap').classList.remove('hidden');
  }

  function maybeShowFirstSwipeTour() {
    const store = window.LexiStore;
    const state = store.getState();
    if (!state.guidesSeen.quizSwipe && window.LexiTour) {
      state.guidesSeen.quizSwipe = true;
      store.saveState();
      window.LexiTour.start([{
        target: 'btn-quiz-next',
        placement: 'top',
        text: '向左滑动进入下一题\n向右滑动返回上一题',
        buttonText: '知道了'
      }]);
    }
  }

  function renderQuizQuestion() {
    window.LexiSpeech.stop();
    const item = quizItems[quizIndex];
    if (!item) { finishQuiz(); return; }

    const { wordObj, qType } = item;
    const store = window.LexiStore;
    const state = store.getState();
    const s = state.settings;

    $('quiz-progress-pill').textContent = `${quizIndex + 1} / ${quizItems.length}`;
    $('quiz-bar-fill').style.width = `${Math.round(((quizIndex + (item.answered ? 1 : 0)) / quizItems.length) * 100)}%`;
    $('quiz-score-live').textContent = `答对 ${quizCorrectCount}`;

    const fb = $('quiz-feedback');
    fb.classList.remove('ok', 'bad');
    if (item.answered) {
      if (qType === 'spell') {
        fb.classList.remove('hidden');
        fb.classList.add(item.isCorrect ? 'ok' : 'bad');
        fb.textContent = item.isCorrect
          ? `✓ 拼写正确：${wordObj.w}`
          : `✕ 正确拼写：${wordObj.w} · 已收入生词本`;
      } else if (!item.isCorrect) {
        fb.classList.remove('hidden');
        fb.classList.add('bad');
        fb.textContent = '✕ 已自动收入生词本';
      } else {
        // Choice answered correctly -> options already show clean highlights & details, no duplicate bottom box!
        fb.classList.add('hidden');
      }
      showQuizNextDock();
    } else {
      fb.classList.add('hidden');
      $('quiz-next-wrap').classList.add('hidden');
    }

    const promptEl = $('quiz-prompt');
    const optionsEl = $('quiz-options');
    const spellWrap = $('quiz-spell-wrap');
    optionsEl.innerHTML = '';

    const typeLabels = { en2cn: '看英选汉', audio: '听音辨义', cloze: '例句填空选词', spell: '释义拼写回想' };
    $('quiz-type-badge').textContent = quizMode === 'spot' ? `随机抽测 · ${typeLabels[qType]}` : typeLabels[qType];

    if (qType === 'spell') {
      optionsEl.classList.add('hidden');
      spellWrap.classList.remove('hidden');
      const hintMask = wordObj.w[0] + ' _ '.repeat(Math.max(1, wordObj.w.length - 1));
      promptEl.innerHTML = `
        <div class="quiz-sentence">${window.LexiConfig.escapeHtml(window.LexiConfig.formatCleanMeaning(wordObj.cn))}</div>
        <div class="quiz-sub-hint">${window.LexiConfig.escapeHtml(wordObj.pos ? wordObj.pos + '.' : '')} ${window.LexiConfig.escapeHtml(wordObj.ph || '')} · 提示：<strong>${hintMask}</strong></div>
      `;
      const input = $('quiz-spell-input');
      const submitBtn = $('btn-spell-submit');
      input.value = item.typedText || '';
      input.disabled = item.answered;
      submitBtn.disabled = item.answered;
      if (!item.answered) {
        setTimeout(() => { input.focus(); input.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80);
      }
      return;
    }

    optionsEl.classList.remove('hidden');
    spellWrap.classList.add('hidden');

    if (qType === 'en2cn') {
      promptEl.innerHTML = `
        <div class="quiz-word-big">${window.LexiConfig.escapeHtml(wordObj.w)}</div>
        <div class="quiz-sub-hint">${window.LexiConfig.escapeHtml(wordObj.pos ? wordObj.pos + '.' : '')} ${window.LexiConfig.escapeHtml(wordObj.ph || '')} <button type="button" class="btn-text-sm" id="btn-quiz-replay">🔊 朗读</button></div>
      `;
      $('btn-quiz-replay').onclick = () => window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
      if (!item.answered && s.autoSpeak) window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
    } else if (qType === 'audio') {
      if (item.answered) {
        renderAudioRevealedPrompt(wordObj);
      } else {
        promptEl.innerHTML = `
          <button type="button" class="quiz-audio-big" id="btn-quiz-audio-play" title="点击重听">🔊</button>
          <div class="quiz-sub-hint">点击喇叭听发音，选出正确释义</div>
        `;
        $('btn-quiz-audio-play').onclick = () => window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
        window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
      }
    } else if (qType === 'cloze') {
      const masked = maskWordInSentence(window.LexiConfig.escapeHtml(wordObj.en), wordObj.w);
      const hasZh = Boolean(wordObj.zh && wordObj.zh.trim());
      promptEl.innerHTML = `
        <div class="quiz-sentence">${masked}</div>
        ${hasZh ? `
          <div class="quiz-cloze-cn-wrap">
            <button type="button" class="quiz-cloze-cn-btn${item.cnRevealed ? ' hidden' : ''}" id="btn-quiz-cloze-cn">中文释义</button>
            <div class="quiz-cloze-cn-text${item.cnRevealed ? '' : ' hidden'}" id="quiz-cloze-cn-text">${window.LexiConfig.escapeHtml(wordObj.zh)}</div>
          </div>
        ` : ''}
      `;
      if (hasZh) {
        const cnBtn = $('btn-quiz-cloze-cn');
        if (cnBtn) {
          cnBtn.onclick = () => {
            item.cnRevealed = true;
            cnBtn.classList.add('hidden');
            $('quiz-cloze-cn-text').classList.remove('hidden');
          };
        }
        // First-time Quiz Guide 3: Highlight "中文释义" button on first Cloze question
        if (!item.cnRevealed && !state.guidesSeen.quizClozeCn && window.LexiTour) {
          state.guidesSeen.quizClozeCn = true;
          store.saveState();
          window.LexiTour.start([{
            target: 'btn-quiz-cloze-cn',
            placement: 'bottom',
            text: '点击这里可查看句子中文释义',
            buttonText: '知道了'
          }]);
        }
      }
    }

    const keys = ['A', 'B', 'C', 'D'];
    item.choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-opt-btn';
      // 7.0 Cloze options: ONLY English word (NO phonetics!)
      const label = qType === 'cloze'
        ? choice.w
        : window.LexiConfig.formatCleanMeaning(choice.cn);
      btn.innerHTML = `<div class="quiz-opt-main"><span class="quiz-opt-key">${keys[idx]}</span><span>${window.LexiConfig.escapeHtml(label)}</span></div>`;
      btn.dataset.word = choice.w;

      if (item.answered) {
        btn.disabled = true;
        if (choice.w === wordObj.w) btn.classList.add('correct');
        else if (choice.w === item.selectedWord && !item.isCorrect) btn.classList.add('wrong');
        btn.insertAdjacentHTML('beforeend', renderOptionExtraHTML(choice, qType));
      } else {
        btn.onclick = () => handleQuizChoice(choice.w === wordObj.w, btn, choice.w);
      }
      optionsEl.appendChild(btn);
    });
  }

  function handleQuizChoice(isCorrect, clickedBtn, selectedWord) {
    const item = quizItems[quizIndex];
    if (!item || item.answered) return;

    item.answered = true;
    item.isCorrect = isCorrect;
    item.selectedWord = selectedWord;
    const { wordObj } = item;

    Array.from($('quiz-options').querySelectorAll('.quiz-opt-btn')).forEach(b => {
      b.disabled = true;
      if (b.dataset.word === wordObj.w) b.classList.add('correct');
    });

    // Reveal English POS + (word or CN) on ALL 4 options without duplicating CN meaning
    revealOptionDetails(item);

    // Audio question: replace top speaker with big English word + POS/phonetic (clickable to replay, NO speaker icon!)
    if (item.qType === 'audio') {
      renderAudioRevealedPrompt(wordObj);
    }

    const fb = $('quiz-feedback');
    fb.classList.remove('ok', 'bad');
    window.LexiStore.recordQuizOutcome(wordObj.w, isCorrect);

    if (isCorrect) {
      quizCorrectCount++;
      setCompanionFrog('quiz-companion-frog', 'happy');
      fb.classList.add('hidden');
    } else {
      if (clickedBtn) clickedBtn.classList.add('wrong');
      quizWrongWords.push(wordObj);
      setCompanionFrog('quiz-companion-frog', 'sad');
      fb.classList.remove('hidden');
      fb.classList.add('bad');
      fb.textContent = '✕ 已自动收入生词本';
    }

    $('quiz-score-live').textContent = `答对 ${quizCorrectCount}`;
    $('quiz-bar-fill').style.width = `${Math.round(((quizIndex + 1) / quizItems.length) * 100)}%`;
    showQuizNextDock();
    maybeShowFirstSwipeTour();
  }

  function handleSpellSubmit() {
    const item = quizItems[quizIndex];
    if (!item || item.answered) return;

    const raw = ($('quiz-spell-input').value || '').trim();
    if (!raw) return;

    const isCorrect = raw.toLowerCase() === item.wordObj.w.toLowerCase();
    item.answered = true;
    item.isCorrect = isCorrect;
    item.typedText = raw;

    $('quiz-spell-input').disabled = true;
    $('btn-spell-submit').disabled = true;
    window.LexiStore.recordQuizOutcome(item.wordObj.w, isCorrect);

    const fb = $('quiz-feedback');
    fb.classList.remove('hidden', 'ok', 'bad');
    if (isCorrect) {
      quizCorrectCount++;
      setCompanionFrog('quiz-companion-frog', 'happy');
      fb.classList.add('ok');
      fb.textContent = `✓ 拼写正确：${item.wordObj.w}`;
    } else {
      quizWrongWords.push(item.wordObj);
      setCompanionFrog('quiz-companion-frog', 'sad');
      fb.classList.add('bad');
      fb.textContent = `✕ 正确拼写：${item.wordObj.w} · 已收入生词本`;
    }

    $('quiz-score-live').textContent = `答对 ${quizCorrectCount}`;
    $('quiz-bar-fill').style.width = `${Math.round(((quizIndex + 1) / quizItems.length) * 100)}%`;
    showQuizNextDock();
    maybeShowFirstSwipeTour();
  }

  function advanceQuizNext() {
    const item = quizItems[quizIndex];
    if (!item) return;
    if (!item.answered) {
      window.LexiApp.toast('请先作答当前题目');
      return;
    }
    if (quizIndex < quizItems.length - 1) {
      quizIndex++;
      renderQuizQuestion();
    } else {
      finishQuiz();
    }
  }

  function goQuizPrev() {
    if (quizIndex <= 0) {
      window.LexiApp.toast('已经是第一道题啦');
      return;
    }
    quizIndex--;
    renderQuizQuestion();
  }

  function finishQuiz() {
    window.LexiSpeech.stop();
    $('quiz-stage').classList.add('hidden');
    $('quiz-result').classList.remove('hidden');
    $('quiz-bar-fill').style.width = '100%';

    const store = window.LexiStore;
    const total = Math.max(quizItems.length, 1);
    const acc = Math.round((quizCorrectCount / total) * 100);
    const wrongNames = quizWrongWords.map(x => x.w);

    const isCheckinMode = quizMode === 'daily' || quizMode === 'group';
    const checkedInToday = isCheckinMode
      ? store.completeQuizAndCheckin({ mode: quizMode, groupIdx: quizGroupIdx, accuracy: acc, wrongWords: wrongNames, totalTested: total })
      : false;

    const plan = store.getTodayPlan();
    const remainingToday = Math.max(0, plan.queue.length - plan.learned.length);

    if (quizMode === 'vocab') {
      $('quiz-result-title').textContent = acc >= 80 ? '生词巩固达标！' : '生词本已更新！';
      $('quiz-result-desc').textContent = '连对 2 次的生词已自动移出生词本。';
    } else if (quizMode === 'spot') {
      $('quiz-result-title').textContent = acc >= 80 ? '随机抽测高分！' : '随机抽测完成！';
      $('quiz-result-desc').textContent = quizWrongWords.length ? '答错的词已收入生词本，随时可巩固。' : '抽测全对，词汇掌握得很扎实！';
    } else if (quizMode === 'group' && remainingToday > 0) {
      $('quiz-result-title').textContent = `第 ${(quizGroupIdx ?? 0) + 1} 组快测完成！`;
      $('quiz-result-desc').textContent = `今天还剩 ${remainingToday} 个词待背，继续推进下一组吧！`;
    } else {
      $('quiz-result-title').textContent = acc >= 80 ? '太棒了，今日打卡达成！' : '今日小测完成！';
      $('quiz-result-desc').textContent = checkedInToday ? '已点亮今日打卡日历！可生成战绩卡或再来一组加餐。' : '复习巩固完成，继续保持！';
    }

    const nextGroupBtn = $('btn-quiz-next-group');
    const posterBtn = $('btn-open-poster-after-quiz');
    const extraBtn = $('btn-go-extra-after-quiz');

    if (quizMode === 'group' && remainingToday > 0) {
      const nextIdx = store.getNextUnfinishedGroupIndex();
      nextGroupBtn.classList.remove('hidden');
      nextGroupBtn.textContent = `继续第 ${nextIdx + 1} 组学习`;
      nextGroupBtn.onclick = () => { window.LexiApp.navigate('learn'); startLearnGroup(nextIdx); };
      posterBtn.classList.add('hidden');
      extraBtn.classList.add('hidden');
    } else {
      nextGroupBtn.classList.add('hidden');
      posterBtn.classList.toggle('hidden', !isCheckinMode);
      extraBtn.classList.toggle('hidden', !isCheckinMode);
    }

    const accSvg = store.getState().frogChallenge.equippedAccessory || 'none';
    $('quiz-result-frog').innerHTML = window.LexiFrog.renderFrogSVG({ mood: acc >= 70 ? 'happy' : 'wink', accessory: accSvg });

    $('res-acc').textContent = `${acc}%`;
    $('res-count').textContent = String(total);
    $('res-wrong').textContent = String(quizWrongWords.length);

    const weakEl = $('result-weak-list');
    if (quizWrongWords.length > 0) {
      weakEl.classList.remove('hidden');
      weakEl.innerHTML = `<strong>本次收入生词本：</strong><br>` +
        quizWrongWords.map(w => `• <strong>${window.LexiConfig.escapeHtml(w.w)}</strong>：${window.LexiConfig.escapeHtml(window.LexiConfig.shortenMeaning(w.cn))}`).join('<br>');
    } else {
      weakEl.classList.add('hidden');
    }

    window.LexiApp.refreshHome();
  }

  /* ========================================================================
     4. TOUCH SWIPE GESTURES (Learn & Quiz) & EVENT BINDINGS
     ======================================================================== */
  function bindLearnSwipeGestures() {
    const area = $('learn-card-area');
    const card = $('flashcard');
    let startX = 0, startY = 0, deltaX = 0, tracking = false;

    area.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      deltaX = 0;
      tracking = true;
    }, { passive: true });

    area.addEventListener('touchmove', (e) => {
      if (!tracking || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(deltaX) < 12) {
        tracking = false;
        return;
      }
      deltaX = dx;
      const showingBack = isShowingBackFace();
      const clamped = (!showingBack && dx < 0)
        ? Math.max(-24, dx * 0.22)
        : Math.max(-68, Math.min(68, dx * 0.45));
      const baseRot = showingBack ? 'rotateY(180deg)' : '';
      card.style.transition = 'none';
      card.style.transform = `${baseRot} translateX(${showingBack ? -clamped : clamped}px)`;
    }, { passive: true });

    area.addEventListener('touchend', () => {
      if (!tracking) return;
      tracking = false;
      card.style.transition = '';
      card.style.transform = '';

      if (wordDetailMode) {
        if (deltaX < -52) goDetailNext();
        else if (deltaX > 52) goDetailPrev();
        return;
      }

      if (deltaX < -52) commitAndNextWord();
      else if (deltaX > 52) goPreviousWord();
    });
  }

  function bindQuizSwipeGestures() {
    const stage = $('quiz-stage');
    let startX = 0, startY = 0, deltaX = 0, tracking = false;

    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      deltaX = 0;
      tracking = true;
    }, { passive: true });

    stage.addEventListener('touchmove', (e) => {
      if (!tracking || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(deltaX) < 12) {
        tracking = false;
        return;
      }
      deltaX = dx;
    }, { passive: true });

    stage.addEventListener('touchend', () => {
      if (!tracking) return;
      tracking = false;
      if (deltaX < -52) advanceQuizNext();
      else if (deltaX > 52) goQuizPrev();
    });
  }

  function bindLearnEvents() {
    bindLearnSwipeGestures();
    bindQuizSwipeGestures();

    // Dynamic back button: returns to vocab/browse/today in detail mode, or home in learn mode
    $('btn-learn-back').addEventListener('click', () => {
      const target = wordDetailMode ? detailReturnView : 'home';
      wordDetailMode = false;
      window.LexiApp.navigate(target);
    });

    [$('btn-play-word-front'), $('btn-play-word-back'), $('hit-word-front'), $('hit-word-back')].forEach(el => {
      el.addEventListener('click', (e) => { e.stopPropagation(); speakCurrentWord(); });
    });
    [$('hit-sent-front'), $('hit-sent-back')].forEach(el => {
      el.addEventListener('click', (e) => { e.stopPropagation(); speakCurrentSentence(); });
    });

    [$('btn-trash-word-front'), $('btn-trash-word-back')].forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); handleTrashCurrentWord(); });
    });

    [$('btn-star-word'), $('btn-star-word-back')].forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wordObj = getDisplayedWordObj();
        if (!wordObj) return;
        const inVocab = window.LexiStore.toggleVocabStar(wordObj.w);
        [$('btn-star-word'), $('btn-star-word-back')].forEach(b => {
          b.textContent = inVocab ? '★' : '☆';
          b.classList.toggle('starred', inVocab);
        });
        window.LexiApp.toast(inVocab ? `已将「${wordObj.w}」加入生词本` : `已从生词本移除「${wordObj.w}」`);
        window.LexiApp.refreshHome();
      });
    });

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

    document.querySelectorAll('.mastery-btn').forEach(btn => {
      btn.addEventListener('click', () => handleGradeChoice(btn.dataset.grade));
    });

    $('btn-next-word').addEventListener('click', commitAndNextWord);

    $('btn-gd-home').addEventListener('click', () => {
      $('modal-group-done').classList.add('hidden');
      window.LexiApp.navigate('home');
    });

    $('btn-dismiss-swipe-lock').addEventListener('click', () => {
      $('modal-swipe-lock').classList.add('hidden');
    });

    // Quiz bindings (8.0: Live realtime spelling toggle!)
    $('toggle-quiz-spell').addEventListener('change', (e) => {
      const enabled = e.target.checked;
      window.LexiStore.getState().settings.includeSpelling = enabled;
      window.LexiStore.saveState();
      applySpellingToggleRealtime(enabled);
    });
    $('btn-spell-submit').addEventListener('click', handleSpellSubmit);
    $('quiz-spell-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') handleSpellSubmit(); });
    $('btn-quiz-next').addEventListener('click', advanceQuizNext);
    $('btn-open-poster-after-quiz').addEventListener('click', () => window.LexiPoster.openPosterModal());
    $('btn-go-extra-after-quiz').addEventListener('click', () => window.LexiApp.startExtraGroup());

    // PC Keyboard Flow (Learn & Quiz)
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (window.LexiTour && window.LexiTour.isActive()) return;

      if ($('view-learn').classList.contains('active')) {
        if (!$('modal-group-done').classList.contains('hidden')) return;
        if (!$('modal-swipe-lock').classList.contains('hidden')) {
          if (e.key === 'Enter' || e.key === 'Escape') $('modal-swipe-lock').classList.add('hidden');
          return;
        }
        if (wordDetailMode) {
          if (e.key === 'ArrowRight') goDetailNext();
          else if (e.key === 'ArrowLeft') goDetailPrev();
          else if (e.key.toLowerCase() === 'r') speakCurrentWord();
          return;
        }
        if (!isShowingBackFace()) {
          if (e.key === '1') handleGradeChoice('forgot');
          else if (e.key === '2') handleGradeChoice('vague');
          else if (e.key === '3') handleGradeChoice('known');
        } else {
          if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); commitAndNextWord(); }
        }
        if (e.key === 'ArrowRight') commitAndNextWord();
        else if (e.key === 'ArrowLeft') goPreviousWord();
        else if (e.key.toLowerCase() === 'r') speakCurrentWord();
        return;
      }

      if ($('view-quiz').classList.contains('active') && !$('quiz-stage').classList.contains('hidden')) {
        if (e.key === 'ArrowRight' || (e.key === 'Enter' && quizItems[quizIndex]?.answered)) {
          e.preventDefault();
          advanceQuizNext();
        } else if (e.key === 'ArrowLeft') {
          goQuizPrev();
        }
      }
    });
  }

  window.LexiLearn = {
    bindLearnEvents,
    startLearnGroup,
    openWordDetail,
    startQuizSession
  };
})();

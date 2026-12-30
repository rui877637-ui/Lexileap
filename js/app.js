/* ==========================================================================
   LexiLeap 5.0 Main Application Controller
   ========================================================================== */
(function () {
  let currentView = 'home';
  let browseFilter = 'all'; // all | vocab | reviewing | mastered
  let browseQuery = '';
  let browseLimit = 60;
  let deferredInstallPrompt = null;
  let pendingRemoveWord = null;
  let obDraft = { book: 'cet4', goal: 20, group: 10, order: 'shuffle', quiz: 'group' };

  function $(id) { return document.getElementById(id); }
  function isMobileViewport() { return window.innerWidth < 768; }

  function toast(msg, { actionText = null, onAction = null, duration = 2600 } = {}) {
    const container = $('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';

    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);

    if (actionText && typeof onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-undo-btn';
      btn.textContent = actionText;
      btn.onclick = () => { onAction(); el.remove(); };
      el.appendChild(btn);
      duration = 3800;
    }

    container.appendChild(el);
    setTimeout(() => {
      if (!el.isConnected) return;
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.22s ease';
      setTimeout(() => el.remove(), 240);
    }, duration);
  }

  /* ========================================================================
     APPEARANCE (Day / Night)
     ======================================================================== */
  function applyTheme() {
    const mode = window.LexiStore.getState().settings.themeMode === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    const metaTheme = $('meta-theme-color');
    if (metaTheme) metaTheme.setAttribute('content', mode === 'dark' ? '#0b1319' : '#10b981');
    document.querySelectorAll('.theme-opt').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.themeMode === mode);
    });
  }

  /* ========================================================================
     NAVIGATION & VIEWPORT LOCKS
     ======================================================================== */
  function syncViewportLocks() {
    const mobile = isMobileViewport();
    document.body.classList.toggle('mobile-home-locked', currentView === 'home' && mobile);
    document.body.classList.toggle('learn-fullscreen', currentView === 'learn' && mobile);
  }

  function navigate(viewName) {
    if (currentView === 'frog' && viewName !== 'frog') {
      window.LexiFrogGame.stopGame();
    }
    if (window.LexiSpeech && typeof window.LexiSpeech.stop === 'function') {
      window.LexiSpeech.stop();
    }
    if (window.LexiTour && typeof window.LexiTour.cancelAll === 'function') {
      window.LexiTour.cancelAll();
    }
    currentView = viewName;

    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const target = $(`view-${viewName}`);
    if (target) target.classList.add('active');

    const immersive = viewName === 'learn' || viewName === 'quiz';
    document.body.classList.toggle('immersive-mode', immersive);
    syncViewportLocks();

    document.querySelectorAll('.tab-item').forEach(t => {
      t.classList.toggle('active', t.dataset.tab === viewName);
    });

    window.scrollTo({ top: 0, behavior: 'instant' });

    if (viewName === 'home') refreshHome();
    else if (viewName === 'today') renderTodayList();
    else if (viewName === 'vocab') renderVocabList();
    else if (viewName === 'browse') renderBrowseList(true);
    else if (viewName === 'frog') window.LexiFrogGame.renderLobby();
  }

  function startExtraGroup() {
    const res = window.LexiStore.appendExtraGroup();
    if (res.addedCount <= 0) {
      toast('当前词库已全部学完，太厉害了！🎉');
      return;
    }
    toast(`已追加一组 ${res.addedCount} 个新词，继续加油！`);
    navigate('learn');
    window.LexiLearn.startLearnGroup(res.newGroupIdx);
  }

  /* ========================================================================
     LEXICON LOADING
     ======================================================================== */
  async function loadActiveBook(bookId) {
    const store = window.LexiStore;
    const meta = window.LexiConfig.BOOKS[bookId];
    if (!meta) return;

    $('lexicon-loading').classList.remove('hidden');
    $('loading-text').textContent = `正在加载 ${meta.name}...`;

    try {
      await store.ensureLexiconLoaded(bookId);
      store.getState().activeBook = bookId;
      store.touchActiveDate(bookId);
      store.saveState();
      renderBookDropdown();
      refreshHome();
    } catch (err) {
      toast('词库加载失败，请检查网络连接');
      console.error(err);
    } finally {
      $('lexicon-loading').classList.add('hidden');
    }
  }

  function renderBookDropdown() {
    const store = window.LexiStore;
    const activeId = store.getState().activeBook;
    const dropdown = $('book-dropdown');
    dropdown.innerHTML = '';

    Object.values(window.LexiConfig.BOOKS).forEach(book => {
      const stats = store.getBookMasteryStats(book.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `book-option${book.id === activeId ? ' active' : ''}`;
      btn.innerHTML = `
        <span class="book-opt-left">
          <span class="book-opt-dot"></span>
          <span>
            <div class="book-opt-name">${book.name}</div>
            <div class="book-opt-meta">${book.count.toLocaleString()} 词</div>
          </span>
        </span>
        <span class="book-opt-pct">已学 ${stats.pct}%</span>
      `;
      btn.onclick = () => {
        dropdown.classList.add('hidden');
        $('btn-book-toggle').setAttribute('aria-expanded', 'false');
        if (book.id !== activeId) {
          loadActiveBook(book.id).then(() => {
            toast(`已切换至「${book.name}」`);
            if (currentView !== 'home') navigate(currentView);
          });
        }
      };
      dropdown.appendChild(btn);
    });
  }

  /* ========================================================================
     ONBOARDING
     ======================================================================== */
  function syncOnboardingUI() {
    document.querySelectorAll('[data-ob-book]').forEach(b => b.classList.toggle('active', b.dataset.obBook === obDraft.book));
    document.querySelectorAll('[data-ob-goal]').forEach(b => b.classList.toggle('active', Number(b.dataset.obGoal) === obDraft.goal));
    if (obDraft.goal === 10) obDraft.group = 10;
    document.querySelectorAll('[data-ob-group]').forEach(b => {
      const val = Number(b.dataset.obGroup);
      b.disabled = obDraft.goal === 10 && val > 10;
      b.classList.toggle('active', val === obDraft.group);
    });
    document.querySelectorAll('[data-ob-order]').forEach(b => b.classList.toggle('active', b.dataset.obOrder === obDraft.order));
    document.querySelectorAll('[data-ob-quiz]').forEach(b => b.classList.toggle('active', b.dataset.obQuiz === obDraft.quiz));
  }

  function openOnboardingModal() {
    const state = window.LexiStore.getState();
    obDraft = {
      book: state.activeBook || 'cet4',
      goal: state.settings.dailyGoal || 20,
      group: state.settings.groupSize || 10,
      order: state.settings.shuffleOrder ? 'shuffle' : 'seq',
      quiz: state.settings.quizMode || 'group'
    };
    $('onboarding-frog-svg').innerHTML = window.LexiFrog.renderFrogSVG({ mood: 'happy', accessory: 'none' });
    syncOnboardingUI();
    $('modal-onboarding').classList.remove('hidden');
  }

  /* ========================================================================
     HOME RENDERING (5.0 Unlimited Goal + "已完成今日目标" + "再来一组")
     ======================================================================== */
  function refreshHome() {
    const store = window.LexiStore;
    const state = store.getState();
    const bookId = state.activeBook;
    const bookMeta = window.LexiConfig.BOOKS[bookId];
    const plan = store.getTodayPlan(bookId);
    const groups = store.getTodayGroups(bookId);
    const stats = store.getBookMasteryStats(bookId);
    const studyDays = store.getBookStudyDays(bookId);
    const streak = store.getCheckinStreak();
    const vocabList = store.getVocabWords(bookId);
    const fc = state.frogChallenge;

    $('current-book-name').textContent = bookMeta.shortName;
    $('current-day-tag').textContent = `第 ${studyDays} 天`;
    $('streak-count').textContent = String(streak);
    $('header-frog-mini').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: 'idle',
      accessory: fc.equippedAccessory || 'none',
      mini: true
    });

    $('hero-day-pill').textContent = `第 ${studyDays} 天`;

    const totalToday = plan.queue.length;
    const doneToday = plan.learned.length;
    const remaining = Math.max(0, totalToday - doneToday);

    // Headline & 4-State Primary CTA (including "已完成今日目标" -> "再来一组")
    const ctaBtn = $('btn-start-learn');
    const posterHomeBtn = $('btn-open-poster-home');

    if (remaining > 0) {
      $('hero-headline').innerHTML = `今日剩余：<span class="accent-num">${remaining}</span> 词`;
      ctaBtn.textContent = doneToday > 0 ? '继续学习' : '开始学习';
      posterHomeBtn.classList.toggle('hidden', !plan.quizDone);
    } else if (!plan.quizDone && totalToday > 0) {
      $('hero-headline').innerHTML = `已完成今日目标 <span class="accent-num">✓</span>`;
      ctaBtn.textContent = '开始小测';
      posterHomeBtn.classList.add('hidden');
    } else {
      $('hero-headline').innerHTML = `已完成今日目标 <span class="accent-num">✓</span>`;
      ctaBtn.textContent = '再来一组';
      posterHomeBtn.classList.remove('hidden');
    }

    $('hero-new-count').textContent = String(plan.newCount);
    $('hero-review-count').textContent = String(plan.reviewCount);
    $('hero-group-rule').textContent = `${store.getEffectiveGroupSize()} 词/组`;

    const nextUnfinished = store.getNextUnfinishedGroupIndex(bookId);
    const pctToday = totalToday ? Math.min(100, Math.round((doneToday / totalToday) * 100)) : 0;
    $('hero-progress-ratio').textContent = `${doneToday} / ${totalToday} 词`;
    $('study-progress-fill').style.width = `${pctToday}%`;
    $('group-progress-badge').textContent = groups.length <= 1
      ? '共 1 组'
      : (remaining === 0 ? `共 ${groups.length} 组 · 已完成` : `第 ${nextUnfinished + 1} / ${groups.length} 组`);

    const ticksWrap = $('study-progress-ticks');
    ticksWrap.innerHTML = '';
    if (groups.length > 1 && totalToday > 0) {
      let acc = 0;
      for (let i = 0; i < groups.length - 1; i++) {
        acc += groups[i].total;
        const tick = document.createElement('span');
        tick.className = 'progress-tick';
        tick.style.left = `${(acc / totalToday) * 100}%`;
        ticksWrap.appendChild(tick);
      }
    }

    $('hero-total-stats').textContent = `已学 ${stats.learned} / ${bookMeta.count.toLocaleString()} 词`;

    // PC Utility Cards ("生词本" & "词库")
    $('quick-vocab-sub').textContent = `${vocabList.length} 个待巩固`;
    const vPreview = $('home-vocab-preview');
    if (vocabList.length > 0) {
      vPreview.innerHTML = vocabList.slice(0, 3).map(m =>
        `<span class="preview-pill wrong-preview">${window.LexiConfig.escapeHtml(m.w)}</span>`
      ).join('') + (vocabList.length > 3 ? `<span class="preview-pill">+${vocabList.length - 3}</span>` : '');
    } else {
      vPreview.innerHTML = `<span class="preview-empty">暂无生词</span>`;
    }

    $('quick-browse-sub').textContent = `${bookMeta.count.toLocaleString()} 词`;
    $('home-reviewing-count').textContent = `复习中 ${stats.reviewing}`;
    $('home-mastered-count').textContent = `已掌握 ${stats.mastered}`;

    // PC Pond Spotlight
    $('home-mascot-svg').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: plan.quizDone ? 'happy' : 'idle',
      accessory: fc.equippedAccessory || 'none'
    });
    $('calendar-challenge-streak').textContent = `小蛙连胜 ${fc.streak || 0} 天`;
    const remainAttempts = store.getFrogRemainingAttempts();
    $('quick-frog-sub').textContent = `6秒/题 · 15词 · 今日剩余 ${remainAttempts}/3 次`;
    $('card-frog-challenge').textContent = remainAttempts > 0 ? '开始今日挑战' : '查看挑战记录';

    renderWeekStrip();
    renderHeatmap();

    // Mobile Tab Badges
    const todayKey = window.LexiConfig.getDateKey(0);
    const wonToday = fc.lastWonDate === todayKey;
    $('tab-frog-dot').classList.toggle('hidden', wonToday || remainAttempts === 0);
    const vBadge = $('tab-vocab-badge');
    vBadge.classList.toggle('hidden', vocabList.length === 0);
    vBadge.textContent = vocabList.length > 99 ? '99+' : String(vocabList.length);
  }

  function renderWeekStrip() {
    const checkins = window.LexiStore.getState().checkins || {};
    const grid = $('week-grid');
    grid.innerHTML = '';
    const today = new Date();
    const dow = today.getDay();
    const mondayOffset = dow === 0 ? -6 : 1 - dow;
    const labels = ['一', '二', '三', '四', '五', '六', '日'];
    const todayKey = window.LexiConfig.getDateKey(0);

    for (let i = 0; i < 7; i++) {
      const offset = mondayOffset + i;
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() + offset);
      const dk = window.LexiConfig.getDateKey(offset);
      const checked = Boolean(checkins[dk]);
      const isToday = dk === todayKey;

      const cell = document.createElement('div');
      cell.className = `day-cell${isToday ? ' today' : ''}${checked ? ' checked' : ''}`;
      cell.innerHTML = `
        <span class="day-wk">${labels[i]}</span>
        <span class="day-mark">${checked ? '✓' : (isToday ? '' : '—')}</span>
        <span class="day-date">${d.getMonth() + 1}/${d.getDate()}</span>
      `;
      grid.appendChild(cell);
    }
  }

  function renderHeatmapInto(gridEl, summaryEl) {
    const checkins = window.LexiStore.getState().checkins || {};
    gridEl.innerHTML = '';
    let activeDays = 0;
    for (let offset = -34; offset <= 0; offset++) {
      const dk = window.LexiConfig.getDateKey(offset);
      const item = checkins[dk];
      const count = item ? (item.count || 10) : 0;
      if (count > 0) activeDays++;
      const level = count === 0 ? 'l0' : (count < 15 ? 'l1' : (count < 30 ? 'l2' : (count < 60 ? 'l3' : 'l4')));
      const div = document.createElement('div');
      div.className = `hm-cell ${level}`;
      div.title = `${dk}：${count ? `学习 ${count} 词 · 正确率 ${item.acc || 100}%` : '未打卡'}`;
      div.textContent = String(Number(dk.slice(8, 10)));
      gridEl.appendChild(div);
    }
    if (summaryEl) summaryEl.textContent = `近 35 天累计打卡 ${activeDays} 天`;
  }

  function renderHeatmap() {
    renderHeatmapInto($('heatmap-grid'), $('heatmap-summary-pill'));
    renderHeatmapInto($('mobile-heatmap-grid'), $('mobile-heatmap-summary'));
  }

  /* ========================================================================
     WORD CARDS (Clean Deduplicated Meanings + Unified 3-Line Layout)
     ======================================================================== */
  function openConfirmRemoveModal(wordStr) {
    pendingRemoveWord = wordStr;
    $('confirm-remove-desc').textContent = `确认将「${wordStr}」移出生词本吗？`;
    $('modal-confirm-remove').classList.remove('hidden');
  }

  function createWordRowEl(wordObj, { showVocabRemove = false, showMasteredRestore = false, tagText = '', isWarnTag = false, returnView = 'browse', wordList = null, wordIndex = 0 } = {}) {
    const store = window.LexiStore;
    const rec = store.getBookState().words[wordObj.w] || {};
    const s = store.getState().settings;
    const cleanCn = window.LexiConfig.formatCleanMeaning(wordObj.cn);

    const row = document.createElement('div');
    row.className = 'word-row-card clickable-row';
    row.innerHTML = `
      <div class="word-row-main">
        <div class="word-row-top">
          <span class="word-row-w">${window.LexiConfig.escapeHtml(wordObj.w)}</span>
          <span class="word-row-ph">${window.LexiConfig.escapeHtml(wordObj.ph || '')}</span>
        </div>
        ${tagText ? `<div class="word-row-tag-line"><span class="word-row-tag${isWarnTag ? ' wrong-tag' : ''}">${window.LexiConfig.escapeHtml(tagText)}</span></div>` : ''}
        <div class="word-row-cn">${window.LexiConfig.escapeHtml((wordObj.pos ? wordObj.pos + '. ' : '') + cleanCn)}</div>
      </div>
      <div class="word-row-actions">
        <button type="button" class="mini-icon-btn btn-row-speak" title="朗读">🔊</button>
        ${!showMasteredRestore && !showVocabRemove ? `<button type="button" class="mini-icon-btn btn-row-star${rec.inVocab ? ' starred' : ''}" title="加入/移出生词本">${rec.inVocab ? '★' : '☆'}</button>` : ''}
        ${showVocabRemove ? `<button type="button" class="btn-row-remove-box btn-row-remove">移出</button>` : ''}
        ${showMasteredRestore ? `<button type="button" class="btn-ghost-sm btn-row-restore">恢复</button>` : ''}
      </div>
    `;

    // Clicking anywhere on the white card opens Word Detail Card (with full list context for swiping!)
    row.addEventListener('click', (e) => {
      if (e.target.closest('.word-row-actions')) return;
      navigate('learn');
      window.LexiLearn.openWordDetail(wordList || [wordObj], wordIndex, returnView);
    });

    row.querySelector('.btn-row-speak').onclick = (e) => {
      e.stopPropagation();
      window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
    };
    const starBtn = row.querySelector('.btn-row-star');
    if (starBtn) {
      starBtn.onclick = (e) => {
        e.stopPropagation();
        const inVocab = store.toggleVocabStar(wordObj.w);
        starBtn.textContent = inVocab ? '★' : '☆';
        starBtn.classList.toggle('starred', inVocab);
        toast(inVocab ? `已加入生词本「${wordObj.w}」` : `已移出生词本「${wordObj.w}」`);
        if (currentView === 'browse' && browseFilter === 'vocab') renderBrowseList(false);
        refreshHome();
      };
    }
    if (showVocabRemove) {
      row.querySelector('.btn-row-remove').onclick = (e) => {
        e.stopPropagation();
        openConfirmRemoveModal(wordObj.w);
      };
    }
    if (showMasteredRestore) {
      row.querySelector('.btn-row-restore').onclick = (e) => {
        e.stopPropagation();
        store.restoreTrashedWord(wordObj.w);
        toast(`「${wordObj.w}」已恢复学习`);
        renderBrowseList(false);
        refreshHome();
      };
    }
    return row;
  }

  function renderTodayList() {
    const store = window.LexiStore;
    const plan = store.getTodayPlan();
    const bState = store.getBookState();
    const listEl = $('today-word-list');
    listEl.innerHTML = '';

    $('today-summary-bar').innerHTML = `
      <span>今日共 <strong>${plan.queue.length}</strong> 词（新词 ${plan.newCount} · 复习 ${plan.reviewCount}）</span>
      <span>已过关 <strong>${plan.learned.length}</strong> / ${plan.queue.length}</span>
    `;

    const todayObjs = plan.queue.map(w => store.findWordObj(w)).filter(Boolean);
    todayObjs.forEach((obj, idx) => {
      const rec = bState.words[obj.w];
      const tag = rec?.trashed ? '已掌握' : (plan.learned.includes(obj.w) ? '已过关' : '待学习');
      listEl.appendChild(createWordRowEl(obj, { tagText: tag, returnView: 'today', wordList: todayObjs, wordIndex: idx }));
    });
  }

  function renderVocabList() {
    const list = window.LexiStore.getVocabWords();
    const listEl = $('vocab-word-list');
    listEl.innerHTML = '';
    $('btn-vocab-drill').disabled = list.length === 0;

    if (!list.length) {
      listEl.innerHTML = `<div class="glass-card empty-state"><div class="empty-emoji">✨</div><div>生词本目前为空</div></div>`;
      return;
    }

    list.forEach((item, idx) => {
      const wrongs = item.rec.wrongs || 0;
      const tag = wrongs > 0 ? `答错 ${wrongs} 次 · 连对 ${item.rec.vocabStreak || 0}/2` : '待复习巩固';
      listEl.appendChild(createWordRowEl(item, { showVocabRemove: true, tagText: tag, isWarnTag: wrongs > 0, returnView: 'vocab', wordList: list, wordIndex: idx }));
    });
  }

  function renderBrowseList(resetLimit = false) {
    if (resetLimit) browseLimit = 60;
    const store = window.LexiStore;
    const bState = store.getBookState();
    const all = store.getAllWordsForBook();
    const q = browseQuery.trim().toLowerCase();

    const filtered = all.filter(item => {
      const rec = bState.words[item.w];
      if (browseFilter === 'vocab' && !(rec?.inVocab && !rec?.trashed)) return false;
      if (browseFilter === 'reviewing' && !(rec?.learnedDate && !rec?.inVocab && !rec?.trashed)) return false;
      if (browseFilter === 'mastered' && !rec?.trashed) return false;
      if (q) return item.w.toLowerCase().includes(q) || (item.cn && item.cn.toLowerCase().includes(q));
      return true;
    });

    $('browse-meta').textContent = `匹配 ${filtered.length.toLocaleString()} / ${all.length.toLocaleString()} 词`;
    const listEl = $('browse-word-list');
    listEl.innerHTML = '';

    const slice = filtered.slice(0, browseLimit);
    if (!slice.length) {
      listEl.innerHTML = `<div class="glass-card empty-state"><div class="empty-emoji">🔍</div><div>未找到匹配单词</div></div>`;
    } else {
      slice.forEach((item, idx) => {
        const rec = bState.words[item.w];
        let tag = '';
        if (rec?.trashed) tag = '已掌握';
        else if (rec?.inVocab) tag = '⭐ 生词本';
        else if (rec?.learnedDate) tag = `复习中 · ${rec.interval || 3}天周期`;
        listEl.appendChild(createWordRowEl(item, {
          tagText: tag,
          isWarnTag: Boolean(rec?.inVocab),
          showMasteredRestore: Boolean(rec?.trashed),
          returnView: 'browse',
          wordList: filtered,
          wordIndex: idx
        }));
      });
    }

    $('btn-browse-more').classList.toggle('hidden', filtered.length <= browseLimit);
  }

  /* ========================================================================
     RULES & INSTALL GUIDE MODALS
     ======================================================================== */
  function openRulesModal(type) {
    const titleEl = $('rules-modal-title');
    const bodyEl = $('rules-modal-body');

    if (type === 'study') {
      titleEl.textContent = '📖 记忆与巩固规则';
      bodyEl.innerHTML = `
        <ul>
          <li><strong>主动回忆翻卡</strong>：正面点击「不认识 / 有印象 / 认识」后才翻转展示释义与同根词扩展。</li>
          <li><strong>组内反复强化</strong>：选「不认识」组内再现 2 次，选「有印象」再现 1 次，全员选到「认识」即过关。</li>
          <li><strong>跨天艾宾浩斯递增</strong>：首见不认识/有印象 → 1 天后复习并收入生词本；首见认识 → 3 天后复习；后续按 <code>3→7→15→30天→已掌握</code> 递增。</li>
          <li><strong>无限加餐</strong>：完成今日目标后点击「再来一组」，可不设上限继续背新词。</li>
        </ul>
      `;
    } else if (type === 'vocab') {
      titleEl.textContent = '⭐ 生词本规则';
      bodyEl.innerHTML = `
        <ul>
          <li><strong>统一收纳</strong>：背词选「不认识」「有印象」、点亮星标 ★、或小测/随机抽测/小蛙挑战答错的词，均统一收入生词本。</li>
          <li><strong>自动移出</strong>：后续复习直接选「认识」、测验连对 2 次、取消星标或点移出，即可离开生词本。</li>
        </ul>
      `;
    } else {
      titleEl.textContent = '🐸 小蛙跳荷叶玩法';
      bodyEl.innerHTML = `
        <ul>
          <li>每轮 <strong>15 词</strong>（优先从生词本抽词，不足再从当前词库补足），每题 <strong>6 秒</strong>，初始 <strong>3 颗生命点</strong>。</li>
          <li>每天 <strong>3 次</strong>挑战机会；生命耗尽每天可分享好友复活 1 次（恢复 2 颗生命点，3-2-1 继续）。</li>
          <li>连胜 <strong>3 / 7 / 14 / 21 / 30 / 60 天</strong>依次解锁：小嫩芽、学士帽、金丝眼镜、荷叶伞、领结、小皇冠。</li>
        </ul>
      `;
    }
    $('modal-rules').classList.remove('hidden');
  }

  function openInstallGuideModal() {
    const ua = navigator.userAgent || '';
    const isWeChat = /MicroMessenger/i.test(ua);
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const isAndroid = /Android/i.test(ua);
    const body = $('install-guide-body');
    const nativeBtn = $('btn-native-install');

    if (deferredInstallPrompt) {
      nativeBtn.classList.remove('hidden');
      body.innerHTML = `<span class="install-env-badge">支持一键安装</span><p>点击下方按钮即可直接安装到桌面，像独立 App 一样打开。</p>`;
    } else if (isWeChat && isIOS) {
      nativeBtn.classList.add('hidden');
      body.innerHTML = `<span class="install-env-badge">微信 · iPhone</span><ol><li>点右上角 <strong>···</strong> → 选择<strong>「在默认浏览器（Safari）打开」</strong>；</li><li>点 Safari 底部中间的 <strong>分享图标（方框带向上箭头）</strong>；</li><li>下滑点<strong>「添加到主屏幕」</strong>即可生成桌面小蛙图标。</li></ol>`;
    } else if (isIOS) {
      nativeBtn.classList.add('hidden');
      body.innerHTML = `<span class="install-env-badge">iPhone / iPad (Safari)</span><ol><li>点 Safari 底部中间的 <strong>分享图标（方框带向上箭头）</strong>；</li><li>下滑点<strong>「添加到主屏幕」</strong> → 点右上角「添加」即可。</li></ol>`;
    } else if (isWeChat || isAndroid) {
      nativeBtn.classList.add('hidden');
      body.innerHTML = `<span class="install-env-badge">安卓手机</span><ol><li>如在微信内，先点右上角 <strong>···</strong> 选「在浏览器打开」；</li><li>在浏览器菜单 <strong>⋮</strong> 中选<strong>「添加到主屏幕 / 安装应用」</strong>。</li></ol>`;
    } else {
      nativeBtn.classList.add('hidden');
      body.innerHTML = `<span class="install-env-badge">电脑端 (Chrome / Edge)</span><ol><li>点击浏览器地址栏右侧的<strong>「安装应用」图标</strong>即可固定到桌面与任务栏。</li></ol>`;
    }
    $('modal-install').classList.remove('hidden');
  }

  /* ========================================================================
     WARDROBE & SETTINGS
     ======================================================================== */
  function openWardrobeModal() {
    const store = window.LexiStore;
    const fc = store.getState().frogChallenge;
    const maxDays = Math.max(fc.streak || 0, fc.bestStreak || 0);

    $('wardrobe-frog-stage').innerHTML = window.LexiFrog.renderFrogSVG({ mood: 'happy', accessory: fc.equippedAccessory || 'none' });
    $('wardrobe-current-title').textContent = store.getHighestTitle();
    $('wardrobe-progress-text').textContent = `当前连胜 ${fc.streak || 0} 天 · 最高 ${maxDays} 天`;

    const grid = $('wardrobe-milestone-grid');
    grid.innerHTML = '';
    window.LexiConfig.MILESTONES.forEach(m => {
      const unlocked = maxDays >= m.days;
      const equipped = (fc.equippedAccessory || 'none') === m.id;
      const row = document.createElement('div');
      row.className = `milestone-item${equipped ? ' equipped' : ''}${unlocked ? '' : ' locked'}`;
      row.innerHTML = `
        <div class="ms-item-left">
          <span class="ms-item-emoji">${m.emoji}</span>
          <div>
            <div class="ms-item-name">${m.days > 0 ? `${m.days}天 · ` : ''}${m.accessoryName}</div>
            <div class="ms-item-desc">${m.desc}</div>
          </div>
        </div>
        <button type="button" class="${equipped ? 'btn-primary-sm' : 'btn-secondary-sm'}">${unlocked ? (equipped ? '穿戴中' : '穿戴') : `🔒 ${m.days}天`}</button>
      `;
      row.querySelector('button').onclick = () => {
        if (!unlocked) { toast(`小蛙连胜 ${m.days} 天解锁「${m.accessoryName}」`); return; }
        fc.equippedAccessory = m.id;
        store.saveState();
        openWardrobeModal();
        refreshHome();
        if (currentView === 'frog') window.LexiFrogGame.renderLobby();
        toast(`已换上「${m.accessoryName}」`);
      };
      grid.appendChild(row);
    });
    $('modal-wardrobe').classList.remove('hidden');
  }

  function openSettingsModal() {
    const s = window.LexiStore.getState().settings;
    $('set-daily-goal').value = String(s.dailyGoal || 20);
    $('set-group-size').value = String(s.groupSize || 10);
    $('set-order-mode').value = s.shuffleOrder ? 'shuffle' : 'seq';
    $('set-quiz-mode').value = s.quizMode || 'group';
    $('set-auto-speak').checked = Boolean(s.autoSpeak);
    $('set-accent').value = s.accent || 'en-US';
    $('recovery-paste-area').classList.add('hidden');
    $('modal-settings').classList.remove('hidden');
  }

  /* ========================================================================
     EVENTS & BOOT
     ======================================================================== */
  function bindEvents() {
    window.addEventListener('resize', syncViewportLocks);
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstallPrompt = e; });
    $('btn-native-install').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      $('modal-install').classList.add('hidden');
    });

    document.querySelectorAll('.theme-opt').forEach(btn => {
      btn.addEventListener('click', () => {
        window.LexiStore.getState().settings.themeMode = btn.dataset.themeMode;
        window.LexiStore.saveState();
        applyTheme();
        toast(btn.dataset.themeMode === 'dark' ? '已切换至夜用模式' : '已切换至日用模式');
      });
    });

    $('btn-brand-home').addEventListener('click', () => navigate('home'));

    $('btn-book-toggle').addEventListener('click', (e) => {
      e.stopPropagation();
      const dd = $('book-dropdown');
      const hidden = dd.classList.toggle('hidden');
      $('btn-book-toggle').setAttribute('aria-expanded', String(!hidden));
    });
    document.addEventListener('click', () => {
      $('book-dropdown').classList.add('hidden');
      $('btn-book-toggle').setAttribute('aria-expanded', 'false');
    });

    $('btn-lobby-frog-wardrobe').addEventListener('click', openWardrobeModal);
    $('home-mascot-wrap').addEventListener('click', openWardrobeModal);
    $('btn-open-settings').addEventListener('click', openSettingsModal);
    $('btn-open-install-guide').addEventListener('click', () => { $('modal-settings').classList.add('hidden'); openInstallGuideModal(); });

    $('btn-rule-study').addEventListener('click', () => openRulesModal('study'));
    $('btn-rule-vocab').addEventListener('click', () => openRulesModal('vocab'));
    $('btn-rule-frog').addEventListener('click', () => openRulesModal('frog'));

    // Primary CTA: Start / Continue / Start Quiz / "再来一组" (Unlimited!)
    $('btn-start-learn').addEventListener('click', () => {
      const plan = window.LexiStore.getTodayPlan();
      const remaining = Math.max(0, plan.queue.length - plan.learned.length);
      if (remaining > 0) {
        navigate('learn');
        window.LexiLearn.startLearnGroup();
      } else if (!plan.quizDone && plan.queue.length > 0) {
        navigate('quiz');
        window.LexiLearn.startQuizSession('daily');
      } else {
        startExtraGroup();
      }
    });

    $('btn-today-list-inline').addEventListener('click', () => navigate('today'));
    $('btn-open-poster-home').addEventListener('click', () => window.LexiPoster.openPosterModal());

    $('btn-toggle-heatmap').addEventListener('click', () => {
      if (isMobileViewport()) {
        renderHeatmap();
        $('modal-heatmap').classList.remove('hidden');
      } else {
        const drawer = $('heatmap-drawer');
        const hidden = drawer.classList.toggle('hidden');
        $('btn-toggle-heatmap').textContent = hidden ? '热力分布 ▾' : '收起分布 ▴';
      }
    });

    $('card-frog-challenge').addEventListener('click', () => navigate('frog'));
    $('card-vocab').addEventListener('click', (e) => { if (!e.target.closest('button')) navigate('vocab'); });
    $('btn-home-vocab-drill').addEventListener('click', (e) => { e.stopPropagation(); navigate('quiz'); window.LexiLearn.startQuizSession('vocab'); });
    $('card-browse').addEventListener('click', (e) => { if (!e.target.closest('button')) navigate('browse'); });
    $('btn-home-spot-quiz').addEventListener('click', (e) => { e.stopPropagation(); navigate('quiz'); window.LexiLearn.startQuizSession('spot'); });

    document.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => navigate(btn.dataset.nav)));
    document.querySelectorAll('.tab-item').forEach(btn => btn.addEventListener('click', () => navigate(btn.dataset.tab)));

    $('btn-today-go-learn').addEventListener('click', () => { navigate('learn'); window.LexiLearn.startLearnGroup(); });
    $('btn-vocab-drill').addEventListener('click', () => { navigate('quiz'); window.LexiLearn.startQuizSession('vocab'); });
    $('btn-spot-quiz').addEventListener('click', () => { navigate('quiz'); window.LexiLearn.startQuizSession('spot'); });

    // Onboarding
    document.querySelectorAll('[data-ob-book]').forEach(b => b.addEventListener('click', () => { obDraft.book = b.dataset.obBook; syncOnboardingUI(); }));
    document.querySelectorAll('[data-ob-goal]').forEach(b => b.addEventListener('click', () => { obDraft.goal = Number(b.dataset.obGoal); syncOnboardingUI(); }));
    document.querySelectorAll('[data-ob-group]').forEach(b => b.addEventListener('click', () => { obDraft.group = Number(b.dataset.obGroup); syncOnboardingUI(); }));
    document.querySelectorAll('[data-ob-order]').forEach(b => b.addEventListener('click', () => { obDraft.order = b.dataset.obOrder; syncOnboardingUI(); }));
    document.querySelectorAll('[data-ob-quiz]').forEach(b => b.addEventListener('click', () => { obDraft.quiz = b.dataset.obQuiz; syncOnboardingUI(); }));

    $('btn-onboarding-confirm').addEventListener('click', async () => {
      const store = window.LexiStore;
      const state = store.getState();
      state.onboarded = true;
      state.activeBook = obDraft.book;
      state.settings.dailyGoal = obDraft.goal;
      state.settings.groupSize = Math.min(obDraft.group, obDraft.goal);
      state.settings.shuffleOrder = obDraft.order === 'shuffle';
      state.settings.quizMode = obDraft.quiz;
      store.saveState();
      $('modal-onboarding').classList.add('hidden');
      await loadActiveBook(obDraft.book);
      store.getTodayPlan(obDraft.book, true);
      refreshHome();
      toast('学习计划已开启！');
    });

    // Settings
    const onPlanChange = () => {
      const store = window.LexiStore;
      const s = store.getState().settings;
      s.dailyGoal = Number($('set-daily-goal').value);
      s.groupSize = Math.min(Number($('set-group-size').value), s.dailyGoal);
      $('set-group-size').value = String(s.groupSize);
      s.shuffleOrder = $('set-order-mode').value === 'shuffle';
      s.quizMode = $('set-quiz-mode').value;
      store.getTodayPlan(store.getState().activeBook, true);
      store.saveState();
      refreshHome();
      toast('学习计划已更新');
    };
    ['set-daily-goal', 'set-group-size', 'set-order-mode', 'set-quiz-mode'].forEach(id => $(id).addEventListener('change', onPlanChange));

    $('set-auto-speak').addEventListener('change', (e) => { window.LexiStore.getState().settings.autoSpeak = e.target.checked; window.LexiStore.saveState(); });
    $('set-accent').addEventListener('change', (e) => { window.LexiStore.getState().settings.accent = e.target.value; window.LexiStore.saveState(); });

    $('btn-copy-recovery').addEventListener('click', async () => {
      const code = window.LexiStore.exportRecoveryCode();
      try { await navigator.clipboard.writeText(code); } catch (e) {
        const ta = document.createElement('textarea'); ta.value = code; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch (err) {}
        document.body.removeChild(ta);
      }
      toast('恢复码已复制，可粘贴到微信收藏备份！');
    });
    $('btn-toggle-paste-recovery').addEventListener('click', () => {
      $('recovery-paste-area').classList.toggle('hidden');
      $('input-recovery-code').value = '';
    });
    $('btn-apply-recovery').addEventListener('click', () => {
      try {
        window.LexiStore.importRecoveryCode($('input-recovery-code').value);
        $('modal-settings').classList.add('hidden');
        applyTheme();
        loadActiveBook(window.LexiStore.getState().activeBook);
        toast('学习进度已恢复！');
      } catch (err) { toast('恢复失败：' + err.message); }
    });
    $('btn-export-data').addEventListener('click', () => {
      const blob = new Blob([window.LexiStore.exportJSON()], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `LexiLeap-进度备份-${window.LexiConfig.getDateKey(0)}.json`;
      a.click(); URL.revokeObjectURL(url);
      toast('JSON 备份已导出');
    });
    $('input-import-data').addEventListener('change', (e) => {
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          window.LexiStore.importJSON(reader.result);
          $('modal-settings').classList.add('hidden');
          applyTheme();
          loadActiveBook(window.LexiStore.getState().activeBook);
          toast('学习进度已恢复！');
        } catch (err) { toast('导入失败：' + err.message); }
      };
      reader.readAsText(file); e.target.value = '';
    });
    $('btn-reset-data').addEventListener('click', () => {
      if (!confirm('确定要清空所有本地学习记录吗？')) return;
      window.LexiStore.resetAllData();
      $('modal-settings').classList.add('hidden');
      applyTheme();
      loadActiveBook('cet4').then(() => { navigate('home'); openOnboardingModal(); });
      toast('已重置全部数据');
    });

    // Browse search & single-row 4 filters
    let searchTimer = null;
    $('browse-search-input').addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { browseQuery = e.target.value; renderBrowseList(true); }, 160);
    });
    document.querySelectorAll('#browse-filters .filter-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#browse-filters .filter-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        browseFilter = btn.dataset.filter;
        renderBrowseList(true);
      });
    });
    $('btn-browse-more').addEventListener('click', () => { browseLimit += 80; renderBrowseList(false); });

    // Confirm remove from vocab book (否 / 是)
    $('btn-confirm-remove-no').addEventListener('click', () => {
      pendingRemoveWord = null;
      $('modal-confirm-remove').classList.add('hidden');
    });
    $('btn-confirm-remove-yes').addEventListener('click', () => {
      const w = pendingRemoveWord;
      pendingRemoveWord = null;
      $('modal-confirm-remove').classList.add('hidden');
      if (w) {
        window.LexiStore.removeVocabWord(w);
        toast(`「${w}」已移出生词本`);
        renderVocabList();
        refreshHome();
      }
    });

    // Modal closers
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => $(btn.dataset.closeModal).classList.add('hidden'));
    });
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop && backdrop.id !== 'modal-onboarding' && backdrop.id !== 'modal-guide-frog' && backdrop.id !== 'modal-confirm-remove') {
          backdrop.classList.add('hidden');
        }
      });
    });

    window.LexiLearn.bindLearnEvents();
    window.LexiFrogGame.bindFrogGameEvents();
    window.LexiPoster.bindPosterEvents();
  }

  window.LexiApp = { navigate, refreshHome, toast, startExtraGroup };

  document.addEventListener('DOMContentLoaded', async () => {
    window.LexiStore.requestPersistentStorage();
    applyTheme();
    bindEvents();
    syncViewportLocks();
    const state = window.LexiStore.getState();
    await loadActiveBook(state.activeBook || 'cet4');
    if (!state.onboarded) openOnboardingModal();
  });
})();

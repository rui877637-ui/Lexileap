/* ==========================================================================
   LexiLeap 2.0 Main Application Controller
   ========================================================================== */
(function () {
  let currentView = 'home';
  let browseFilter = 'all';
  let browseQuery = '';
  let browseLimit = 60;
  const mediaDark = window.matchMedia('(prefers-color-scheme: dark)');

  // Onboarding draft selections
  let obDraft = { book: 'cet4', goal: 20, group: 10, order: 'shuffle', quiz: 'group' };

  function $(id) { return document.getElementById(id); }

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
      btn.onclick = () => {
        onAction();
        el.remove();
      };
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
     APPEARANCE (Light / Dark / System) — Unified Mint Palette
     ======================================================================== */
  function applyTheme() {
    const mode = window.LexiStore.getState().settings.themeMode || 'system';
    const resolved = mode === 'system' ? (mediaDark.matches ? 'dark' : 'light') : mode;
    document.documentElement.setAttribute('data-theme', resolved);

    const metaTheme = $('meta-theme-color');
    if (metaTheme) metaTheme.setAttribute('content', resolved === 'dark' ? '#0b1319' : '#10b981');

    document.querySelectorAll('.theme-opt').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.themeMode === mode);
    });
  }

  /* ========================================================================
     NAVIGATION
     ======================================================================== */
  function navigate(viewName) {
    if (currentView === 'frog' && viewName !== 'frog') {
      window.LexiFrogGame.stopGame();
    }
    window.LexiSpeech.stopRecognition();
    currentView = viewName;

    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const target = $(`view-${viewName}`);
    if (target) target.classList.add('active');

    const immersive = viewName === 'learn' || viewName === 'quiz';
    document.body.classList.toggle('immersive-mode', immersive);
    document.querySelectorAll('.tab-item').forEach(t => {
      t.classList.toggle('active', t.dataset.tab === viewName);
    });

    window.scrollTo({ top: 0, behavior: 'instant' });

    if (viewName === 'home') refreshHome();
    else if (viewName === 'today') renderTodayList();
    else if (viewName === 'mistakes') renderMistakesList();
    else if (viewName === 'browse') renderBrowseList(true);
    else if (viewName === 'frog') window.LexiFrogGame.renderLobby();
  }

  /* ========================================================================
     LEXICON LOADING & BOOK SWITCHER
     ======================================================================== */
  async function loadActiveBook(bookId) {
    const store = window.LexiStore;
    const meta = window.LexiConfig.BOOKS[bookId];
    if (!meta) return;

    $('lexicon-loading').classList.remove('hidden');
    $('loading-text').textContent = `正在加载 ${meta.name}（${meta.count.toLocaleString()} 词）...`;

    try {
      await store.ensureLexiconLoaded(bookId);
      store.getState().activeBook = bookId;
      store.touchActiveDate(bookId);
      store.saveState();
      renderBookDropdown();
      refreshHome();
    } catch (err) {
      toast('词库加载失败，请确认 data 目录文件完整');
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
     FIRST-TIME ONBOARDING MODAL
     ======================================================================== */
  function syncOnboardingUI() {
    document.querySelectorAll('[data-ob-book]').forEach(b => b.classList.toggle('active', b.dataset.obBook === obDraft.book));
    document.querySelectorAll('[data-ob-goal]').forEach(b => b.classList.toggle('active', Number(b.dataset.obGoal) === obDraft.goal));

    // If dailyGoal === 10, groupSize cannot exceed 10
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
     HOME BENTO WORKBENCH RENDERING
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
    const mistakes = store.getMistakeWords(bookId);
    const fc = state.frogChallenge;

    // Header
    $('current-book-name').textContent = bookMeta.shortName;
    $('current-day-tag').textContent = `第 ${studyDays} 天`;
    $('streak-count').textContent = String(streak);
    $('header-frog-mini').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: 'idle',
      accessory: fc.equippedAccessory || 'none',
      mini: true
    });

    // Left Mission Card
    $('hero-book-title').textContent = bookMeta.name;
    $('hero-day-pill').textContent = `第 ${studyDays} 天`;
    $('hero-mastery-pill').textContent = `已学 ${stats.pct}%`;

    const totalToday = plan.queue.length;
    const doneToday = plan.learned.length;
    const remaining = Math.max(0, totalToday - doneToday);

    if (remaining > 0) {
      $('hero-headline').innerHTML = `今日还剩 <span class="accent-num">${remaining}</span> 个词待背`;
    } else if (!plan.quizDone) {
      $('hero-headline').innerHTML = `今日 <span class="accent-num">${totalToday}</span> 词已过关，去小测吧！`;
    } else {
      $('hero-headline').innerHTML = `今日打卡已圆满达成 <span class="accent-num">✓</span>`;
    }

    $('hero-new-count').textContent = String(plan.newCount);
    $('hero-review-count').textContent = String(plan.reviewCount);
    $('hero-group-rule').textContent = `每组 ${store.getEffectiveGroupSize()} 词 · ${state.settings.shuffleOrder ? '乱序' : '顺序'}`;
    $('hero-quiz-mode-chip').textContent = state.settings.quizMode === 'group' ? '随组快测' : '今日统一小测';

    // Study Progress Bar (3.0 clean horizontal bar with subtle group ticks)
    const nextUnfinished = store.getNextUnfinishedGroupIndex(bookId);
    const pctToday = totalToday ? Math.min(100, Math.round((doneToday / totalToday) * 100)) : 0;
    $('hero-progress-ratio').textContent = `${doneToday} / ${totalToday} 词`;
    $('study-progress-fill').style.width = `${pctToday}%`;

    const groupBadge = $('group-progress-badge');
    if (groups.length <= 1) {
      groupBadge.textContent = '共 1 组';
    } else if (remaining === 0) {
      groupBadge.textContent = `共 ${groups.length} 组 · 已全部完成`;
    } else {
      groupBadge.textContent = `共 ${groups.length} 组 · 当前第 ${nextUnfinished + 1} 组`;
    }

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

    // Primary CTA Button (3.0 concise 4-state copy)
    const ctaBtn = $('btn-start-learn');
    const posterHomeBtn = $('btn-open-poster-home');
    const statusFoot = $('hero-status-text');

    if (plan.quizDone) {
      ctaBtn.textContent = '复习巩固';
      posterHomeBtn.classList.remove('hidden');
      statusFoot.textContent = `今日已打卡 · 小测正确率 ${plan.quizAcc}%`;
    } else if (remaining === 0 && totalToday > 0) {
      ctaBtn.textContent = '开始小测';
      posterHomeBtn.classList.add('hidden');
      statusFoot.textContent = '今日词卡已全部过关，完成小测即点亮打卡';
    } else if (doneToday > 0) {
      ctaBtn.textContent = '继续学习';
      posterHomeBtn.classList.add('hidden');
      statusFoot.textContent = `已过关 ${doneToday} 词 · 组内反复巩固，每词认识即过关`;
    } else {
      ctaBtn.textContent = '开始学习';
      posterHomeBtn.classList.add('hidden');
      statusFoot.textContent = '今日尚未开背 · 组内反复巩固，每词认识即过关';
    }

    $('hero-total-stats').textContent = `词库共 ${bookMeta.count.toLocaleString()} 词 · 累计学习 ${stats.learned} 词`;

    // Left Bottom Utility Cards
    $('quick-mistakes-sub').textContent = `${mistakes.length} 个待攻克`;
    const mPreview = $('home-mistake-preview');
    if (mistakes.length > 0) {
      mPreview.innerHTML = mistakes.slice(0, 3).map(m =>
        `<span class="preview-pill wrong-preview">${window.LexiConfig.escapeHtml(m.w)}</span>`
      ).join('') + (mistakes.length > 3 ? `<span class="preview-pill">+${mistakes.length - 3}</span>` : '');
    } else {
      mPreview.innerHTML = `<span class="preview-empty">小测或小蛙跳荷叶答错会自动收录于此</span>`;
    }

    $('quick-browse-sub').textContent = `${bookMeta.count.toLocaleString()} 词 · 支持加词`;
    $('home-starred-count').textContent = `⭐ 优先队列 ${stats.starred}`;
    $('home-trashed-count').textContent = `🗑️ 已斩词 ${stats.trashed}`;

    // Right Top Pond Mascot & Small-Frog Challenge Spotlight
    $('home-mascot-svg').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: plan.quizDone ? 'happy' : 'idle',
      accessory: fc.equippedAccessory || 'none'
    });
    $('calendar-challenge-streak').textContent = `小蛙连胜 ${fc.streak || 0} 天`;

    const todayKey = window.LexiConfig.getDateKey(0);
    const wonToday = fc.lastWonDate === todayKey;
    const officialUsed = store.hasUsedOfficialChallengeToday();
    if (wonToday) {
      $('quick-frog-sub').textContent = `今日正式挑战已通关 · 连胜 ${fc.streak} 天，可随时热身`;
      $('card-frog-challenge').textContent = '🔥 进入荷塘热身模式';
    } else if (officialUsed) {
      $('quick-frog-sub').textContent = '今日正式挑战已尝试 · 可模拟分享复活或热身练习';
      $('card-frog-challenge').textContent = '🐸 查看复活 / 热身模式';
    } else {
      $('quick-frog-sub').textContent = '限时 5 秒复习昨日词 · 15 题 · 每日正式挑战 1 次';
      $('card-frog-challenge').textContent = '🐸 开始今日小蛙挑战';
    }

    // Calendar & Heatmap
    renderWeekStrip();
    renderHeatmap();

    // Mobile tab badges
    $('tab-frog-dot').classList.toggle('hidden', wonToday);
    const mBadge = $('tab-mistake-badge');
    mBadge.classList.toggle('hidden', mistakes.length === 0);
    mBadge.textContent = mistakes.length > 99 ? '99+' : String(mistakes.length);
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

  function renderHeatmap() {
    const checkins = window.LexiStore.getState().checkins || {};
    const grid = $('heatmap-grid');
    grid.innerHTML = '';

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
      grid.appendChild(div);
    }

    const summaryEl = $('heatmap-summary-pill');
    if (summaryEl) summaryEl.textContent = `近 35 天累计打卡 ${activeDays} 天`;
  }

  /* ========================================================================
     WORD LIST VIEWS (Today / Mistakes / Browse + Trashed Restore)
     ======================================================================== */
  function createWordRowEl(wordObj, { showMistakeRemove = false, showTrashRestore = false, tagText = '', isWrongTag = false } = {}) {
    const store = window.LexiStore;
    const rec = store.getBookState().words[wordObj.w] || {};
    const s = store.getState().settings;

    const row = document.createElement('div');
    row.className = 'word-row-card';
    row.innerHTML = `
      <div class="word-row-main">
        <div class="word-row-top">
          <span class="word-row-w">${window.LexiConfig.escapeHtml(wordObj.w)}</span>
          <span class="word-row-ph">${window.LexiConfig.escapeHtml(wordObj.ph || '')}</span>
          ${tagText ? `<span class="word-row-tag${isWrongTag ? ' wrong-tag' : ''}">${window.LexiConfig.escapeHtml(tagText)}</span>` : ''}
        </div>
        <div class="word-row-cn">${window.LexiConfig.escapeHtml((wordObj.pos ? wordObj.pos + '. ' : '') + wordObj.cn)}</div>
      </div>
      <div class="word-row-actions">
        <button type="button" class="mini-icon-btn btn-row-speak" title="朗读">🔊</button>
        ${!showTrashRestore ? `<button type="button" class="mini-icon-btn btn-row-star${rec.starred ? ' starred' : ''}" title="星标加入优先复习">${rec.starred ? '★' : '☆'}</button>` : ''}
        ${showMistakeRemove ? `<button type="button" class="btn-ghost-sm btn-row-master">移出错题</button>` : ''}
        ${showTrashRestore ? `<button type="button" class="btn-ghost-sm btn-row-restore">恢复学习</button>` : ''}
      </div>
    `;

    row.querySelector('.btn-row-speak').onclick = () => {
      window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
    };
    const starBtn = row.querySelector('.btn-row-star');
    if (starBtn) {
      starBtn.onclick = () => {
        const starred = store.toggleStarWord(wordObj.w);
        starBtn.textContent = starred ? '★' : '☆';
        starBtn.classList.toggle('starred', starred);
        toast(starred ? `已将「${wordObj.w}」加入优先复习队列` : '已取消星标');
      };
    }
    if (showMistakeRemove) {
      row.querySelector('.btn-row-master').onclick = () => {
        store.removeMistakeWord(wordObj.w);
        toast(`「${wordObj.w}」已移出错题本`);
        renderMistakesList();
        refreshHome();
      };
    }
    if (showTrashRestore) {
      row.querySelector('.btn-row-restore').onclick = () => {
        store.restoreTrashedWord(wordObj.w);
        toast(`「${wordObj.w}」已从已斩词恢复到学习词库`);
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

    plan.queue.forEach(w => {
      const obj = store.findWordObj(w);
      if (!obj) return;
      const rec = bState.words[w];
      const tag = rec?.trashed ? '🗑️ 已斩词' : (plan.learned.includes(w) ? '今日已过关' : '待学习');
      listEl.appendChild(createWordRowEl(obj, { tagText: tag }));
    });
  }

  function renderMistakesList() {
    const mistakes = window.LexiStore.getMistakeWords();
    const listEl = $('mistakes-word-list');
    listEl.innerHTML = '';
    $('btn-mistake-drill').disabled = mistakes.length === 0;

    if (!mistakes.length) {
      listEl.innerHTML = `
        <div class="glass-card empty-state">
          <div class="empty-emoji">✨</div>
          <div>错题本干干净净！只有小测或小蛙跳荷叶答错时才会收录到这里。</div>
        </div>
      `;
      return;
    }

    mistakes.forEach(item => {
      const tag = `答错 ${item.rec.wrongs || 1} 次 · 连对 ${item.rec.mistakeStreak || 0}/2`;
      listEl.appendChild(createWordRowEl(item, { showMistakeRemove: true, tagText: tag, isWrongTag: true }));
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
      if (browseFilter === 'starred' && !(rec?.starred && !rec?.trashed)) return false;
      if (browseFilter === 'learning' && !(rec?.learnedDate && !rec?.trashed)) return false;
      if (browseFilter === 'trashed' && !rec?.trashed) return false;
      if (browseFilter === 'custom' && !item.custom) return false;

      if (q) return item.w.toLowerCase().includes(q) || (item.cn && item.cn.toLowerCase().includes(q));
      return true;
    });

    $('browse-meta').textContent = `匹配 ${filtered.length.toLocaleString()} / ${all.length.toLocaleString()} 词`;
    const listEl = $('browse-word-list');
    listEl.innerHTML = '';

    const slice = filtered.slice(0, browseLimit);
    if (!slice.length) {
      listEl.innerHTML = `
        <div class="glass-card empty-state">
          <div class="empty-emoji">🔍</div>
          <div>没有找到匹配的单词，可以点右上角「+ 添加生词」手动收录。</div>
        </div>
      `;
    } else {
      slice.forEach(item => {
        const rec = bState.words[item.w];
        let tag = item.custom ? '自定义' : '';
        if (rec?.trashed) tag = '🗑️ 已斩词';
        else if (rec?.inMistake) tag = '错题本';
        else if (rec?.learnedDate) tag = `Lv.${rec.stage || 1} · ${rec.interval || 1}天周期`;
        listEl.appendChild(createWordRowEl(item, {
          tagText: tag,
          isWrongTag: Boolean(rec?.inMistake),
          showTrashRestore: Boolean(rec?.trashed)
        }));
      });
    }

    $('btn-browse-more').classList.toggle('hidden', filtered.length <= browseLimit);
  }

  /* ========================================================================
     WARDROBE & SETTINGS MODALS
     ======================================================================== */
  function openWardrobeModal() {
    const store = window.LexiStore;
    const fc = store.getState().frogChallenge;
    const maxDays = Math.max(fc.streak || 0, fc.bestStreak || 0);

    $('wardrobe-frog-stage').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: 'happy',
      accessory: fc.equippedAccessory || 'none'
    });
    $('wardrobe-current-title').textContent = store.getHighestTitle();
    $('wardrobe-progress-text').textContent = `小蛙跳荷叶当前连胜 ${fc.streak || 0} 天 · 历史最高 ${maxDays} 天`;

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
            <div class="ms-item-name">${m.badge} · ${m.accessoryName}</div>
            <div class="ms-item-desc">${m.desc}</div>
          </div>
        </div>
        <button type="button" class="${equipped ? 'btn-primary-sm' : 'btn-secondary-sm'}">
          ${unlocked ? (equipped ? '穿戴中' : '穿戴') : `🔒 ${m.days}天`}
        </button>
      `;
      row.querySelector('button').onclick = () => {
        if (!unlocked) {
          toast(`小蛙跳荷叶连胜 ${m.days} 天即可解锁「${m.accessoryName}」`);
          return;
        }
        fc.equippedAccessory = m.id;
        store.saveState();
        openWardrobeModal();
        refreshHome();
        toast(`已为小跃换上「${m.accessoryName}」`);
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
    $('modal-settings').classList.remove('hidden');
  }

  /* ========================================================================
     GLOBAL EVENTS & BOOT
     ======================================================================== */
  function bindEvents() {
    mediaDark.addEventListener('change', applyTheme);

    document.querySelectorAll('.theme-opt').forEach(btn => {
      btn.addEventListener('click', () => {
        window.LexiStore.getState().settings.themeMode = btn.dataset.themeMode;
        window.LexiStore.saveState();
        applyTheme();
        const names = { light: '日用浅色模式', dark: '夜用深色模式', system: '随系统外观' };
        toast(`已切换至${names[btn.dataset.themeMode]}`);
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

    $('btn-open-wardrobe').addEventListener('click', openWardrobeModal);
    $('btn-lobby-wardrobe').addEventListener('click', openWardrobeModal);
    $('btn-frog-end-wardrobe').addEventListener('click', openWardrobeModal);
    $('btn-open-settings').addEventListener('click', openSettingsModal);
    $('btn-quick-plan-settings').addEventListener('click', openSettingsModal);

    // Mascot interactive tap
    $('home-mascot-wrap').addEventListener('click', () => {
      const fc = window.LexiStore.getState().frogChallenge;
      $('home-mascot-svg').innerHTML = window.LexiFrog.renderFrogSVG({ mood: 'wink', accessory: fc.equippedAccessory || 'none' });
      $('home-mascot-bubble').textContent = window.LexiFrog.randomBubbleLine();
      setTimeout(() => {
        $('home-mascot-svg').innerHTML = window.LexiFrog.renderFrogSVG({ mood: 'idle', accessory: fc.equippedAccessory || 'none' });
      }, 900);
    });

    // Main Mission CTA
    $('btn-start-learn').addEventListener('click', () => {
      const store = window.LexiStore;
      const plan = store.getTodayPlan();
      if (plan.learned.length >= plan.queue.length && plan.queue.length > 0 && !plan.quizDone) {
        navigate('quiz');
        window.LexiLearn.startQuizSession('daily');
      } else {
        navigate('learn');
        window.LexiLearn.startLearnGroup();
      }
    });

    $('btn-today-list-inline').addEventListener('click', () => navigate('today'));
    $('btn-open-poster-home').addEventListener('click', () => window.LexiPoster.openPosterModal());

    $('btn-toggle-heatmap').addEventListener('click', () => {
      const drawer = $('heatmap-drawer');
      const hidden = drawer.classList.toggle('hidden');
      $('btn-toggle-heatmap').textContent = hidden ? '月度热力 ▾' : '收起热力 ▴';
    });

    // Utility cards & Pond spotlight CTA
    $('card-frog-challenge').addEventListener('click', () => navigate('frog'));
    $('card-mistakes').addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      navigate('mistakes');
    });
    $('btn-home-mistake-drill').addEventListener('click', (e) => {
      e.stopPropagation();
      navigate('quiz');
      window.LexiLearn.startQuizSession('mistake');
    });
    $('card-browse').addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      navigate('browse');
    });
    $('btn-home-add-word').addEventListener('click', (e) => {
      e.stopPropagation();
      $('form-add-word').reset();
      $('modal-add-word').classList.remove('hidden');
    });

    // Navigation buttons
    document.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => navigate(btn.dataset.nav)));
    document.querySelectorAll('.tab-item').forEach(btn => btn.addEventListener('click', () => navigate(btn.dataset.tab)));

    $('btn-today-go-learn').addEventListener('click', () => {
      navigate('learn');
      window.LexiLearn.startLearnGroup();
    });
    $('btn-mistake-drill').addEventListener('click', () => {
      navigate('quiz');
      window.LexiLearn.startQuizSession('mistake');
    });

    // Onboarding interactions
    document.querySelectorAll('[data-ob-book]').forEach(btn => {
      btn.addEventListener('click', () => { obDraft.book = btn.dataset.obBook; syncOnboardingUI(); });
    });
    document.querySelectorAll('[data-ob-goal]').forEach(btn => {
      btn.addEventListener('click', () => { obDraft.goal = Number(btn.dataset.obGoal); syncOnboardingUI(); });
    });
    document.querySelectorAll('[data-ob-group]').forEach(btn => {
      btn.addEventListener('click', () => { obDraft.group = Number(btn.dataset.obGroup); syncOnboardingUI(); });
    });
    document.querySelectorAll('[data-ob-order]').forEach(btn => {
      btn.addEventListener('click', () => { obDraft.order = btn.dataset.obOrder; syncOnboardingUI(); });
    });
    document.querySelectorAll('[data-ob-quiz]').forEach(btn => {
      btn.addEventListener('click', () => { obDraft.quiz = btn.dataset.obQuiz; syncOnboardingUI(); });
    });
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
      toast('学习计划已生效，开启你的第一组荷塘背词吧！🐸');
    });

    // Settings updates
    const onPlanSettingChange = () => {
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
    ['set-daily-goal', 'set-group-size', 'set-order-mode', 'set-quiz-mode'].forEach(id => {
      $(id).addEventListener('change', onPlanSettingChange);
    });

    $('set-auto-speak').addEventListener('change', (e) => {
      window.LexiStore.getState().settings.autoSpeak = e.target.checked;
      window.LexiStore.saveState();
    });
    $('set-accent').addEventListener('change', (e) => {
      window.LexiStore.getState().settings.accent = e.target.value;
      window.LexiStore.saveState();
    });

    $('btn-export-data').addEventListener('click', () => {
      const blob = new Blob([window.LexiStore.exportJSON()], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `LexiLeap-2.0-进度备份-${window.LexiConfig.getDateKey(0)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('学习进度备份已导出');
    });
    $('input-import-data').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          window.LexiStore.importJSON(reader.result);
          $('modal-settings').classList.add('hidden');
          loadActiveBook(window.LexiStore.getState().activeBook);
          toast('学习进度已恢复！');
        } catch (err) {
          toast('导入失败：' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
    $('btn-reset-data').addEventListener('click', () => {
      if (!confirm('确定要清空所有本地学习与打卡记录吗？清空后将重新打开首次计划引导。')) return;
      window.LexiStore.resetAllData();
      $('modal-settings').classList.add('hidden');
      loadActiveBook('cet4').then(() => {
        navigate('home');
        openOnboardingModal();
      });
      toast('已重置全部数据');
    });

    // Browse Search & Filter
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

    // Add Custom Word
    $('btn-open-add-word').addEventListener('click', () => {
      $('form-add-word').reset();
      $('modal-add-word').classList.remove('hidden');
    });
    $('form-add-word').addEventListener('submit', (e) => {
      e.preventDefault();
      const obj = window.LexiStore.addCustomWord({
        w: $('input-w').value,
        ph: $('input-ph').value,
        pos: $('input-pos').value,
        cn: $('input-cn').value,
        en: $('input-en').value,
        zh: $('input-zh').value
      }, $('input-queue-now').checked);
      $('modal-add-word').classList.add('hidden');
      toast(`已保存自定义生词「${obj.w}」`);
      if (currentView === 'browse') renderBrowseList(true);
      refreshHome();
    });

    // Modal closers (Onboarding modal requires confirm button)
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => $(btn.dataset.closeModal).classList.add('hidden'));
    });
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop && backdrop.id !== 'modal-onboarding') {
          backdrop.classList.add('hidden');
        }
      });
    });

    window.LexiLearn.bindLearnEvents();
    window.LexiFrogGame.bindFrogGameEvents();
    window.LexiPoster.bindPosterEvents();
  }

  window.LexiApp = {
    navigate,
    refreshHome,
    toast
  };

  document.addEventListener('DOMContentLoaded', async () => {
    applyTheme();
    bindEvents();
    const state = window.LexiStore.getState();
    await loadActiveBook(state.activeBook || 'cet4');
    if (!state.onboarded) {
      openOnboardingModal();
    }
  });
})();

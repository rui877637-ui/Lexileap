/* ==========================================================================
   LexiLeap 4.0 Main Application Controller
   ========================================================================== */
(function () {
  let currentView = 'home';
  let browseFilter = 'all';
  let browseQuery = '';
  let browseLimit = 60;
  let deferredInstallPrompt = null;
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
     APPEARANCE (Clean 2-Mode: Day / Night)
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
     NAVIGATION & MOBILE SINGLE-SCREEN LOCK
     ======================================================================== */
  function syncViewportLocks() {
    const lockMobileHome = currentView === 'home' && isMobileViewport();
    document.body.classList.toggle('mobile-home-locked', lockMobileHome);
  }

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
    syncViewportLocks();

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
     HOME RENDERING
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

    // Mission Card
    $('hero-book-title').textContent = bookMeta.name;
    $('hero-day-pill').textContent = `第 ${studyDays} 天`;
    $('hero-mastery-pill').textContent = `已学 ${stats.pct}%`;

    const totalToday = plan.queue.length;
    const doneToday = plan.learned.length;
    const remaining = Math.max(0, totalToday - doneToday);

    if (remaining > 0) {
      $('hero-headline').innerHTML = `今日还剩 <span class="accent-num">${remaining}</span> 个词待背`;
    } else if (!plan.quizDone) {
      $('hero-headline').innerHTML = `今日 <span class="accent-num">${totalToday}</span> 词已学完`;
    } else {
      $('hero-headline').innerHTML = `今日打卡已完成 <span class="accent-num">✓</span>`;
    }

    $('hero-new-count').textContent = String(plan.newCount);
    $('hero-review-count').textContent = String(plan.reviewCount);
    $('hero-group-rule').textContent = `${store.getEffectiveGroupSize()} 词/组`;

    // Horizontal Progress Bar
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

    // 4-State Concise Primary CTA
    const ctaBtn = $('btn-start-learn');
    const posterHomeBtn = $('btn-open-poster-home');
    if (plan.quizDone) {
      ctaBtn.textContent = '复习巩固';
      posterHomeBtn.classList.remove('hidden');
    } else if (remaining === 0 && totalToday > 0) {
      ctaBtn.textContent = '开始小测';
      posterHomeBtn.classList.add('hidden');
    } else if (doneToday > 0) {
      ctaBtn.textContent = '继续学习';
      posterHomeBtn.classList.add('hidden');
    } else {
      ctaBtn.textContent = '开始学习';
      posterHomeBtn.classList.add('hidden');
    }

    $('hero-total-stats').textContent = `已学 ${stats.learned} / ${bookMeta.count.toLocaleString()} 词`;

    // PC Utility Cards
    $('quick-mistakes-sub').textContent = `${mistakes.length} 个待攻克`;
    const mPreview = $('home-mistake-preview');
    if (mistakes.length > 0) {
      mPreview.innerHTML = mistakes.slice(0, 3).map(m =>
        `<span class="preview-pill wrong-preview">${window.LexiConfig.escapeHtml(m.w)}</span>`
      ).join('') + (mistakes.length > 3 ? `<span class="preview-pill">+${mistakes.length - 3}</span>` : '');
    } else {
      mPreview.innerHTML = `<span class="preview-empty">暂无待攻克错题</span>`;
    }

    $('quick-browse-sub').textContent = `${bookMeta.count.toLocaleString()} 词 · 支持加词`;
    $('home-starred-count').textContent = `⭐ 优先队列 ${stats.starred}`;
    $('home-trashed-count').textContent = `🗑️ 已斩词 ${stats.trashed}`;

    // PC Pond Spotlight
    $('home-mascot-svg').innerHTML = window.LexiFrog.renderFrogSVG({
      mood: plan.quizDone ? 'happy' : 'idle',
      accessory: fc.equippedAccessory || 'none'
    });
    $('calendar-challenge-streak').textContent = `小蛙连胜 ${fc.streak || 0} 天`;

    const remainAttempts = store.getFrogRemainingAttempts();
    $('quick-frog-sub').textContent = `5秒/题 · 15词 · 今日剩余 ${remainAttempts}/3 次`;
    $('card-frog-challenge').textContent = remainAttempts > 0 ? '开始今日挑战' : '查看挑战记录';

    renderWeekStrip();
    renderHeatmap();

    // Mobile Tab Badges
    const todayKey = window.LexiConfig.getDateKey(0);
    const wonToday = fc.lastWonDate === todayKey;
    $('tab-frog-dot').classList.toggle('hidden', wonToday || remainAttempts === 0);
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
     UNIFIED 3-LINE WORD CARDS (Fig 8 Fix: Tag always neatly on line 2!)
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
        </div>
        ${tagText ? `<div class="word-row-tag-line"><span class="word-row-tag${isWrongTag ? ' wrong-tag' : ''}">${window.LexiConfig.escapeHtml(tagText)}</span></div>` : ''}
        <div class="word-row-cn">${window.LexiConfig.escapeHtml((wordObj.pos ? wordObj.pos + '. ' : '') + wordObj.cn)}</div>
      </div>
      <div class="word-row-actions">
        <button type="button" class="mini-icon-btn btn-row-speak" title="朗读">🔊</button>
        ${!showTrashRestore ? `<button type="button" class="mini-icon-btn btn-row-star${rec.starred ? ' starred' : ''}" title="星标">${rec.starred ? '★' : '☆'}</button>` : ''}
        ${showMistakeRemove ? `<button type="button" class="btn-ghost-sm btn-row-master">移出错题</button>` : ''}
        ${showTrashRestore ? `<button type="button" class="btn-ghost-sm btn-row-restore">恢复</button>` : ''}
      </div>
    `;

    row.querySelector('.btn-row-speak').onclick = () => window.LexiSpeech.speak(wordObj.w, { accent: s.accent, rate: s.speed });
    const starBtn = row.querySelector('.btn-row-star');
    if (starBtn) {
      starBtn.onclick = () => {
        const starred = store.toggleStarWord(wordObj.w);
        starBtn.textContent = starred ? '★' : '☆';
        starBtn.classList.toggle('starred', starred);
        toast(starred ? `已星标「${wordObj.w}」` : '已取消星标');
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

    plan.queue.forEach(w => {
      const obj = store.findWordObj(w);
      if (!obj) return;
      const rec = bState.words[w];
      const tag = rec?.trashed ? '🗑️ 已斩词' : (plan.learned.includes(w) ? '已过关' : '待学习');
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
          <div>暂无待攻克错题</div>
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
      listEl.innerHTML = `<div class="glass-card empty-state"><div class="empty-emoji">🔍</div><div>未找到匹配单词</div></div>`;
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
     RULES POPUP & ADD-TO-HOME-SCREEN GUIDE POPUP
     ======================================================================== */
  function openRulesModal(type) {
    const titleEl = $('rules-modal-title');
    const bodyEl = $('rules-modal-body');

    if (type === 'study') {
      titleEl.textContent = '📖 组内巩固与记忆曲线规则';
      bodyEl.innerHTML = `
        <ul>
          <li><strong>组内反复强化</strong>：选「不认识」本组再现 2 次，选「有印象」再现 1 次，每词都选到「认识」才算本组过关。</li>
          <li><strong>垃圾桶斩词 🗑️</strong>：点击代表已彻底掌握，不再重复出现（可在词库「已斩词」中随时恢复）。</li>
          <li><strong>跨天艾宾浩斯递增</strong>：首见不认识/有印象 → 1 天后复习；首见认识 → 3 天后复习；后续按 <code>1→3→7→15→30天→毕业</code> 递增，防止复习滚雪球。</li>
          <li><strong>打卡点亮</strong>：学完今日词并完成混合小测即点亮当日打卡并解锁 PNG 战绩卡。</li>
        </ul>
      `;
    } else if (type === 'mistake') {
      titleEl.textContent = '📌 错题本收录与移出规则';
      bodyEl.innerHTML = `
        <ul>
          <li>仅在<strong>每日小测</strong>或<strong>小蛙跳荷叶</strong>中答错时，单词才会收录进错题本。</li>
          <li>错题次日自动排入优先复习队列（并与到期复习严格去重，不会重复出现）。</li>
          <li>后续测验或挑战中<strong>连续答对 2 次</strong>即自动移出错题本，也可随时手动点击「移出错题」。</li>
        </ul>
      `;
    } else {
      titleEl.textContent = '🐸 小蛙跳荷叶玩法规则';
      bodyEl.innerHTML = `
        <ul>
          <li>每轮 <strong>15 个单词</strong>（优先考察昨日已学词与错题），每题倒计时 <strong>5 秒</strong>，初始 <strong>3 颗生命点</strong>。</li>
          <li>每天共有 <strong>3 次</strong>挑战机会；任意 1 次通关即计入当日「小蛙连胜」。</li>
          <li>若生命点耗尽失败，每天可通过<strong>分享给好友</strong>获得 1 次「继续」机会（恢复 2 颗生命点，3-2-1 后继续当前进度）。</li>
          <li>连胜 <strong>3 / 7 / 14 / 21 / 30 天</strong>依次解锁：小嫩芽、学士帽、金丝眼镜、荷叶伞、小皇冠。</li>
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
      body.innerHTML = `
        <span class="install-env-badge">当前浏览器支持一键安装</span>
        <p>点击下方按钮即可直接将「LexiLeap · 荷塘背词」安装到桌面，像独立 App 一样全屏打开。</p>
      `;
    } else if (isWeChat && isIOS) {
      nativeBtn.classList.add('hidden');
      body.innerHTML = `
        <span class="install-env-badge">当前为微信 · iPhone 环境</span>
        <ol>
          <li>点击微信右上角 <strong>···</strong> → 选择<strong>「在默认浏览器（Safari）中打开」</strong>；</li>
          <li>在 Safari 中点击底部中间的 <strong>分享图标（方框带向上箭头）</strong>；</li>
          <li>向下滑动并点击<strong>「添加到主屏幕」</strong>，桌面即出现小蛙 App 图标（无需上架 App Store）。</li>
        </ol>
      `;
    } else if (isIOS) {
      nativeBtn.classList.add('hidden');
      body.innerHTML = `
        <span class="install-env-badge">iPhone / iPad (Safari)</span>
        <ol>
          <li>点击 Safari 底部中间的 <strong>分享图标（方框带向上箭头）</strong>；</li>
          <li>向下滑动找到并点击<strong>「添加到主屏幕」</strong>；</li>
          <li>点击右上角「添加」，即可在桌面以独立全屏 App 形式打开。</li>
        </ol>
      `;
    } else if (isWeChat || isAndroid) {
      nativeBtn.classList.add('hidden');
      body.innerHTML = `
        <span class="install-env-badge">安卓手机安装步骤</span>
        <ol>
          <li>如在微信内，请先点右上角 <strong>···</strong> → 选择<strong>「在浏览器打开」</strong>；</li>
          <li>在手机浏览器（Chrome / Edge / 自带浏览器）点击右上角菜单 <strong>⋮</strong>；</li>
          <li>选择<strong>「添加到主屏幕」</strong>或<strong>「安装应用」</strong>即可生成桌面图标。</li>
        </ol>
      `;
    } else {
      nativeBtn.classList.add('hidden');
      body.innerHTML = `
        <span class="install-env-badge">电脑端 (Chrome / Edge)</span>
        <ol>
          <li>使用 Chrome 或 Edge 浏览器打开本在线网址；</li>
          <li>点击浏览器地址栏最右侧的<strong>「安装应用」小电脑图标</strong>（或右上角菜单 → 应用 → 安装此站点）；</li>
          <li>即可在电脑桌面与任务栏创建独立启动图标。</li>
        </ol>
      `;
    }

    $('modal-install').classList.remove('hidden');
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
        <button type="button" class="${equipped ? 'btn-primary-sm' : 'btn-secondary-sm'}">
          ${unlocked ? (equipped ? '穿戴中' : '穿戴') : `🔒 ${m.days}天`}
        </button>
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
     GLOBAL EVENTS & BOOT
     ======================================================================== */
  function bindEvents() {
    window.addEventListener('resize', syncViewportLocks);

    // Capture browser PWA install prompt when supported
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
    });

    $('btn-native-install').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      $('modal-install').classList.add('hidden');
    });

    // Day / Night 2-mode toggle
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

    // Direct Wardrobe triggers: click Frog in Challenge Lobby (Fig 7) or PC Home Spotlight
    $('btn-lobby-frog-wardrobe').addEventListener('click', openWardrobeModal);
    $('home-mascot-wrap').addEventListener('click', openWardrobeModal);

    $('btn-open-settings').addEventListener('click', openSettingsModal);
    $('btn-quick-plan-settings').addEventListener('click', openSettingsModal);
    $('btn-open-install-guide').addEventListener('click', () => {
      $('modal-settings').classList.add('hidden');
      openInstallGuideModal();
    });

    // Rules popups
    $('btn-rule-study').addEventListener('click', () => openRulesModal('study'));
    $('btn-rule-mistake').addEventListener('click', () => openRulesModal('mistake'));
    $('btn-rule-frog').addEventListener('click', () => openRulesModal('frog'));

    // Main CTA
    $('btn-start-learn').addEventListener('click', () => {
      const plan = window.LexiStore.getTodayPlan();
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

    // Heatmap Toggle: Mobile -> Lightweight Modal; PC -> Full-Width Bottom Drawer
    $('btn-toggle-heatmap').addEventListener('click', () => {
      if (isMobileViewport()) {
        renderHeatmap();
        $('modal-heatmap').classList.remove('hidden');
      } else {
        const drawer = $('heatmap-drawer');
        const hidden = drawer.classList.toggle('hidden');
        $('btn-toggle-heatmap').textContent = hidden ? '月度热力 ▾' : '收起热力 ▴';
      }
    });

    $('card-frog-challenge').addEventListener('click', () => navigate('frog'));
    $('card-mistakes').addEventListener('click', (e) => { if (!e.target.closest('button')) navigate('mistakes'); });
    $('btn-home-mistake-drill').addEventListener('click', (e) => { e.stopPropagation(); navigate('quiz'); window.LexiLearn.startQuizSession('mistake'); });
    $('card-browse').addEventListener('click', (e) => { if (!e.target.closest('button')) navigate('browse'); });
    $('btn-home-add-word').addEventListener('click', (e) => { e.stopPropagation(); $('form-add-word').reset(); $('modal-add-word').classList.remove('hidden'); });

    document.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => navigate(btn.dataset.nav)));
    document.querySelectorAll('.tab-item').forEach(btn => btn.addEventListener('click', () => navigate(btn.dataset.tab)));

    $('btn-today-go-learn').addEventListener('click', () => { navigate('learn'); window.LexiLearn.startLearnGroup(); });
    $('btn-mistake-drill').addEventListener('click', () => { navigate('quiz'); window.LexiLearn.startQuizSession('mistake'); });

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

    // Settings controls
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
    ['set-daily-goal', 'set-group-size', 'set-order-mode', 'set-quiz-mode'].forEach(id => $(id).addEventListener('change', onPlanSettingChange));

    $('set-auto-speak').addEventListener('change', (e) => { window.LexiStore.getState().settings.autoSpeak = e.target.checked; window.LexiStore.saveState(); });
    $('set-accent').addEventListener('change', (e) => { window.LexiStore.getState().settings.accent = e.target.value; window.LexiStore.saveState(); });

    // Plan A: Recovery Code Copy & Paste Restore
    $('btn-copy-recovery').addEventListener('click', async () => {
      const code = window.LexiStore.exportRecoveryCode();
      try {
        await navigator.clipboard.writeText(code);
      } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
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
        toast('已通过恢复码成功还原学习进度！');
      } catch (err) {
        toast('恢复失败：' + err.message);
      }
    });

    $('btn-export-data').addEventListener('click', () => {
      const blob = new Blob([window.LexiStore.exportJSON()], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `LexiLeap-进度备份-${window.LexiConfig.getDateKey(0)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('JSON 备份已导出');
    });

    $('input-import-data').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          window.LexiStore.importJSON(reader.result);
          $('modal-settings').classList.add('hidden');
          applyTheme();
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
      if (!confirm('确定要清空所有本地学习记录吗？')) return;
      window.LexiStore.resetAllData();
      $('modal-settings').classList.add('hidden');
      applyTheme();
      loadActiveBook('cet4').then(() => { navigate('home'); openOnboardingModal(); });
      toast('已重置全部数据');
    });

    // Browse search & filters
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

    // Add custom word
    $('btn-open-add-word').addEventListener('click', () => { $('form-add-word').reset(); $('modal-add-word').classList.remove('hidden'); });
    $('form-add-word').addEventListener('submit', (e) => {
      e.preventDefault();
      const obj = window.LexiStore.addCustomWord({
        w: $('input-w').value, ph: $('input-ph').value, pos: $('input-pos').value,
        cn: $('input-cn').value, en: $('input-en').value, zh: $('input-zh').value
      }, $('input-queue-now').checked);
      $('modal-add-word').classList.add('hidden');
      toast(`已保存生词「${obj.w}」`);
      if (currentView === 'browse') renderBrowseList(true);
      refreshHome();
    });

    // Modals close
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => $(btn.dataset.closeModal).classList.add('hidden'));
    });
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop && backdrop.id !== 'modal-onboarding') backdrop.classList.add('hidden');
      });
    });

    window.LexiLearn.bindLearnEvents();
    window.LexiFrogGame.bindFrogGameEvents();
    window.LexiPoster.bindPosterEvents();
  }

  window.LexiApp = { navigate, refreshHome, toast };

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

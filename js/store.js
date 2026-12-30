/* ==========================================================================
   LexiLeap 2.0 Store:
   - Strict real calendar date tracking (same day reopen NEVER increments days)
   - Daily goals 10/20/40/80/100 & Group sizes 10/20 & Quiz mode (group / daily)
   - Anti-snowball Ebbinghaus curve (1d -> 3d -> 7d -> 15d -> 30d -> graduated)
   - Strict deduplication between due review & mistake notebook + daily cap
   - Trash ("已斩词") permanent exclusion with Undo & restore
   - Mistake notebook populated ONLY from quiz & frog-game wrong answers
   ========================================================================== */
(function () {
  const STORAGE_KEY = 'lexileap_state_v2';
  const loadedScripts = {};

  function defaultBookProgress() {
    return {
      words: {},          // w -> { stage, interval, nextReview, lastSeen, wrongs, mistakeStreak, inMistake, starred, trashed, learnedDate }
      customWords: [],
      dailyPlans: {},     // YYYY-MM-DD -> { goal, groupSize, queue, learned, testedGroups: [], quizDone, quizAcc, quizWrong, newCount, reviewCount }
      activeDates: []     // Distinct real calendar YYYY-MM-DD dates when user opened this book
    };
  }

  function createEmptyState() {
    return {
      version: 2,
      onboarded: false,
      activeBook: 'cet4',
      settings: {
        dailyGoal: 20,         // 10 | 20 | 40 | 80 | 100
        groupSize: 10,         // 10 | 20
        shuffleOrder: true,
        quizMode: 'group',     // 'group' (随组快测) | 'daily' (今日统一小测)
        themeMode: 'system',   // 'light' | 'dark' | 'system'
        accent: 'en-US',
        speed: 1.0,
        autoSpeak: true,
        micScoring: false,
        includeSpelling: true,
        clozeMode: false
      },
      checkins: {}, // YYYY-MM-DD -> { count, acc, bookId }
      frogChallenge: {
        streak: 0,
        bestStreak: 0,
        lastWonDate: null,
        officialPlayedDate: null,   // Records if today's 1 official attempt was used
        reviveUsedDate: null,       // Records if today's 1 mock-share revive was used
        equippedAccessory: 'none',
        selectedSkin: 'classic',
        history: {}
      },
      books: {
        cet4: defaultBookProgress(),
        cet6: defaultBookProgress(),
        kaoyan: defaultBookProgress(),
        toefl: defaultBookProgress()
      }
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createEmptyState();
      const parsed = JSON.parse(raw);
      const base = createEmptyState();
      return {
        ...base,
        ...parsed,
        settings: { ...base.settings, ...(parsed.settings || {}) },
        frogChallenge: { ...base.frogChallenge, ...(parsed.frogChallenge || {}) },
        books: {
          cet4: { ...defaultBookProgress(), ...(parsed.books?.cet4 || {}) },
          cet6: { ...defaultBookProgress(), ...(parsed.books?.cet6 || {}) },
          kaoyan: { ...defaultBookProgress(), ...(parsed.books?.kaoyan || {}) },
          toefl: { ...defaultBookProgress(), ...(parsed.books?.toefl || {}) }
        }
      };
    } catch (e) {
      return createEmptyState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('localStorage save failed:', e);
    }
  }

  function ensureLexiconLoaded(bookId) {
    return new Promise((resolve, reject) => {
      window.LEXILEAP_LEXICONS = window.LEXILEAP_LEXICONS || {};
      if (Array.isArray(window.LEXILEAP_LEXICONS[bookId])) {
        resolve(window.LEXILEAP_LEXICONS[bookId]);
        return;
      }
      if (loadedScripts[bookId]) {
        loadedScripts[bookId].then(resolve, reject);
        return;
      }
      const meta = window.LexiConfig.BOOKS[bookId];
      if (!meta) return reject(new Error('Unknown book: ' + bookId));

      const promise = new Promise((res, rej) => {
        const script = document.createElement('script');
        script.src = meta.file;
        script.async = true;
        script.onload = () => {
          if (Array.isArray(window.LEXILEAP_LEXICONS[bookId])) res(window.LEXILEAP_LEXICONS[bookId]);
          else rej(new Error('Empty lexicon: ' + bookId));
        };
        script.onerror = () => rej(new Error('Failed to load script: ' + meta.file));
        document.head.appendChild(script);
      });
      loadedScripts[bookId] = promise;
      promise.then(resolve, reject);
    });
  }

  function getBookState(bookId = state.activeBook) {
    if (!state.books[bookId]) state.books[bookId] = defaultBookProgress();
    return state.books[bookId];
  }

  /**
   * Record real calendar date open once per distinct YYYY-MM-DD
   * Reopening the HTML file 100 times on the same calendar date NEVER increments days!
   */
  function touchActiveDate(bookId = state.activeBook) {
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    if (!Array.isArray(bState.activeDates)) bState.activeDates = [];
    if (!bState.activeDates.includes(today)) {
      bState.activeDates.push(today);
      bState.activeDates.sort();
      saveState();
    }
  }

  function getBookStudyDays(bookId = state.activeBook) {
    const bState = getBookState(bookId);
    const dates = Array.isArray(bState.activeDates) ? bState.activeDates : [];
    return Math.max(1, dates.length);
  }

  function getAllWordsForBook(bookId = state.activeBook) {
    const builtIn = (window.LEXILEAP_LEXICONS && window.LEXILEAP_LEXICONS[bookId]) || [];
    const custom = getBookState(bookId).customWords || [];
    return custom.length ? [...custom, ...builtIn] : builtIn;
  }

  function findWordObj(wordStr, bookId = state.activeBook) {
    return getAllWordsForBook(bookId).find(item => item.w === wordStr) || null;
  }

  function getEffectiveGroupSize() {
    const g = state.settings.groupSize || 10;
    const goal = state.settings.dailyGoal || 20;
    return Math.min(g, goal);
  }

  /**
   * Build or retrieve today's deduplicated learning plan.
   * Preserves already-learned progress within the same real calendar date.
   * Enforces anti-snowball review cap (<= dailyGoal) & skips trashed words.
   */
  function getTodayPlan(bookId = state.activeBook, forceRebuild = false) {
    touchActiveDate(bookId);
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    const existing = bState.dailyPlans[today];
    const goal = state.settings.dailyGoal || 20;
    const groupSize = getEffectiveGroupSize();

    if (existing && !forceRebuild && existing.goal === goal && existing.queue.length > 0) {
      if (existing.groupSize !== groupSize) {
        existing.groupSize = groupSize;
        saveState();
      }
      return existing;
    }

    const allWords = getAllWordsForBook(bookId);
    if (!allWords.length) {
      return {
        goal,
        groupSize,
        queue: [],
        learned: [],
        testedGroups: [],
        quizDone: false,
        quizAcc: 0,
        quizWrong: [],
        newCount: 0,
        reviewCount: 0
      };
    }

    const preserveLearned = existing ? existing.learned.slice() : [];
    const preserveTestedGroups = existing ? (existing.testedGroups || []).slice() : [];
    const preserveQuizDone = existing ? existing.quizDone : false;
    const preserveQuizAcc = existing ? existing.quizAcc : 0;
    const preserveQuizWrong = existing ? (existing.quizWrong || []) : [];

    // 1. Collect due reviews with STRICT deduplication (Mistake priority -> Due SRS)
    // Skip any word marked as trashed (已斩词) or already studied today
    const dueMistakes = [];
    const dueSrs = [];
    const starredNew = [];
    const seenDue = new Set(preserveLearned);

    for (const [w, rec] of Object.entries(bState.words)) {
      if (rec.trashed || seenDue.has(w)) continue;
      if (rec.inMistake && rec.lastSeen !== today) {
        dueMistakes.push({ w, nextReview: rec.nextReview || today });
        seenDue.add(w);
      } else if (rec.nextReview && rec.nextReview <= today && rec.lastSeen !== today) {
        dueSrs.push({ w, nextReview: rec.nextReview });
        seenDue.add(w);
      } else if (rec.starred && !rec.learnedDate) {
        starredNew.push(w);
      }
    }

    // Sort oldest due reviews first, cap daily review load to prevent snowballing
    dueSrs.sort((a, b) => a.nextReview.localeCompare(b.nextReview));
    const maxReviewCap = Math.min(dueMistakes.length + dueSrs.length, goal);
    const reviewWords = [
      ...dueMistakes.map(x => x.w),
      ...dueSrs.map(x => x.w)
    ].slice(0, maxReviewCap);

    const queueSet = new Set([...preserveLearned, ...reviewWords]);

    // 2. Fill new words up to dailyGoal (starred unlearned first, skip trashed)
    const learnedNewToday = preserveLearned.filter(w => {
      const r = bState.words[w];
      return !r || r.learnedDate === today;
    }).length;
    const needNew = Math.max(0, goal - learnedNewToday);

    const newPicked = [];
    for (const w of starredNew) {
      if (!queueSet.has(w) && newPicked.length < needNew) {
        newPicked.push(w);
        queueSet.add(w);
      }
    }

    let pool = allWords.filter(item => {
      const r = bState.words[item.w];
      return !r?.trashed && !r?.learnedDate && !queueSet.has(item.w);
    });
    if (state.settings.shuffleOrder) {
      pool = window.LexiConfig.shuffle(pool);
    }

    for (let i = 0; i < pool.length && newPicked.length < needNew; i++) {
      newPicked.push(pool[i].w);
      queueSet.add(pool[i].w);
    }

    const queue = Array.from(new Set([...preserveLearned, ...reviewWords, ...newPicked]));
    const plan = {
      goal,
      groupSize,
      queue,
      learned: preserveLearned.filter(w => queue.includes(w)),
      testedGroups: preserveTestedGroups,
      quizDone: preserveQuizDone,
      quizAcc: preserveQuizAcc,
      quizWrong: preserveQuizWrong,
      reviewCount: reviewWords.length,
      newCount: Math.max(0, queue.length - reviewWords.length)
    };

    bState.dailyPlans[today] = plan;
    saveState();
    return plan;
  }

  /**
   * Partition today's queue into groups of groupSize (10 or 20)
   */
  function getTodayGroups(bookId = state.activeBook) {
    const plan = getTodayPlan(bookId);
    const gSize = getEffectiveGroupSize();
    const groups = [];
    for (let i = 0; i < plan.queue.length; i += gSize) {
      const words = plan.queue.slice(i, i + gSize);
      const doneWords = words.filter(w => plan.learned.includes(w));
      groups.push({
        index: groups.length,
        words,
        doneCount: doneWords.length,
        total: words.length,
        completed: words.length > 0 && doneWords.length >= words.length,
        tested: (plan.testedGroups || []).includes(groups.length)
      });
    }
    return groups;
  }

  function getNextUnfinishedGroupIndex(bookId = state.activeBook) {
    const groups = getTodayGroups(bookId);
    const idx = groups.findIndex(g => !g.completed);
    return idx === -1 ? Math.max(0, groups.length - 1) : idx;
  }

  /**
   * Called when a word completes its in-group repetition cycle (reached "认识").
   * Spacing rule based on the FIRST impression choice in this session:
   * - First study: forgot/vague -> 1 day; known -> 3 days
   * - Subsequent review: known -> Ebbinghaus step up (1 -> 3 -> 7 -> 15 -> 30 -> graduated)
   *                      forgot/vague -> reset to 1 day
   * Note: Does NOT add to mistake notebook (only quizzes & frog challenge add mistakes!)
   */
  function completeWordStudy(wordStr, firstChoiceGrade, bookId = state.activeBook) {
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    const prev = bState.words[wordStr];
    const isFirstTimeEver = !prev || !prev.learnedDate;

    const rec = prev ? { ...prev } : {
      stage: 0,
      interval: 0,
      nextReview: today,
      lastSeen: null,
      wrongs: 0,
      mistakeStreak: 0,
      inMistake: false,
      starred: false,
      trashed: false,
      learnedDate: today
    };

    const ebbinghausLadder = [1, 3, 7, 15, 30];

    if (isFirstTimeEver) {
      rec.learnedDate = today;
      if (firstChoiceGrade === 'known') {
        rec.stage = 2;
        rec.interval = 3;
      } else {
        rec.stage = 1;
        rec.interval = 1;
      }
      rec.nextReview = window.LexiConfig.getDateKey(rec.interval);
    } else {
      if (firstChoiceGrade === 'known') {
        const nextStage = (rec.stage || 1) + 1;
        if (nextStage > ebbinghausLadder.length) {
          // Completed 30-day review -> Auto-graduated (prevents eternal snowball!)
          rec.stage = nextStage;
          rec.interval = 999;
          rec.nextReview = null;
          rec.trashed = true;
        } else {
          rec.stage = nextStage;
          rec.interval = ebbinghausLadder[nextStage - 1];
          rec.nextReview = window.LexiConfig.getDateKey(rec.interval);
        }
      } else {
        rec.stage = 1;
        rec.interval = 1;
        rec.nextReview = window.LexiConfig.getDateKey(1);
      }
    }

    rec.lastSeen = today;
    bState.words[wordStr] = rec;

    const plan = getTodayPlan(bookId);
    if (!plan.learned.includes(wordStr)) {
      plan.learned.push(wordStr);
    }
    saveState();
    return rec;
  }

  /**
   * Trash icon (🗑️): Permanently mastered, never appears in review or quiz again
   */
  function trashWord(wordStr, bookId = state.activeBook) {
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    const prevSnapshot = bState.words[wordStr] ? { ...bState.words[wordStr] } : null;

    bState.words[wordStr] = {
      ...(prevSnapshot || {}),
      stage: 6,
      interval: 999,
      nextReview: null,
      lastSeen: today,
      inMistake: false,
      trashed: true,
      learnedDate: prevSnapshot?.learnedDate || today
    };

    const plan = getTodayPlan(bookId);
    if (plan.queue.includes(wordStr) && !plan.learned.includes(wordStr)) {
      plan.learned.push(wordStr);
    }
    saveState();
    return prevSnapshot;
  }

  function restoreTrashedWord(wordStr, prevSnapshot = null, bookId = state.activeBook) {
    const bState = getBookState(bookId);
    if (prevSnapshot) {
      bState.words[wordStr] = { ...prevSnapshot, trashed: false };
    } else if (bState.words[wordStr]) {
      bState.words[wordStr].trashed = false;
      bState.words[wordStr].stage = 0;
      bState.words[wordStr].nextReview = window.LexiConfig.getDateKey(0);
    }
    const plan = getTodayPlan(bookId);
    plan.learned = plan.learned.filter(w => w !== wordStr);
    saveState();
  }

  /**
   * Quiz & Frog Challenge Outcome:
   * Wrong answers enter Mistake Notebook with 1-day priority review.
   * 2 consecutive correct answers graduate the word from Mistake Notebook.
   */
  function recordQuizOutcome(wordStr, isCorrect, bookId = state.activeBook) {
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    const rec = bState.words[wordStr] || {
      stage: 1,
      interval: 1,
      nextReview: window.LexiConfig.getDateKey(1),
      lastSeen: today,
      wrongs: 0,
      mistakeStreak: 0,
      inMistake: false,
      starred: false,
      trashed: false,
      learnedDate: today
    };

    rec.lastSeen = today;
    if (!isCorrect) {
      rec.wrongs = (rec.wrongs || 0) + 1;
      rec.inMistake = true;
      rec.mistakeStreak = 0;
      rec.trashed = false;
      rec.stage = 1;
      rec.interval = 1;
      rec.nextReview = window.LexiConfig.getDateKey(1);
    } else if (rec.inMistake) {
      rec.mistakeStreak = (rec.mistakeStreak || 0) + 1;
      if (rec.mistakeStreak >= 2) {
        rec.inMistake = false;
      }
    }

    bState.words[wordStr] = rec;
    saveState();
  }

  function completeQuizAndCheckin({ mode, groupIdx, accuracy, wrongWords, totalTested }, bookId = state.activeBook) {
    const today = window.LexiConfig.getDateKey(0);
    const plan = getTodayPlan(bookId);

    if (mode === 'group' && typeof groupIdx === 'number') {
      if (!Array.isArray(plan.testedGroups)) plan.testedGroups = [];
      if (!plan.testedGroups.includes(groupIdx)) plan.testedGroups.push(groupIdx);
    }

    const allGroupsDone = plan.queue.length > 0 && plan.learned.length >= plan.queue.length;
    if (mode === 'daily' || (mode === 'group' && allGroupsDone)) {
      plan.quizDone = true;
      plan.quizAcc = accuracy;
      plan.quizWrong = wrongWords;
      state.checkins[today] = {
        count: Math.max(plan.learned.length, totalTested),
        acc: accuracy,
        bookId
      };
    } else if (mode === 'group') {
      // Update partial accuracy record for today without lighting final check-in until all groups finish
      plan.quizAcc = accuracy;
      plan.quizWrong = Array.from(new Set([...(plan.quizWrong || []), ...wrongWords]));
    }
    saveState();
    return plan.quizDone;
  }

  function toggleStarWord(wordStr, bookId = state.activeBook) {
    const bState = getBookState(bookId);
    const rec = bState.words[wordStr] || {
      stage: 0, interval: 0, nextReview: window.LexiConfig.getDateKey(0),
      lastSeen: null, wrongs: 0, mistakeStreak: 0, inMistake: false, starred: false, trashed: false, learnedDate: null
    };
    rec.starred = !rec.starred;
    bState.words[wordStr] = rec;

    if (rec.starred && !rec.trashed) {
      const plan = getTodayPlan(bookId);
      if (!plan.queue.includes(wordStr)) {
        plan.queue.push(wordStr);
        plan.reviewCount += 1;
      }
    }
    saveState();
    return rec.starred;
  }

  function addCustomWord(wordObj, queueNow = true, bookId = state.activeBook) {
    const bState = getBookState(bookId);
    const w = wordObj.w.trim();
    const cleanObj = {
      w,
      ph: wordObj.ph.trim() || '',
      pos: wordObj.pos.trim() || 'custom',
      cn: wordObj.cn.trim(),
      en: wordObj.en.trim() || `I learned the word "${w}" today.`,
      zh: wordObj.zh.trim() || `我今天学会了单词“${w}”。`,
      custom: true
    };
    bState.customWords = bState.customWords.filter(item => item.w.toLowerCase() !== w.toLowerCase());
    bState.customWords.unshift(cleanObj);

    if (queueNow) {
      bState.words[w] = {
        ...(bState.words[w] || {}),
        starred: true,
        trashed: false,
        nextReview: window.LexiConfig.getDateKey(0)
      };
      const plan = getTodayPlan(bookId);
      if (!plan.queue.includes(w)) {
        plan.queue.unshift(w);
        plan.newCount += 1;
      }
    }
    saveState();
    return cleanObj;
  }

  function getMistakeWords(bookId = state.activeBook) {
    const bState = getBookState(bookId);
    const list = [];
    for (const [w, rec] of Object.entries(bState.words)) {
      if (rec.inMistake && !rec.trashed) {
        const obj = findWordObj(w, bookId);
        if (obj) list.push({ ...obj, rec });
      }
    }
    return list.sort((a, b) => (b.rec.wrongs || 0) - (a.rec.wrongs || 0));
  }

  function removeMistakeWord(wordStr, bookId = state.activeBook) {
    const bState = getBookState(bookId);
    if (bState.words[wordStr]) {
      bState.words[wordStr].inMistake = false;
      bState.words[wordStr].mistakeStreak = 2;
      saveState();
    }
  }

  function getCheckinStreak() {
    let streak = 0;
    const today = window.LexiConfig.getDateKey(0);
    const yesterday = window.LexiConfig.getDateKey(-1);
    let offset = state.checkins[today] ? 0 : (state.checkins[yesterday] ? -1 : null);
    if (offset === null) return 0;
    while (state.checkins[window.LexiConfig.getDateKey(offset)]) {
      streak++;
      offset--;
    }
    return streak;
  }

  function getBookMasteryStats(bookId = state.activeBook) {
    const total = window.LexiConfig.BOOKS[bookId]?.count || 1;
    const bState = getBookState(bookId);
    let learned = 0;
    let trashed = 0;
    let starred = 0;
    for (const rec of Object.values(bState.words)) {
      if (rec.learnedDate || rec.trashed) learned++;
      if (rec.trashed) trashed++;
      if (rec.starred && !rec.trashed) starred++;
    }
    return {
      total,
      learned,
      trashed,
      starred,
      pct: Math.min(100, Math.round((learned / total) * 1000) / 10)
    };
  }

  /**
   * Frog Challenge Word Pool Builder
   * mode: 'official' | 'warmup_random' | 'warmup_mistake'
   */
  function buildFrogChallengePool(bookId = state.activeBook, mode = 'official') {
    const yesterday = window.LexiConfig.getDateKey(-1);
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    const allWords = getAllWordsForBook(bookId).filter(item => !bState.words[item.w]?.trashed);

    const picked = [];
    const seen = new Set();
    const counts = { yesterday: 0, mistake: 0, recent: 0, warmup: 0 };

    const pushWord = (w, bucket) => {
      if (picked.length >= 15 || seen.has(w)) return;
      const obj = findWordObj(w, bookId);
      if (obj) {
        seen.add(w);
        picked.push(obj);
        counts[bucket]++;
      }
    };

    if (mode === 'warmup_mistake') {
      getMistakeWords(bookId).forEach(item => pushWord(item.w, 'mistake'));
    } else if (mode === 'official') {
      // 1. Yesterday's learned words
      const yPlan = bState.dailyPlans[yesterday];
      if (yPlan && yPlan.learned) {
        window.LexiConfig.shuffle(yPlan.learned).forEach(w => pushWord(w, 'yesterday'));
      }
      for (const [w, rec] of Object.entries(bState.words)) {
        if (!rec.trashed && (rec.learnedDate === yesterday || rec.lastSeen === yesterday)) {
          pushWord(w, 'yesterday');
        }
      }
      // 2. Mistake notebook
      getMistakeWords(bookId).forEach(item => pushWord(item.w, 'mistake'));
      // 3. Today / Recent learned
      const tPlan = bState.dailyPlans[today];
      if (tPlan && tPlan.learned) {
        window.LexiConfig.shuffle(tPlan.learned).forEach(w => pushWord(w, 'recent'));
      }
      for (const [w, rec] of Object.entries(bState.words)) {
        if (!rec.trashed && rec.learnedDate) pushWord(w, 'recent');
      }
    }

    // Fill remainder up to 15 from current lexicon
    if (picked.length < 15 && allWords.length > 0) {
      const sample = window.LexiConfig.shuffle(allWords.slice(0, Math.min(allWords.length, 800)));
      for (const item of sample) {
        pushWord(item.w, 'warmup');
        if (picked.length >= 15) break;
      }
    }

    const parts = [];
    if (counts.yesterday) parts.push(`昨日已学 ${counts.yesterday} 词`);
    if (counts.mistake) parts.push(`错题巩固 ${counts.mistake} 词`);
    if (counts.recent) parts.push(`近期所学 ${counts.recent} 词`);
    if (counts.warmup) parts.push(`词库热身 ${counts.warmup} 词`);

    return {
      words: window.LexiConfig.shuffle(picked),
      summary: parts.join(' + ') || '当前词库热身 15 词',
      counts
    };
  }

  function hasUsedOfficialChallengeToday() {
    const today = window.LexiConfig.getDateKey(0);
    return state.frogChallenge.officialPlayedDate === today;
  }

  function markOfficialChallengeStarted() {
    state.frogChallenge.officialPlayedDate = window.LexiConfig.getDateKey(0);
    saveState();
  }

  function recordFrogChallengeWin(cleared, combo) {
    const today = window.LexiConfig.getDateKey(0);
    const yesterday = window.LexiConfig.getDateKey(-1);
    const fc = state.frogChallenge;

    let newlyUnlocked = null;
    if (fc.lastWonDate !== today) {
      const prevStreak = fc.streak || 0;
      fc.streak = fc.lastWonDate === yesterday ? prevStreak + 1 : 1;
      fc.lastWonDate = today;
      fc.bestStreak = Math.max(fc.bestStreak || 0, fc.streak);

      const hit = window.LexiConfig.MILESTONES.find(m => m.days > 0 && m.days === fc.streak);
      if (hit) {
        newlyUnlocked = hit;
        fc.equippedAccessory = hit.id;
        if (hit.skinId) fc.selectedSkin = hit.skinId;
      }
    }

    fc.history[today] = { won: true, cleared, combo };
    saveState();
    return { streak: fc.streak, newlyUnlocked };
  }

  function canReviveFrogToday() {
    return state.frogChallenge.reviveUsedDate !== window.LexiConfig.getDateKey(0);
  }

  function consumeFrogReviveToday() {
    state.frogChallenge.reviveUsedDate = window.LexiConfig.getDateKey(0);
    saveState();
  }

  function getUnlockedMilestones() {
    const maxDays = Math.max(state.frogChallenge.streak || 0, state.frogChallenge.bestStreak || 0);
    return window.LexiConfig.MILESTONES.filter(m => m.days <= maxDays);
  }

  function getHighestTitle() {
    const unlocked = getUnlockedMilestones();
    const top = unlocked[unlocked.length - 1] || window.LexiConfig.MILESTONES[0];
    const maxDays = Math.max(state.frogChallenge.streak || 0, state.frogChallenge.bestStreak || 0);
    if (maxDays >= 37) {
      const stars = Math.floor((maxDays - 30) / 7);
      return `${top.badge} ★${stars}`;
    }
    return top.badge;
  }

  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }

  function importJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || !parsed.books) {
      throw new Error('备份文件格式不正确');
    }
    state = { ...createEmptyState(), ...parsed, onboarded: true };
    saveState();
  }

  function resetAllData() {
    state = createEmptyState();
    saveState();
  }

  window.LexiStore = {
    getState: () => state,
    saveState,
    ensureLexiconLoaded,
    getBookState,
    touchActiveDate,
    getBookStudyDays,
    getAllWordsForBook,
    findWordObj,
    getEffectiveGroupSize,
    getTodayPlan,
    getTodayGroups,
    getNextUnfinishedGroupIndex,
    completeWordStudy,
    trashWord,
    restoreTrashedWord,
    recordQuizOutcome,
    completeQuizAndCheckin,
    toggleStarWord,
    addCustomWord,
    getMistakeWords,
    removeMistakeWord,
    getCheckinStreak,
    getBookMasteryStats,
    buildFrogChallengePool,
    hasUsedOfficialChallengeToday,
    markOfficialChallengeStarted,
    recordFrogChallengeWin,
    canReviveFrogToday,
    consumeFrogReviveToday,
    getUnlockedMilestones,
    getHighestTitle,
    exportJSON,
    importJSON,
    resetAllData
  };
})();

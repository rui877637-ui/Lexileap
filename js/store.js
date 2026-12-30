/* ==========================================================================
   LexiLeap 4.0 Store:
   - Seamlessly preserves existing v2/v3 localStorage data (same STORAGE_KEY)
   - Frog challenge: 3 attempts/day + 1 share-to-continue revive/day (no warmup)
   - Appearance: clean light / dark 2-mode (migrates legacy 'system' smoothly)
   - Plan A persistence: navigator.storage.persist() + 1-click Recovery Code + JSON
   ========================================================================== */
(function () {
  const STORAGE_KEY = 'lexileap_state_v2'; // Kept identical so GitHub Pages upgrade preserves all user data!
  const MAX_DAILY_FROG_ATTEMPTS = 3;
  const loadedScripts = {};

  function defaultBookProgress() {
    return {
      words: {},
      customWords: [],
      dailyPlans: {},
      activeDates: []
    };
  }

  function createEmptyState() {
    return {
      version: 4,
      onboarded: false,
      activeBook: 'cet4',
      settings: {
        dailyGoal: 20,
        groupSize: 10,
        shuffleOrder: true,
        quizMode: 'group',
        themeMode: 'light', // 'light' | 'dark'
        accent: 'en-US',
        speed: 1.0,
        autoSpeak: true,
        micScoring: false,
        includeSpelling: true,
        clozeMode: false
      },
      checkins: {},
      frogChallenge: {
        streak: 0,
        bestStreak: 0,
        lastWonDate: null,
        dailyAttemptsDate: null,
        dailyAttemptsCount: 0,
        reviveUsedDate: null,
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
      const merged = {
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

      // Smoothly migrate legacy 'system' themeMode into explicit 'light' or 'dark'
      if (merged.settings.themeMode !== 'light' && merged.settings.themeMode !== 'dark') {
        const prefersDark = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        merged.settings.themeMode = prefersDark ? 'dark' : 'light';
      }

      // Smoothly migrate legacy single officialPlayedDate to 3-attempts counter
      const today = window.LexiConfig.getDateKey(0);
      if (!merged.frogChallenge.dailyAttemptsDate && merged.frogChallenge.officialPlayedDate === today) {
        merged.frogChallenge.dailyAttemptsDate = today;
        merged.frogChallenge.dailyAttemptsCount = 1;
      }
      return merged;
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

  // Request browser persistent storage (Plan A: helps prevent automatic eviction)
  async function requestPersistentStorage() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        return await navigator.storage.persist();
      }
    } catch (e) {}
    return false;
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
      return { goal, groupSize, queue: [], learned: [], testedGroups: [], quizDone: false, quizAcc: 0, quizWrong: [], newCount: 0, reviewCount: 0 };
    }

    const preserveLearned = existing ? existing.learned.slice() : [];
    const preserveTestedGroups = existing ? (existing.testedGroups || []).slice() : [];
    const preserveQuizDone = existing ? existing.quizDone : false;
    const preserveQuizAcc = existing ? existing.quizAcc : 0;
    const preserveQuizWrong = existing ? (existing.quizWrong || []) : [];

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

    dueSrs.sort((a, b) => a.nextReview.localeCompare(b.nextReview));
    const maxReviewCap = Math.min(dueMistakes.length + dueSrs.length, goal);
    const reviewWords = [...dueMistakes.map(x => x.w), ...dueSrs.map(x => x.w)].slice(0, maxReviewCap);
    const queueSet = new Set([...preserveLearned, ...reviewWords]);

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
    if (state.settings.shuffleOrder) pool = window.LexiConfig.shuffle(pool);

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

  function completeWordStudy(wordStr, firstChoiceGrade, bookId = state.activeBook) {
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    const prev = bState.words[wordStr];
    const isFirstTimeEver = !prev || !prev.learnedDate;

    const rec = prev ? { ...prev } : {
      stage: 0, interval: 0, nextReview: today, lastSeen: null, wrongs: 0,
      mistakeStreak: 0, inMistake: false, starred: false, trashed: false, learnedDate: today
    };

    const ebbinghausLadder = [1, 3, 7, 15, 30];
    if (isFirstTimeEver) {
      rec.learnedDate = today;
      if (firstChoiceGrade === 'known') { rec.stage = 2; rec.interval = 3; }
      else { rec.stage = 1; rec.interval = 1; }
      rec.nextReview = window.LexiConfig.getDateKey(rec.interval);
    } else {
      if (firstChoiceGrade === 'known') {
        const nextStage = (rec.stage || 1) + 1;
        if (nextStage > ebbinghausLadder.length) {
          rec.stage = nextStage; rec.interval = 999; rec.nextReview = null; rec.trashed = true;
        } else {
          rec.stage = nextStage; rec.interval = ebbinghausLadder[nextStage - 1];
          rec.nextReview = window.LexiConfig.getDateKey(rec.interval);
        }
      } else {
        rec.stage = 1; rec.interval = 1; rec.nextReview = window.LexiConfig.getDateKey(1);
      }
    }

    rec.lastSeen = today;
    bState.words[wordStr] = rec;

    const plan = getTodayPlan(bookId);
    if (!plan.learned.includes(wordStr)) plan.learned.push(wordStr);
    saveState();
    return rec;
  }

  function trashWord(wordStr, bookId = state.activeBook) {
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    const prevSnapshot = bState.words[wordStr] ? { ...bState.words[wordStr] } : null;

    bState.words[wordStr] = {
      ...(prevSnapshot || {}),
      stage: 6, interval: 999, nextReview: null, lastSeen: today,
      inMistake: false, trashed: true, learnedDate: prevSnapshot?.learnedDate || today
    };

    const plan = getTodayPlan(bookId);
    if (plan.queue.includes(wordStr) && !plan.learned.includes(wordStr)) plan.learned.push(wordStr);
    saveState();
    return prevSnapshot;
  }

  function restoreTrashedWord(wordStr, prevSnapshot = null, bookId = state.activeBook) {
    const bState = getBookState(bookId);
    if (prevSnapshot) bState.words[wordStr] = { ...prevSnapshot, trashed: false };
    else if (bState.words[wordStr]) {
      bState.words[wordStr].trashed = false;
      bState.words[wordStr].stage = 0;
      bState.words[wordStr].nextReview = window.LexiConfig.getDateKey(0);
    }
    const plan = getTodayPlan(bookId);
    plan.learned = plan.learned.filter(w => w !== wordStr);
    saveState();
  }

  function recordQuizOutcome(wordStr, isCorrect, bookId = state.activeBook) {
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    const rec = bState.words[wordStr] || {
      stage: 1, interval: 1, nextReview: window.LexiConfig.getDateKey(1), lastSeen: today,
      wrongs: 0, mistakeStreak: 0, inMistake: false, starred: false, trashed: false, learnedDate: today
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
      if (rec.mistakeStreak >= 2) rec.inMistake = false;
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
      state.checkins[today] = { count: Math.max(plan.learned.length, totalTested), acc: accuracy, bookId };
    } else if (mode === 'group') {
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
      bState.words[w] = { ...(bState.words[w] || {}), starred: true, trashed: false, nextReview: window.LexiConfig.getDateKey(0) };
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
    let learned = 0, trashed = 0, starred = 0;
    for (const rec of Object.values(bState.words)) {
      if (rec.learnedDate || rec.trashed) learned++;
      if (rec.trashed) trashed++;
      if (rec.starred && !rec.trashed) starred++;
    }
    return { total, learned, trashed, starred, pct: Math.min(100, Math.round((learned / total) * 1000) / 10) };
  }

  /**
   * 4.0 Frog Challenge Pool (15 words: Yesterday -> Mistakes -> Recent -> Lexicon)
   */
  function buildFrogChallengePool(bookId = state.activeBook) {
    const yesterday = window.LexiConfig.getDateKey(-1);
    const today = window.LexiConfig.getDateKey(0);
    const bState = getBookState(bookId);
    const allWords = getAllWordsForBook(bookId).filter(item => !bState.words[item.w]?.trashed);

    const picked = [];
    const seen = new Set();
    const counts = { yesterday: 0, mistake: 0, recent: 0, random: 0 };

    const pushWord = (w, bucket) => {
      if (picked.length >= 15 || seen.has(w)) return;
      const obj = findWordObj(w, bookId);
      if (obj) {
        seen.add(w);
        picked.push(obj);
        counts[bucket]++;
      }
    };

    const yPlan = bState.dailyPlans[yesterday];
    if (yPlan && yPlan.learned) window.LexiConfig.shuffle(yPlan.learned).forEach(w => pushWord(w, 'yesterday'));
    for (const [w, rec] of Object.entries(bState.words)) {
      if (!rec.trashed && (rec.learnedDate === yesterday || rec.lastSeen === yesterday)) pushWord(w, 'yesterday');
    }

    getMistakeWords(bookId).forEach(item => pushWord(item.w, 'mistake'));

    const tPlan = bState.dailyPlans[today];
    if (tPlan && tPlan.learned) window.LexiConfig.shuffle(tPlan.learned).forEach(w => pushWord(w, 'recent'));
    for (const [w, rec] of Object.entries(bState.words)) {
      if (!rec.trashed && rec.learnedDate) pushWord(w, 'recent');
    }

    if (picked.length < 15 && allWords.length > 0) {
      const sample = window.LexiConfig.shuffle(allWords.slice(0, Math.min(allWords.length, 800)));
      for (const item of sample) {
        pushWord(item.w, 'random');
        if (picked.length >= 15) break;
      }
    }

    const parts = [];
    if (counts.yesterday) parts.push(`昨日 ${counts.yesterday}`);
    if (counts.mistake) parts.push(`错题 ${counts.mistake}`);
    if (counts.recent) parts.push(`近期 ${counts.recent}`);
    if (counts.random) parts.push(`词库 ${counts.random}`);

    return {
      words: window.LexiConfig.shuffle(picked),
      summary: parts.join(' · ') || '词库 15 词',
      counts
    };
  }

  // Daily 3-attempt quota for Frog Challenge
  function getFrogRemainingAttempts() {
    const today = window.LexiConfig.getDateKey(0);
    const fc = state.frogChallenge;
    if (fc.dailyAttemptsDate !== today) return MAX_DAILY_FROG_ATTEMPTS;
    return Math.max(0, MAX_DAILY_FROG_ATTEMPTS - (fc.dailyAttemptsCount || 0));
  }

  function consumeFrogAttempt() {
    const today = window.LexiConfig.getDateKey(0);
    const fc = state.frogChallenge;
    if (fc.dailyAttemptsDate !== today) {
      fc.dailyAttemptsDate = today;
      fc.dailyAttemptsCount = 1;
    } else {
      fc.dailyAttemptsCount = Math.min(MAX_DAILY_FROG_ATTEMPTS, (fc.dailyAttemptsCount || 0) + 1);
    }
    saveState();
    return getFrogRemainingAttempts();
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

  // Plan A: Portable Recovery Code (Copy/Paste into WeChat/Notes for instant mobile restore)
  function exportRecoveryCode() {
    const json = JSON.stringify(state);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    bytes.forEach(b => { binary += String.fromCharCode(b); });
    return 'LEXI4-' + btoa(binary);
  }

  function importRecoveryCode(rawCode) {
    const trimmed = String(rawCode || '').trim();
    if (!trimmed.startsWith('LEXI4-')) {
      throw new Error('恢复码格式不正确（应以 LEXI4- 开头）');
    }
    const b64 = trimmed.slice(6);
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    importJSON(json);
  }

  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }

  function importJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || !parsed.books) {
      throw new Error('备份数据格式不正确');
    }
    state = { ...createEmptyState(), ...parsed, onboarded: true };
    if (state.settings.themeMode !== 'light' && state.settings.themeMode !== 'dark') {
      state.settings.themeMode = 'light';
    }
    saveState();
  }

  function resetAllData() {
    state = createEmptyState();
    saveState();
  }

  window.LexiStore = {
    MAX_DAILY_FROG_ATTEMPTS,
    getState: () => state,
    saveState,
    requestPersistentStorage,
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
    getFrogRemainingAttempts,
    consumeFrogAttempt,
    recordFrogChallengeWin,
    canReviveFrogToday,
    consumeFrogReviveToday,
    getUnlockedMilestones,
    getHighestTitle,
    exportRecoveryCode,
    importRecoveryCode,
    exportJSON,
    importJSON,
    resetAllData
  };
})();

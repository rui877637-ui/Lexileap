/* ==========================================================================
   LexiLeap 2.0 Speech Engine: US/UK TTS + Optional Microphone Follow-Read
   ========================================================================== */
(function () {
  const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  let activeRecognition = null;

  function speak(text, { accent = 'en-US', rate = 1.0 } = {}) {
    if (!text || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = accent;
      utter.rate = rate;

      const voices = window.speechSynthesis.getVoices() || [];
      const exact = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(accent.toLowerCase()));
      if (exact) utter.voice = exact;

      window.speechSynthesis.speak(utter);
    } catch (e) {
      console.warn('TTS unavailable:', e);
    }
  }

  function isRecognitionSupported() {
    return Boolean(SpeechRecognitionAPI);
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function scorePronunciation(targetWord, transcript) {
    const cleanTarget = targetWord.toLowerCase().replace(/[^a-z]/g, '');
    const tokens = transcript.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean);
    if (!tokens.length) return { score: 0, heard: transcript };

    let bestScore = 0;
    for (const tok of tokens) {
      if (tok === cleanTarget) { bestScore = 100; break; }
      const dist = levenshtein(cleanTarget, tok);
      const maxLen = Math.max(cleanTarget.length, tok.length, 1);
      const sim = Math.max(0, Math.round((1 - dist / maxLen) * 100));
      if (sim > bestScore) bestScore = sim;
    }

    const calibrated = bestScore === 100 ? 96 + Math.floor(Math.random() * 5) : Math.min(95, bestScore);
    return { score: calibrated, heard: transcript.trim() };
  }

  function stopRecognition() {
    if (activeRecognition) {
      try { activeRecognition.abort(); } catch (e) {}
      activeRecognition = null;
    }
  }

  function startFollowRead(targetWord, { accent = 'en-US', onStart, onResult, onError, onEnd } = {}) {
    if (!SpeechRecognitionAPI) {
      if (onError) onError('当前浏览器暂不支持麦克风语音识别，可继续使用标准朗读跟读。');
      return;
    }

    stopRecognition();
    const rec = new SpeechRecognitionAPI();
    activeRecognition = rec;
    rec.lang = accent;
    rec.interimResults = false;
    rec.maxAlternatives = 3;

    let gotResult = false;
    rec.onstart = () => { if (onStart) onStart(); };
    rec.onresult = (event) => {
      gotResult = true;
      const results = event.results[0];
      let best = { score: 0, heard: '' };
      for (let i = 0; i < results.length; i++) {
        const res = scorePronunciation(targetWord, results[i].transcript || '');
        if (res.score >= best.score) best = res;
      }
      if (onResult) onResult(best);
    };
    rec.onerror = (event) => {
      let msg = '语音识别中断，请重试。';
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        msg = '未授予麦克风权限（HTTPS 环境下允许后即可使用）。';
      } else if (event.error === 'no-speech') {
        msg = '未检测到声音，请靠近麦克风再试一次。';
      }
      if (onError) onError(msg);
    };
    rec.onend = () => {
      activeRecognition = null;
      if (onEnd) onEnd(gotResult);
    };

    try { rec.start(); } catch (e) { if (onError) onError('无法启动麦克风，请检查浏览器权限。'); }
  }

  window.LexiSpeech = {
    speak,
    isRecognitionSupported,
    startFollowRead,
    stopRecognition
  };
})();

/* ==========================================================================
   LexiLeap 6.0 Speech Engine (Plan A):
   1. Primary: Online Dictionary Natural Audio Stream (US type=2 / UK type=1)
      - Supports words & English sentences with native playbackRate speed
   2. Seamless Fallback: Smart High-Realism Local TTS Voice Selector
      - Prioritizes Neural / Natural / Enhanced / Siri / Google voices
      - Avoids robotic legacy voices when offline or audio stream unavailable
   ========================================================================== */
(function () {
  let currentAudio = null;
  let fallbackTimer = null;
  let speakToken = 0;

  const PREFERRED_VOICE_PATTERNS = [
    /online\s*\(natural\)/i,
    /natural/i,
    /neural/i,
    /enhanced/i,
    /premium/i,
    /siri/i,
    /google\s+(us|uk)\s+english/i,
    /\b(aria|jenny|guy|ana|libby|sonia|ryan|ava|allison|samantha|daniel|karen|moira|serena|martha|arthur)\b/i
  ];

  const AVOID_VOICE_PATTERNS = [
    /compact/i,
    /espeak/i,
    /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|ralph|kathy|junior)\b/i
  ];

  function scoreVoice(voice, accent) {
    if (!voice || !voice.lang) return -999;
    const target = accent.toLowerCase();
    const lang = voice.lang.toLowerCase().replace('_', '-');
    let score = 0;

    if (lang === target) score += 60;
    else if (lang.startsWith(target.slice(0, 5))) score += 50;
    else if (lang.startsWith('en-')) score += 15;
    else return -999;

    const name = `${voice.name || ''} ${voice.voiceURI || ''}`;
    for (let i = 0; i < PREFERRED_VOICE_PATTERNS.length; i++) {
      if (PREFERRED_VOICE_PATTERNS[i].test(name)) {
        score += (35 - i * 3);
      }
    }
    for (const pat of AVOID_VOICE_PATTERNS) {
      if (pat.test(name)) score -= 50;
    }
    if (voice.localService === false && /online|google|natural/i.test(name)) {
      score += 12;
    }
    return score;
  }

  function pickBestLocalVoice(accent = 'en-US') {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    let best = null;
    let bestScore = -999;
    for (const v of voices) {
      const s = scoreVoice(v, accent);
      if (s > bestScore) {
        bestScore = s;
        best = v;
      }
    }
    return bestScore > 0 ? best : null;
  }

  function stop() {
    speakToken++;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (currentAudio) {
      try {
        currentAudio.onplaying = null;
        currentAudio.onerror = null;
        currentAudio.onended = null;
        currentAudio.pause();
        currentAudio.src = '';
      } catch (e) { /* ignore */ }
      currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    }
  }

  function speakLocalFallback(text, accent, rate, isSentence, token) {
    if (token !== speakToken) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = accent;
      // Slightly gentler cadence for sentences so local TTS sounds less rushed
      utter.rate = isSentence ? Math.max(0.75, Math.min(1.15, rate * 0.96)) : rate;
      utter.pitch = 1.0;

      const bestVoice = pickBestLocalVoice(accent);
      if (bestVoice) utter.voice = bestVoice;
      window.speechSynthesis.speak(utter);
    } catch (e) {
      console.warn('Local TTS unavailable:', e);
    }
  }

  function buildOnlineAudioUrl(text, accent) {
    const type = accent === 'en-GB' ? 1 : 2; // 1 = UK, 2 = US
    return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&type=${type}`;
  }

  function speak(text, { accent = 'en-US', rate = 1.0, isSentence = false } = {}) {
    const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return;

    stop();
    const myToken = speakToken;
    const clampedRate = Math.max(0.65, Math.min(1.4, Number(rate) || 1.0));
    const looksLikeSentence = isSentence || cleaned.includes(' ');

    const canUseOnline =
      typeof Audio !== 'undefined' &&
      cleaned.length <= 280 &&
      (typeof navigator === 'undefined' || navigator.onLine !== false);

    if (!canUseOnline) {
      speakLocalFallback(cleaned, accent, clampedRate, looksLikeSentence, myToken);
      return;
    }

    let didStart = false;
    let didFallback = false;

    const triggerFallback = () => {
      if (didFallback || didStart || myToken !== speakToken) return;
      didFallback = true;
      if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
      if (currentAudio) {
        try {
          currentAudio.onplaying = null;
          currentAudio.onerror = null;
          currentAudio.pause();
          currentAudio.src = '';
        } catch (e) { /* ignore */ }
        currentAudio = null;
      }
      speakLocalFallback(cleaned, accent, clampedRate, looksLikeSentence, myToken);
    };

    try {
      const audio = new Audio(buildOnlineAudioUrl(cleaned, accent));
      audio.preload = 'auto';
      audio.playbackRate = clampedRate;
      currentAudio = audio;

      audio.onplaying = () => {
        if (myToken !== speakToken) return;
        didStart = true;
        if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
        try { audio.playbackRate = clampedRate; } catch (e) { /* ignore */ }
      };

      audio.onerror = () => triggerFallback();
      audio.onended = () => {
        if (currentAudio === audio) currentAudio = null;
      };

      const playPromise = audio.play();
      // Safety net: if network stream hangs beyond 2.4s, fall back cleanly to local voice
      fallbackTimer = setTimeout(() => triggerFallback(), 2400);

      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (myToken !== speakToken) return;
          if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
          // If browser blocked non-gesture autoplay, stay silent instead of throwing noise
          if (err && err.name === 'NotAllowedError') {
            if (currentAudio === audio) currentAudio = null;
            return;
          }
          triggerFallback();
        });
      }
    } catch (e) {
      triggerFallback();
    }
  }

  // Warm up local voice list on browsers that load voices asynchronously
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.getVoices(); } catch (e) { /* ignore */ }
  }

  window.LexiSpeech = {
    speak,
    stop,
    pickBestLocalVoice,
    buildOnlineAudioUrl
  };
})();

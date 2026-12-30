/* ==========================================================================
   LexiLeap 7.0 Speech Engine (Zero-Silence Plan A):
   1. Cleans curly quotes, em-dashes, and dictionary notes like "(= ...)"
   2. Splits long sentences (> 95 chars) into natural clauses and plays them
      sequentially reusing ONE gesture-created <audio> instance (iOS Safari safe!)
   3. Unlocks SpeechSynthesis inside the user click gesture so async fallback
      is NEVER silently muted by iOS Safari if offline/network stalls
   4. Smart High-Realism Local TTS Voice Selector when offline
   ========================================================================== */
(function () {
  let sharedAudio = null;
  let fallbackTimer = null;
  let speakToken = 0;
  let ttsUnlocked = false;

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
      if (PREFERRED_VOICE_PATTERNS[i].test(name)) score += (35 - i * 3);
    }
    for (const pat of AVOID_VOICE_PATTERNS) {
      if (pat.test(name)) score -= 50;
    }
    if (voice.localService === false && /online|google|natural/i.test(name)) score += 12;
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
      if (s > bestScore) { bestScore = s; best = v; }
    }
    return bestScore > 0 ? best : null;
  }

  /**
   * Clean text so online dictionary audio streams never choke on dictionary
   * annotations like "(= ...)" or smart curly quotes / em-dashes.
   */
  function sanitizeSpeakText(raw) {
    return String(raw || '')
      .replace(/\(\s*=[^)]*\)/g, ' ')         // Remove dictionary glosses like "(= a letter ...)"
      .replace(/[\u2018\u2019\u2032]/g, "'")  // Curly single quotes -> ASCII '
      .replace(/[\u201C\u201D]/g, '"')        // Curly double quotes -> ASCII "
      .replace(/[\u2013\u2014\u2026]/g, ', ') // Dashes / ellipsis -> natural pause
      .replace(/[[\]{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Split long sentences into chunks <= 95 chars at punctuation or word boundaries
   * so Youdao dictvoice streams reliably even for long TOEFL/IELTS sentences.
   */
  function splitIntoSpeakChunks(text, maxLen = 95) {
    if (text.length <= maxLen) return [text];

    // First split by sentence/clause boundaries
    const rawClauses = text.split(/(?<=[.!?;:,])\s+/).filter(Boolean);
    const chunks = [];
    let current = '';

    const pushCurrent = () => {
      if (current.trim()) chunks.push(current.trim());
      current = '';
    };

    for (const clause of rawClauses) {
      if (clause.length > maxLen) {
        pushCurrent();
        // Split very long clause on word boundaries
        const words = clause.split(' ');
        let buf = '';
        for (const w of words) {
          if ((buf ? buf.length + 1 : 0) + w.length > maxLen) {
            if (buf) chunks.push(buf);
            buf = w;
          } else {
            buf = buf ? `${buf} ${w}` : w;
          }
        }
        if (buf) chunks.push(buf);
      } else if ((current ? current.length + 1 : 0) + clause.length > maxLen) {
        pushCurrent();
        current = clause;
      } else {
        current = current ? `${current} ${clause}` : clause;
      }
    }
    pushCurrent();
    return chunks.length ? chunks : [text.slice(0, maxLen)];
  }

  function unlockLocalTTSOnGesture() {
    if (ttsUnlocked || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      ttsUnlocked = true;
      const silent = new SpeechSynthesisUtterance('');
      silent.volume = 0;
      window.speechSynthesis.speak(silent);
    } catch (e) { /* ignore */ }
  }

  function getOrCreateAudio() {
    if (!sharedAudio && typeof Audio !== 'undefined') {
      sharedAudio = new Audio();
      sharedAudio.preload = 'auto';
    }
    return sharedAudio;
  }

  function clearAudioHandlers(audio) {
    if (!audio) return;
    audio.onplaying = null;
    audio.onerror = null;
    audio.onended = null;
  }

  function stop() {
    speakToken++;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (sharedAudio) {
      try {
        clearAudioHandlers(sharedAudio);
        sharedAudio.pause();
      } catch (e) { /* ignore */ }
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
    const cleaned = sanitizeSpeakText(text);
    if (!cleaned) return;

    stop();
    const myToken = speakToken;
    const clampedRate = Math.max(0.65, Math.min(1.4, Number(rate) || 1.0));
    const looksLikeSentence = isSentence || cleaned.includes(' ');

    // Unlock SpeechSynthesis synchronously during user gesture so iOS Safari never mutes fallback
    unlockLocalTTSOnGesture();

    const canUseOnline =
      typeof Audio !== 'undefined' &&
      (typeof navigator === 'undefined' || navigator.onLine !== false);

    if (!canUseOnline) {
      speakLocalFallback(cleaned, accent, clampedRate, looksLikeSentence, myToken);
      return;
    }

    const chunks = splitIntoSpeakChunks(cleaned, 95);
    const audio = getOrCreateAudio();
    let chunkIdx = 0;

    const fallbackRemaining = () => {
      if (myToken !== speakToken) return;
      if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
      clearAudioHandlers(audio);
      try { audio.pause(); } catch (e) { /* ignore */ }
      const remaining = chunks.slice(chunkIdx).join(' ');
      if (remaining) {
        speakLocalFallback(remaining, accent, clampedRate, looksLikeSentence, myToken);
      }
    };

    const playChunk = () => {
      if (myToken !== speakToken || chunkIdx >= chunks.length) return;
      let started = false;
      clearAudioHandlers(audio);

      audio.src = buildOnlineAudioUrl(chunks[chunkIdx], accent);
      audio.playbackRate = clampedRate;

      audio.onplaying = () => {
        if (myToken !== speakToken) return;
        started = true;
        if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
        try { audio.playbackRate = clampedRate; } catch (e) { /* ignore */ }
      };

      audio.onerror = () => {
        if (myToken !== speakToken) return;
        fallbackRemaining();
      };

      audio.onended = () => {
        if (myToken !== speakToken) return;
        chunkIdx++;
        if (chunkIdx < chunks.length) {
          playChunk();
        }
      };

      try {
        const playPromise = audio.play();
        fallbackTimer = setTimeout(() => {
          if (!started && myToken === speakToken) fallbackRemaining();
        }, 1800);

        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err) => {
            if (myToken !== speakToken) return;
            if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
            if (err && err.name === 'NotAllowedError') return;
            fallbackRemaining();
          });
        }
      } catch (e) {
        fallbackRemaining();
      }
    };

    playChunk();
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.getVoices(); } catch (e) { /* ignore */ }
  }

  window.LexiSpeech = {
    speak,
    stop,
    pickBestLocalVoice,
    buildOnlineAudioUrl,
    sanitizeSpeakText,
    splitIntoSpeakChunks
  };
})();

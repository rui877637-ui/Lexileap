/* ==========================================================================
   LexiLeap 5.0 Speech Engine: Clean US/UK TTS Only (Mic Scoring Removed)
   ========================================================================== */
(function () {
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

  window.LexiSpeech = {
    speak
  };
})();

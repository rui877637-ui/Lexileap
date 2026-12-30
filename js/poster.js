/* ==========================================================================
   LexiLeap 2.0 Daily PNG Achievement Poster (Pure Native Canvas 2D)
   ========================================================================== */
(function () {
  let currentQuoteIdx = 0;

  function $(id) { return document.getElementById(id); }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
    const isAscii = /^[\x00-\x7F\s.,;:'"!?—-]+$/.test(text);
    const units = isAscii ? text.split(' ') : Array.from(text);
    let line = '';
    let lineCount = 0;
    for (let i = 0; i < units.length; i++) {
      const testLine = line ? (isAscii ? line + ' ' + units[i] : line + units[i]) : units[i];
      if (ctx.measureText(testLine).width > maxWidth && line) {
        ctx.fillText(line, x, y + lineCount * lineHeight);
        line = units[i];
        lineCount++;
        if (lineCount >= maxLines - 1) break;
      } else {
        line = testLine;
      }
    }
    if (line) ctx.fillText(line, x, y + lineCount * lineHeight);
    return y + (lineCount + 1) * lineHeight;
  }

  function buildDynamicComment(acc, learnedCount, wrongCount) {
    if (acc >= 95 && learnedCount > 0) return '精准稳健，今天的词汇都已经牢牢落进你的荷塘。';
    if (acc >= 80) return '节奏非常稳定，保持每天一小跃，复利很快就会显现。';
    if (wrongCount > 0) return '发现薄弱词正是复习最有价值的地方，明天错题本见！';
    return '迈出今天的第一步，已经领先于昨天停在原地的自己。';
  }

  function drawFrogOnCanvas(ctx, cx, cy, scale, accessory) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    if (accessory === 'crown') {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(-58, 12); ctx.quadraticCurveTo(-84, 52, -66, 70);
      ctx.lineTo(66, 70); ctx.quadraticCurveTo(84, 52, 58, 12);
      ctx.closePath(); ctx.fill();
    } else if (accessory === 'umbrella') {
      ctx.strokeStyle = '#b45309'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(58, -56); ctx.lineTo(58, 52); ctx.stroke();
      ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#d97706'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(8, -52); ctx.quadraticCurveTo(58, -94, 104, -52);
      ctx.quadraticCurveTo(82, -58, 58, -52); ctx.quadraticCurveTo(34, -58, 8, -52);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    const bodyGrad = ctx.createLinearGradient(0, -30, 0, 74);
    bodyGrad.addColorStop(0, '#86efac');
    bodyGrad.addColorStop(1, '#4ade80');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath(); ctx.ellipse(0, 18, 68, 52, 0, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#f0fdf4';
    ctx.beginPath(); ctx.ellipse(0, 34, 46, 31, 0, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#86efac';
    [-36, 36].forEach(ex => { ctx.beginPath(); ctx.arc(ex, -31, 30, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = '#ffffff';
    [-36, 36].forEach(ex => { ctx.beginPath(); ctx.arc(ex, -31, 24, 0, Math.PI * 2); ctx.fill(); });

    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
    [[-50, -30, -36, -46, -22, -30], [22, -30, 36, -46, 50, -30]].forEach(([x1, y1, cx1, cy1, x2, y2]) => {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx1, cy1, x2, y2); ctx.stroke();
    });

    ctx.fillStyle = 'rgba(253, 164, 175, 0.75)';
    [-54, 54].forEach(cx1 => { ctx.beginPath(); ctx.ellipse(cx1, 6, 12, 7, 0, 0, Math.PI * 2); ctx.fill(); });

    ctx.fillStyle = '#fb7185'; ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-18, 4); ctx.quadraticCurveTo(0, 26, 18, 4); ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#4ade80';
    [-44, 44].forEach(px => { ctx.beginPath(); ctx.ellipse(px, 56, 18, 10, 0, 0, Math.PI * 2); ctx.fill(); });

    if (accessory === 'sprout') {
      ctx.strokeStyle = '#16a34a'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(0, -44); ctx.quadraticCurveTo(0, -68, 4, -76); ctx.stroke();
      ctx.fillStyle = '#4ade80'; ctx.beginPath(); ctx.ellipse(-12, -70, 12, 7, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#86efac'; ctx.beginPath(); ctx.ellipse(14, -74, 12, 7, 0.4, 0, Math.PI * 2); ctx.fill();
    } else if (accessory === 'gradcap') {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath(); ctx.moveTo(0, -92); ctx.lineTo(46, -74); ctx.lineTo(0, -56); ctx.lineTo(-46, -74); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#334155'; ctx.fillRect(-24, -66, 48, 14);
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(38, -72); ctx.lineTo(48, -48); ctx.stroke();
      ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(48, -46, 4.5, 0, Math.PI * 2); ctx.fill();
    } else if (accessory === 'scholar') {
      ctx.strokeStyle = '#d97706'; ctx.lineWidth = 3.4;
      [-36, 36].forEach(ex => { ctx.beginPath(); ctx.arc(ex, -31, 24, 0, Math.PI * 2); ctx.stroke(); });
      ctx.beginPath(); ctx.moveTo(-12, -31); ctx.quadraticCurveTo(0, -36, 12, -31); ctx.stroke();
      ctx.fillStyle = '#e11d48';
      ctx.beginPath(); ctx.moveTo(0, 35); ctx.lineTo(-16, 27); ctx.lineTo(-16, 43); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, 35); ctx.lineTo(16, 27); ctx.lineTo(16, 43); ctx.closePath(); ctx.fill();
    } else if (accessory === 'crown') {
      ctx.fillStyle = '#fbbf24'; ctx.strokeStyle = '#d97706'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-26, -54); ctx.lineTo(-22, -84); ctx.lineTo(-8, -68); ctx.lineTo(0, -90);
      ctx.lineTo(8, -68); ctx.lineTo(22, -84); ctx.lineTo(26, -54); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }

    ctx.restore();
  }

  function drawPoster() {
    const canvas = $('poster-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    const store = window.LexiStore;
    const state = store.getState();
    const bookMeta = window.LexiConfig.BOOKS[state.activeBook];
    const plan = store.getTodayPlan();
    const streak = store.getCheckinStreak();
    const fc = state.frogChallenge;
    const frogStreak = fc.streak || 0;
    const skin = window.LexiConfig.POSTER_SKINS.find(s => s.id === fc.selectedSkin) || window.LexiConfig.POSTER_SKINS[0];
    const quote = window.LexiConfig.QUOTES[currentQuoteIdx % window.LexiConfig.QUOTES.length];

    const learnedCount = plan.learned.length || plan.queue.length;
    const acc = plan.quizDone ? plan.quizAcc : (state.checkins[window.LexiConfig.getDateKey(0)]?.acc || 100);
    const wrongWords = (plan.quizWrong || []).slice(0, 3);

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, skin.bgTop);
    grad.addColorStop(1, skin.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.fillStyle = skin.dark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath(); ctx.arc(640, 120, 170, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(100, 960, 190, 0, Math.PI * 2); ctx.fill();
    if (skin.id === 'starry_firefly') {
      ctx.fillStyle = '#fef08a';
      [[110, 150, 4], [620, 260, 5], [160, 420, 3], [670, 820, 4], [520, 140, 3]].forEach(([x, y, r]) => {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      });
    }
    ctx.restore();

    ctx.save();
    ctx.shadowColor = skin.dark ? 'rgba(0,0,0,0.4)' : 'rgba(15,23,42,0.08)';
    ctx.shadowBlur = 36; ctx.shadowOffsetY = 14;
    roundRect(ctx, 44, 48, W - 88, H - 96, 36);
    ctx.fillStyle = skin.cardBg;
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = skin.accent;
    ctx.font = '800 28px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('LexiLeap · 荷塘背词', 84, 114);

    ctx.fillStyle = skin.textSub;
    ctx.font = '600 20px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`${window.LexiConfig.getDateKey(0)}  ·  ${bookMeta.name}`, 84, 150);

    const titleBadge = store.getHighestTitle();
    ctx.save();
    roundRect(ctx, 84, 174, 215, 38, 19);
    ctx.fillStyle = skin.dark ? 'rgba(52,211,153,0.2)' : 'rgba(16,185,129,0.14)';
    ctx.fill();
    ctx.fillStyle = skin.accent;
    ctx.font = '700 18px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`🐸 ${titleBadge}`, 102, 200);
    ctx.restore();

    drawFrogOnCanvas(ctx, W - 166, 162, 0.78, fc.equippedAccessory || 'none');

    ctx.fillStyle = skin.textMain;
    ctx.font = '800 42px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('今日学习战绩已达成', 84, 290);

    ctx.fillStyle = skin.textSub;
    ctx.font = '500 22px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    wrapText(ctx, buildDynamicComment(acc, learnedCount, wrongWords.length), 84, 334, W - 168, 32, 2);

    const metrics = [
      { val: `${Math.max(1, streak)} 天`, label: '连续打卡' },
      { val: `${learnedCount} 词`, label: '今日已背词数' },
      { val: `${acc}%`, label: '小测正确率' }
    ];
    const boxW = (W - 168 - 32) / 3;
    metrics.forEach((m, i) => {
      const bx = 84 + i * (boxW + 16);
      const by = 414;
      roundRect(ctx, bx, by, boxW, 134, 22);
      ctx.fillStyle = skin.dark ? 'rgba(15,23,42,0.55)' : '#f8fafc';
      ctx.fill();

      ctx.fillStyle = skin.accent;
      ctx.font = '800 38px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(m.val, bx + boxW / 2, by + 68);

      ctx.fillStyle = skin.textSub;
      ctx.font = '600 19px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(m.label, bx + boxW / 2, by + 106);
      ctx.textAlign = 'left';
    });

    roundRect(ctx, 84, 578, W - 168, 128, 22);
    ctx.fillStyle = skin.dark ? 'rgba(15,23,42,0.45)' : 'rgba(16,185,129,0.08)';
    ctx.fill();

    ctx.fillStyle = skin.textMain;
    ctx.font = '700 21px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    if (wrongWords.length > 0) {
      ctx.fillText('📌 今日重点复盘错题（明日优先复习）', 110, 622);
      ctx.fillStyle = skin.textSub;
      ctx.font = '600 22px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(wrongWords.join('   ·   '), 110, 668);
    } else {
      ctx.fillText('🐸 小蛙跳荷叶每日挑战记录', 110, 622);
      ctx.fillStyle = skin.textSub;
      ctx.font = '600 21px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(`当前小蛙连胜 ${frogStreak} 天 · 隔夜记忆稳步跃升`, 110, 668);
    }

    ctx.strokeStyle = skin.dark ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(84, 742); ctx.lineTo(W - 84, 742); ctx.stroke();

    ctx.fillStyle = skin.accent;
    ctx.font = '700 44px Georgia, serif';
    ctx.fillText('“', 80, 796);

    ctx.fillStyle = skin.textMain;
    ctx.font = 'italic 600 24px Georgia, "Times New Roman", serif';
    const nextY = wrapText(ctx, quote.en, 114, 794, W - 200, 34, 3);

    ctx.fillStyle = skin.textSub;
    ctx.font = '500 21px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    const afterZhY = wrapText(ctx, quote.zh, 114, nextY + 12, W - 200, 30, 2);

    ctx.fillStyle = skin.accent;
    ctx.font = '600 18px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`— ${quote.author}`, 114, Math.min(afterZhY + 16, 956));

    ctx.fillStyle = skin.textSub;
    ctx.font = '500 17px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LexiLeap · 荷塘背词  |  Keep leaping, word by word.', W / 2, H - 68);
    ctx.textAlign = 'left';
  }

  function renderSkinSelector() {
    const store = window.LexiStore;
    const fc = store.getState().frogChallenge;
    const maxDays = Math.max(fc.streak || 0, fc.bestStreak || 0);
    const wrap = $('poster-skin-pills');
    wrap.innerHTML = '';

    window.LexiConfig.POSTER_SKINS.forEach(skin => {
      const unlocked = maxDays >= skin.reqDays;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `skin-pill${fc.selectedSkin === skin.id ? ' active' : ''}${unlocked ? '' : ' locked'}`;
      btn.textContent = unlocked ? skin.name : `🔒 ${skin.name}`;
      btn.onclick = () => {
        if (!unlocked) {
          window.LexiApp.toast(`小蛙跳荷叶连胜 ${skin.reqDays} 天即可解锁「${skin.name}」皮肤！`);
          return;
        }
        fc.selectedSkin = skin.id;
        store.saveState();
        renderSkinSelector();
        drawPoster();
      };
      wrap.appendChild(btn);
    });
  }

  function openPosterModal() {
    currentQuoteIdx = Math.floor(Math.random() * window.LexiConfig.QUOTES.length);
    renderSkinSelector();
    $('modal-poster').classList.remove('hidden');
    drawPoster();
  }

  function downloadPoster() {
    const canvas = $('poster-canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `LexiLeap-战绩卡-${window.LexiConfig.getDateKey(0)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    window.LexiApp.toast('高清 PNG 战绩卡已开始下载！');
  }

  function bindPosterEvents() {
    $('btn-shuffle-quote').addEventListener('click', () => {
      currentQuoteIdx = (currentQuoteIdx + 1) % window.LexiConfig.QUOTES.length;
      drawPoster();
    });
    $('btn-download-poster').addEventListener('click', downloadPoster);
  }

  window.LexiPoster = {
    openPosterModal,
    bindPosterEvents
  };
})();

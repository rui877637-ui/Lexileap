/* ==========================================================================
   Original Mascot IP: "小跃" (Leap Frog) Layered SVG Renderer — 7.0
   Supports 6 rewards:
   sprout(3d) | gradcap(7d) | scholar(14d) | umbrella(21d) | bowtie(30d) | crown(60d)
   ========================================================================== */
(function () {
  const BUBBLE_LINES = [
    '大声跟读，记忆直接翻倍！',
    '今天也一起稳稳向前一跃！',
    '点我就能打开小蛙衣橱哦 ✨',
    '连跳 7 天戴上学士帽 🎓',
    '每天 3 次荷塘挑战等你来！',
    '每词认识过关，记得更牢！',
    '太简单的词点 🗑️ 标记已掌握'
  ];

  function renderFrogSVG({ mood = 'idle', accessory = 'none', mini = false } = {}) {
    const uid = 'fg' + Math.random().toString(36).slice(2, 7);

    let eyesMarkup = '';
    if (mood === 'happy' || mood === 'jump') {
      eyesMarkup = `
        <path d="M 60 80 Q 74 64 88 80" fill="none" stroke="#1e293b" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M 132 80 Q 146 64 160 80" fill="none" stroke="#1e293b" stroke-width="5.5" stroke-linecap="round"/>
      `;
    } else if (mood === 'sad') {
      eyesMarkup = `
        <path d="M 62 72 L 84 82 L 62 90" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 158 72 L 136 82 L 158 90" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="172" cy="116" r="6" fill="#bae6fd" opacity="0.9"/>
      `;
    } else if (mood === 'wink') {
      eyesMarkup = `
        <circle cx="74" cy="79" r="16" fill="#1e293b"/>
        <circle cx="80" cy="72" r="6" fill="#ffffff"/>
        <circle cx="67" cy="85" r="3" fill="#ffffff"/>
        <path d="M 132 80 Q 146 66 160 80" fill="none" stroke="#1e293b" stroke-width="5.5" stroke-linecap="round"/>
      `;
    } else {
      eyesMarkup = `
        <g>
          <circle cx="74" cy="79" r="16.5" fill="#1e293b"/>
          <circle cx="80" cy="72" r="6.2" fill="#ffffff"/>
          <circle cx="67" cy="86" r="3.2" fill="#ffffff"/>
          <circle cx="146" cy="79" r="16.5" fill="#1e293b"/>
          <circle cx="152" cy="72" r="6.2" fill="#ffffff"/>
          <circle cx="139" cy="86" r="3.2" fill="#ffffff"/>
        </g>
      `;
    }

    let mouthMarkup = `<path d="M 93 116 Q 110 130 127 116" fill="none" stroke="#1e293b" stroke-width="4.5" stroke-linecap="round"/>`;
    if (mood === 'happy' || mood === 'jump') {
      mouthMarkup = `<path d="M 92 114 Q 110 136 128 114 Z" fill="#fb7185" stroke="#1e293b" stroke-width="4" stroke-linejoin="round"/>`;
    } else if (mood === 'sad') {
      mouthMarkup = `<path d="M 97 124 Q 110 113 123 124" fill="none" stroke="#1e293b" stroke-width="4.5" stroke-linecap="round"/>`;
    }

    let backAccessory = '';
    if (!mini && accessory === 'crown') {
      backAccessory = `
        <path d="M 52 130 Q 24 164 42 184 L 178 184 Q 196 164 168 130 Z" fill="#ef4444" opacity="0.9"/>
        <path d="M 56 130 Q 110 144 164 130" fill="none" stroke="#fcd34d" stroke-width="4"/>
      `;
    } else if (!mini && accessory === 'umbrella') {
      backAccessory = `
        <line x1="168" y1="54" x2="168" y2="164" stroke="#15803d" stroke-width="5" stroke-linecap="round"/>
        <path d="M 114 58 Q 168 14 216 58 Q 192 50 168 58 Q 144 50 114 58 Z" fill="#34d399" stroke="#047857" stroke-width="3"/>
      `;
    }

    let frontAccessory = '';
    if (!mini) {
      if (accessory === 'sprout') {
        frontAccessory = `
          <path d="M 110 66 Q 110 42 114 34" fill="none" stroke="#16a34a" stroke-width="4.5" stroke-linecap="round"/>
          <path d="M 112 42 Q 92 26 88 44 Q 100 52 112 42 Z" fill="#4ade80" stroke="#15803d" stroke-width="2.2"/>
          <path d="M 113 38 Q 134 22 138 40 Q 126 48 113 38 Z" fill="#86efac" stroke="#15803d" stroke-width="2.2"/>
        `;
      } else if (accessory === 'gradcap') {
        frontAccessory = `
          <polygon points="110,18 156,36 110,54 64,36" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
          <path d="M 84 44 L 84 58 Q 110 68 136 58 L 136 44 Z" fill="#334155"/>
          <line x1="148" y1="38" x2="158" y2="62" stroke="#f59e0b" stroke-width="3.2" stroke-linecap="round"/>
          <circle cx="158" cy="64" r="4.5" fill="#fbbf24"/>
        `;
      } else if (accessory === 'scholar') {
        frontAccessory = `
          <circle cx="74" cy="79" r="24" fill="none" stroke="#d97706" stroke-width="3.4"/>
          <circle cx="146" cy="79" r="24" fill="none" stroke="#d97706" stroke-width="3.4"/>
          <path d="M 98 79 Q 110 74 122 79" fill="none" stroke="#d97706" stroke-width="3.4"/>
        `;
      } else if (accessory === 'bowtie') {
        frontAccessory = `
          <g transform="translate(110, 142)">
            <path d="M -2,-2 L -28,-13 Q -34,0 -28,13 L -2,2 Z" fill="#f43f5e" stroke="#be123c" stroke-width="2.4" stroke-linejoin="round"/>
            <path d="M 2,-2 L 28,-13 Q 34,0 28,13 L 2,2 Z" fill="#f43f5e" stroke="#be123c" stroke-width="2.4" stroke-linejoin="round"/>
            <line x1="-18" y1="0" x2="-7" y2="0" stroke="#fda4af" stroke-width="2" stroke-linecap="round"/>
            <line x1="7" y1="0" x2="18" y2="0" stroke="#fda4af" stroke-width="2" stroke-linecap="round"/>
            <rect x="-7" y="-6.5" width="14" height="13" rx="5" fill="#fb7185" stroke="#be123c" stroke-width="2.4"/>
          </g>
        `;
      } else if (accessory === 'crown') {
        frontAccessory = `
          <path d="M 84 56 L 88 26 L 102 42 L 110 20 L 118 42 L 132 26 L 136 56 Z" fill="#fbbf24" stroke="#d97706" stroke-width="2.5" stroke-linejoin="round"/>
          <circle cx="110" cy="44" r="4" fill="#ef4444"/>
          <circle cx="95" cy="47" r="3" fill="#38bdf8"/>
          <circle cx="125" cy="47" r="3" fill="#38bdf8"/>
        `;
      }
    }

    const pawsMarkup = mood === 'jump'
      ? `
        <ellipse cx="62" cy="176" rx="18" ry="11" transform="rotate(-24 62 176)" fill="#4ade80"/>
        <ellipse cx="158" cy="176" rx="18" ry="11" transform="rotate(24 158 176)" fill="#4ade80"/>
      `
      : `
        <ellipse cx="66" cy="166" rx="18" ry="10" fill="#4ade80"/>
        <ellipse cx="154" cy="166" rx="18" ry="10" fill="#4ade80"/>
      `;

    return `
      <svg viewBox="0 0 220 200" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}_body" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#86efac"/>
            <stop offset="100%" stop-color="#4ade80"/>
          </linearGradient>
        </defs>
        ${backAccessory}
        <ellipse cx="110" cy="128" rx="68" ry="52" fill="url(#${uid}_body)"/>
        <ellipse cx="110" cy="144" rx="46" ry="31" fill="#f0fdf4"/>
        <circle cx="74" cy="79" r="30" fill="#86efac"/>
        <circle cx="146" cy="79" r="30" fill="#86efac"/>
        <circle cx="74" cy="79" r="24" fill="#ffffff"/>
        <circle cx="146" cy="79" r="24" fill="#ffffff"/>
        ${eyesMarkup}
        <ellipse cx="56" cy="116" rx="12" ry="7" fill="#fda4af" opacity="0.72"/>
        <ellipse cx="164" cy="116" rx="12" ry="7" fill="#fda4af" opacity="0.72"/>
        ${mouthMarkup}
        ${pawsMarkup}
        ${frontAccessory}
      </svg>
    `;
  }

  function randomBubbleLine() {
    return BUBBLE_LINES[Math.floor(Math.random() * BUBBLE_LINES.length)];
  }

  window.LexiFrog = {
    renderFrogSVG,
    randomBubbleLine
  };
})();

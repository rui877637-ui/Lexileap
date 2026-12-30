/* ==========================================================================
   LexiLeap 5.0 Config: Unified Mint Palette, Milestones, Clean Meanings
   ========================================================================== */
(function () {
  const UNIFIED_COLOR = '#10b981';
  const UNIFIED_COLOR_2 = '#0d9488';

  const SHARE_URL = 'https://rui877637-ui.github.io/Lexileap/';
  const SHARE_COPY_TEXT = `分享给好友来一起背词吧：${SHARE_URL}`;

  const BOOKS = {
    cet4: { id: 'cet4', name: '大学英语四级', shortName: '四级词库', count: 4544, color: UNIFIED_COLOR, color2: UNIFIED_COLOR_2, file: './data/cet4.js' },
    cet6: { id: 'cet6', name: '大学英语六级', shortName: '六级词库', count: 3991, color: UNIFIED_COLOR, color2: UNIFIED_COLOR_2, file: './data/cet6.js' },
    kaoyan: { id: 'kaoyan', name: '考研英语核心', shortName: '考研词库', count: 5044, color: UNIFIED_COLOR, color2: UNIFIED_COLOR_2, file: './data/kaoyan.js' },
    ielts: { id: 'ielts', name: '雅思核心词库', shortName: '雅思词库', count: 5382, color: UNIFIED_COLOR, color2: UNIFIED_COLOR_2, file: './data/ielts.js' },
    toefl: { id: 'toefl', name: '托福高阶词库', shortName: '托福词库', count: 10366, color: UNIFIED_COLOR, color2: UNIFIED_COLOR_2, file: './data/toefl.js' }
  };

  const MILESTONES = [
    { days: 0, id: 'none', badge: '荷塘见习蛙', accessoryName: '初始小跃', emoji: '🐸', desc: '圆滚滚大眼睛的初始形态', skinId: 'classic' },
    { days: 3, id: 'sprout', badge: '3日初入荷塘', accessoryName: '小嫩芽', emoji: '🌱', desc: '连胜 3 天解锁「小嫩芽」头饰', skinId: null },
    { days: 7, id: 'gradcap', badge: '7日记忆大师', accessoryName: '学士帽', emoji: '🎓', desc: '连胜 7 天解锁「学士帽」+ 静谧夏荷战绩卡', skinId: 'summer_lotus' },
    { days: 14, id: 'scholar', badge: '14日记忆大师', accessoryName: '金丝眼镜', emoji: '👓', desc: '连胜 14 天解锁「金丝眼镜」+ 暮色荷风战绩卡', skinId: 'twilight_pond' },
    { days: 21, id: 'umbrella', badge: '21日记忆大师', accessoryName: '荷叶伞', emoji: '☂️', desc: '连胜 21 天解锁「荷叶伞」+ 星夜萤火战绩卡', skinId: 'starry_firefly' },
    { days: 30, id: 'bowtie', badge: '30日荷塘绅士', accessoryName: '领结', emoji: '🎀', desc: '连胜 30 天解锁「领结」绅士装扮', skinId: 'starry_firefly' },
    { days: 60, id: 'crown', badge: '60日荷塘之王', accessoryName: '小皇冠', emoji: '👑', desc: '连胜 60 天解锁「小皇冠」与荷塘锦鲤彩蛋', skinId: 'starry_firefly' }
  ];

  const POSTER_SKINS = [
    { id: 'classic', name: '经典清荷', reqDays: 0, bgTop: '#ecfdf5', bgBottom: '#d1fae5', cardBg: '#ffffff', accent: '#0d9488', textMain: '#0f172a', textSub: '#475569', dark: false },
    { id: 'summer_lotus', name: '静谧夏荷 (7日)', reqDays: 7, bgTop: '#f0fdfa', bgBottom: '#ccfbf1', cardBg: 'rgba(255,255,255,0.94)', accent: '#059669', textMain: '#064e3b', textSub: '#334155', dark: false },
    { id: 'twilight_pond', name: '暮色荷风 (14日)', reqDays: 14, bgTop: '#fff7ed', bgBottom: '#fde68a', cardBg: 'rgba(255,255,255,0.92)', accent: '#d97706', textMain: '#451a03', textSub: '#78350f', dark: false },
    { id: 'starry_firefly', name: '星夜萤火 (21日)', reqDays: 21, bgTop: '#0f172a', bgBottom: '#134e4a', cardBg: 'rgba(30,41,59,0.88)', accent: '#34d399', textMain: '#f8fafc', textSub: '#cbd5e1', dark: true }
  ];

  const QUOTES = [
    { en: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', zh: '反复所为塑就你我；卓越并非一时之举，而是日复一日的习惯。', author: 'Will Durant' },
    { en: 'Little by little, a little becomes a lot.', zh: '点滴积累，终成江海。', author: 'Tanzanian Proverb' },
    { en: 'The limits of my language mean the limits of my world.', zh: '语言的边界，便是世界的边界。', author: 'Ludwig Wittgenstein' },
    { en: 'One language sets you in a corridor for life. Two languages open every door along the way.', zh: '一种语言为你铺就人生走廊，两种语言为你推开沿途每一扇门。', author: 'Frank Smith' },
    { en: 'Small daily improvements over time lead to stunning results.', zh: '日复一日的微小精进，终会酿成惊人的蜕变。', author: 'Robin Sharma' },
    { en: 'To have another language is to possess a second soul.', zh: '掌握另一门语言，就如同拥有第二个灵魂。', author: 'Charlemagne' },
    { en: 'He who moves a mountain begins by carrying away small stones.', zh: '移山者，始于搬走脚下小石。', author: 'Confucius' },
    { en: 'Consistency is what transforms average into excellence.', zh: '是持续不断，把平庸打磨为出众。', author: 'Anonymous' },
    { en: 'Learning never exhausts the mind.', zh: '求知永不会使心智枯竭。', author: 'Leonardo da Vinci' },
    { en: 'Success is the sum of small efforts, repeated day in and day out.', zh: '成功是日复一日微小努力的总和。', author: 'Robert Collier' },
    { en: 'Every word you learn is a new window on the world.', zh: '每学会一个新词，便为自己推开一扇望向世界的新窗。', author: 'LexiLeap' },
    { en: 'Patience and perseverance have a magical effect before which difficulties disappear.', zh: '耐心与恒心自带魔力，困难终将在其面前消散。', author: 'John Quincy Adams' },
    { en: 'A journey of a thousand miles begins with a single leap.', zh: '千里之行，始于眼前一跃。', author: 'Laozi' },
    { en: 'Well begun is half done.', zh: '良好的开端，已是成功的一半。', author: 'Aristotle' },
    { en: 'Do something today that your future self will thank you for.', zh: '今天做一件让未来的自己心怀感激的事。', author: 'Sean Patrick Flanery' },
    { en: 'Knowledge speaks, but wisdom listens.', zh: '知识善于言说，智慧懂得倾听。', author: 'Jimi Hendrix' },
    { en: 'It does not matter how slowly you go as long as you do not stop.', zh: '走得慢并不要紧，只要你从未停下脚步。', author: 'Confucius' },
    { en: 'Focus on being productive instead of busy.', zh: '专注真正有产出的积累，而非徒劳的忙碌。', author: 'Tim Ferriss' },
    { en: 'Memory is the treasury and guardian of all things.', zh: '记忆是一切知识的宝库与守护者。', author: 'Marcus Tullius Cicero' },
    { en: 'What we learn with pleasure we never forget.', zh: '带着愉悦学到的东西，我们永不会遗忘。', author: 'Alfred Mercier' },
    { en: 'Great things are done by a series of small things brought together.', zh: '伟大的成就，皆由一连串微小的坚持汇聚而成。', author: 'Vincent van Gogh' },
    { en: 'Start where you are. Use what you have. Do what you can.', zh: '从当下出发，用手中所有，尽此刻所能。', author: 'Arthur Ashe' },
    { en: 'Discipline is choosing between what you want now and what you want most.', zh: '自律，是在此刻想要与内心最想要之间做出选择。', author: 'Abraham Lincoln' },
    { en: 'Words are, of course, the most powerful drug used by mankind.', zh: '文字无疑是人类所能拥有的最具魔力的力量。', author: 'Rudyard Kipling' },
    { en: 'In the middle of difficulty lies opportunity.', zh: '在困难的正中央，往往潜藏着机遇。', author: 'Albert Einstein' },
    { en: 'Simplicity is the ultimate sophistication.', zh: '至繁归于至简。', author: 'Leonardo da Vinci' },
    { en: 'Education is not the filling of a pail, but the lighting of a fire.', zh: '教育不是注满一桶水，而是点燃一把火。', author: 'W. B. Yeats' },
    { en: 'Stay hungry, stay foolish.', zh: '求知若饥，虚心若愚。', author: 'Steve Jobs' },
    { en: 'Action is the foundational key to all success.', zh: '行动是一切成功的根本钥匙。', author: 'Pablo Picasso' },
    { en: 'The secret of getting ahead is getting started.', zh: '领先一步的秘诀，在于立刻开始。', author: 'Mark Twain' },
    { en: 'Perseverance is not a long race; it is many short races one after the other.', zh: '坚持并非一场漫长的长跑，而是一次次紧接而来的短跑。', author: 'Walter Elliot' },
    { en: 'Words create worlds.', zh: '词汇构筑世界。', author: 'Abraham Joshua Heschel' },
    { en: 'Today a reader, tomorrow a leader.', zh: '今日潜心阅读，明日从容领航。', author: 'Margaret Fuller' },
    { en: 'Quiet progress is still progress.', zh: '安静无声的前行，依然是真切的前行。', author: 'Anonymous' },
    { en: 'An investment in knowledge pays the best interest.', zh: '对知识的投资，总能收获最丰厚的利息。', author: 'Benjamin Franklin' },
    { en: 'Fall seven times, stand up eight.', zh: '七次跌倒，八次跃起。', author: 'Japanese Proverb' },
    { en: 'You do not have to be great to start, but you have to start to be great.', zh: '不必等到完美才开始，但必须开始才能走向卓越。', author: 'Zig Ziglar' },
    { en: 'Clarity comes from engagement, not thought.', zh: '清晰感源于亲身投入，而非空想。', author: 'Marie Forleo' },
    { en: 'Every expert was once a beginner.', zh: '每一位行家，都曾是从零开始的初学者。', author: 'Helen Hayes' },
    { en: 'Keep leaping — the next lily pad is always closer than it looks.', zh: '继续向前跃动，下一片荷叶总比看起来更近。', author: 'LexiLeap' }
  ];

  function getDateKey(offsetDays = 0) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /**
   * 5.0 Smart Meaning Deduplication & Cleaning
   * Cleans merged dictionary artifacts like "反常的, 变态的；反常的， 变态的" -> ["反常的，变态的"]
   */
  function cleanMeaningSegments(cn) {
    if (!cn) return ['暂无释义'];
    const rawParts = String(cn)
      .split(/[；;]/)
      .map(s => s.replace(/\s+/g, '').replace(/,/g, '，').trim())
      .filter(Boolean);

    const seenNorm = new Set();
    const uniqueParts = [];

    for (const seg of rawParts) {
      // Split sub-clauses inside one segment and deduplicate duplicate sub-items
      const subItems = seg.split('，').map(x => x.trim()).filter(Boolean);
      const dedupSubs = [];
      for (const sub of subItems) {
        if (!seenNorm.has(sub)) {
          seenNorm.add(sub);
          dedupSubs.push(sub);
        }
      }
      if (dedupSubs.length > 0) {
        uniqueParts.push(dedupSubs.join('，'));
      }
    }

    return uniqueParts.length ? uniqueParts : [cn.trim()];
  }

  function formatCleanMeaning(cn) {
    return cleanMeaningSegments(cn).join('；');
  }

  function shortenMeaning(cn) {
    const cleaned = formatCleanMeaning(cn);
    const stripped = cleaned
      .replace(/\[[^\]]*\]/g, '')
      .replace(/【[^】]*】/g, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/（[^）]*）/g, '')
      .trim();
    const parts = stripped.split(/[；;,，、]/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) return cleaned.slice(0, 6);
    let out = parts[0];
    if (out.length <= 2 && parts[1] && (out.length + parts[1].length + 1) <= 7) {
      out = out + '；' + parts[1];
    }
    if (out.length > 7) out = out.slice(0, 6) + '…';
    return out;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  window.LexiConfig = {
    SHARE_URL,
    SHARE_COPY_TEXT,
    BOOKS,
    MILESTONES,
    POSTER_SKINS,
    QUOTES,
    getDateKey,
    cleanMeaningSegments,
    formatCleanMeaning,
    shortenMeaning,
    escapeHtml,
    shuffle
  };
})();

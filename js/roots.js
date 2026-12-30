/* ==========================================================================
   LexiLeap 5.0 Root & Word-Family Expansion Engine (Anti-Spoiler Back-Card)
   Tier 1: 110+ high-frequency Latin/Greek roots (CET-4/6/Kaoyan/TOEFL)
   Tier 2: Morphological stem / derivative family matching in active lexicon
   Tier 3: Confusable look-alike word fallback (edit distance <= 2)
   ========================================================================== */
(function () {
  // High-frequency academic roots: { keys: [substrings], label, meaning }
  const ROOTS = [
    { keys: ['spect', 'spic'], label: '-spect- / -spic-', meaning: '看' },
    { keys: ['dict', 'dic'], label: '-dict-', meaning: '说；断言' },
    { keys: ['duct', 'duc'], label: '-duc- / -duct-', meaning: '引导；带来' },
    { keys: ['fer'], label: '-fer-', meaning: '带；拿；承载' },
    { keys: ['ject'], label: '-ject-', meaning: '投掷；扔' },
    { keys: ['port'], label: '-port-', meaning: '搬运；港口' },
    { keys: ['scrib', 'script'], label: '-scrib- / -script-', meaning: '写；记录' },
    { keys: ['struct'], label: '-struct-', meaning: '建造；结构' },
    { keys: ['tract'], label: '-tract-', meaning: '拉；拖；吸引' },
    { keys: ['vis', 'vid'], label: '-vis- / -vid-', meaning: '看；视觉' },
    { keys: ['vert', 'vers'], label: '-vert- / -vers-', meaning: '转；改变' },
    { keys: ['press'], label: '-press-', meaning: '压；按' },
    { keys: ['pose', 'posit'], label: '-pos- / -posit-', meaning: '放置' },
    { keys: ['miss', 'mit'], label: '-mit- / -miss-', meaning: '送；发出' },
    { keys: ['cept', 'ceiv', 'capt'], label: '-cept- / -capt-', meaning: '抓；拿；接受' },
    { keys: ['flect', 'flex'], label: '-flect- / -flex-', meaning: '弯曲' },
    { keys: ['form'], label: '-form-', meaning: '形状；形成' },
    { keys: ['graph', 'gram'], label: '-graph- / -gram-', meaning: '写；画；记录' },
    { keys: ['log', 'loqu'], label: '-log- / -loqu-', meaning: '言说；学科' },
    { keys: ['pel', 'puls'], label: '-pel- / -puls-', meaning: '推；驱动' },
    { keys: ['pend', 'pens'], label: '-pend- / -pens-', meaning: '悬挂；花费；称重' },
    { keys: ['rupt'], label: '-rupt-', meaning: '打破；断裂' },
    { keys: ['sens', 'sent'], label: '-sens- / -sent-', meaning: '感觉；情绪' },
    { keys: ['sist', 'stat', 'stit'], label: '-sist- / -stat-', meaning: '站立；坚持' },
    { keys: ['tain', 'ten', 'tin'], label: '-tain- / -ten-', meaning: '持；保持' },
    { keys: ['tend', 'tens', 'tent'], label: '-tend- / -tens-', meaning: '伸展；趋向' },
    { keys: ['vent', 'ven'], label: '-ven- / -vent-', meaning: '来；到达' },
    { keys: ['voc', 'vok'], label: '-voc- / -vok-', meaning: '喊叫；声音' },
    { keys: ['cred'], label: '-cred-', meaning: '相信；信用' },
    { keys: ['curr', 'curs', 'cour'], label: '-cur- / -curs-', meaning: '跑；流动' },
    { keys: ['fact', 'fect', 'fic'], label: '-fac- / -fect-', meaning: '做；制造' },
    { keys: ['flu', 'flux'], label: '-flu-', meaning: '流动' },
    { keys: ['grad', 'gress'], label: '-grad- / -gress-', meaning: '步；走；级' },
    { keys: ['graph'], label: '-graph-', meaning: '书写；图像' },
    { keys: ['habit', 'hibit'], label: '-habit- / -hibit-', meaning: '居住；持有' },
    { keys: ['junct', 'join'], label: '-junct- / -join-', meaning: '连接；结合' },
    { keys: ['lect', 'leg', 'lig'], label: '-lect- / -lig-', meaning: '选择；收集；读' },
    { keys: ['loc'], label: '-loc-', meaning: '地方；位置' },
    { keys: ['luc', 'lum', 'lus'], label: '-luc- / -lum-', meaning: '光；明亮' },
    { keys: ['manu', 'mani'], label: '-manu-', meaning: '手；手工' },
    { keys: ['medi', 'mid'], label: '-medi-', meaning: '中间' },
    { keys: ['mem', 'min'], label: '-mem-', meaning: '记忆' },
    { keys: ['migr'], label: '-migr-', meaning: '迁移；移动' },
    { keys: ['mini', 'minu'], label: '-mini-', meaning: '小；减少' },
    { keys: ['mob', 'mot', 'mov'], label: '-mob- / -mot-', meaning: '移动；动' },
    { keys: ['morph'], label: '-morph-', meaning: '形态；变形' },
    { keys: ['mort'], label: '-mort-', meaning: '死亡' },
    { keys: ['mut'], label: '-mut-', meaning: '改变；变换' },
    { keys: ['nat', 'nasc'], label: '-nat-', meaning: '出生；自然' },
    { keys: ['neg'], label: '-neg-', meaning: '否认；否定' },
    { keys: ['nom', 'nym'], label: '-nom- / -nym-', meaning: '名字；法则' },
    { keys: ['not'], label: '-not-', meaning: '知道；标记' },
    { keys: ['nov'], label: '-nov-', meaning: '新；更新' },
    { keys: ['numer'], label: '-numer-', meaning: '数字；计数' },
    { keys: ['opt'], label: '-opt-', meaning: '选择；视力' },
    { keys: ['ord', 'ordin'], label: '-ord-', meaning: '顺序；命令' },
    { keys: ['path', 'pass'], label: '-path- / -pass-', meaning: '感受；忍受' },
    { keys: ['ped', 'pod'], label: '-ped-', meaning: '脚；儿童' },
    { keys: ['phon'], label: '-phon-', meaning: '声音' },
    { keys: ['phot'], label: '-phot-', meaning: '光' },
    { keys: ['plac', 'pleas'], label: '-plac-', meaning: '取悦；平静' },
    { keys: ['plen', 'plet'], label: '-plen- / -plet-', meaning: '满；充满' },
    { keys: ['plic', 'ply'], label: '-plic- / -ply-', meaning: '折叠；多重' },
    { keys: ['pol', 'polit'], label: '-polit-', meaning: '城市；政治' },
    { keys: ['prim', 'prin'], label: '-prim-', meaning: '第一；首要' },
    { keys: ['prob', 'prov'], label: '-prob- / -prov-', meaning: '测试；证明' },
    { keys: ['psych'], label: '-psych-', meaning: '心理；精神' },
    { keys: ['quir', 'quest', 'quis'], label: '-quir- / -quest-', meaning: '寻求；询问' },
    { keys: ['rect', 'reg'], label: '-rect- / -reg-', meaning: '直；统治；规则' },
    { keys: ['sci'], label: '-sci-', meaning: '知道；科学' },
    { keys: ['sect', 'seg'], label: '-sect-', meaning: '切割；分段' },
    { keys: ['sequ', 'secut'], label: '-sequ- / -secut-', meaning: '跟随；连续' },
    { keys: ['serv'], label: '-serv-', meaning: '服务；保留' },
    { keys: ['sign'], label: '-sign-', meaning: '记号；标志' },
    { keys: ['simil', 'simul'], label: '-simil-', meaning: '相似；同时' },
    { keys: ['solv', 'solut'], label: '-solv- / -solut-', meaning: '松开；解决' },
    { keys: ['son'], label: '-son-', meaning: '声音' },
    { keys: ['soph'], label: '-soph-', meaning: '智慧' },
    { keys: ['spec'], label: '-spec-', meaning: '种类；看' },
    { keys: ['spir'], label: '-spir-', meaning: '呼吸；精神' },
    { keys: ['strict', 'string'], label: '-strict-', meaning: '拉紧；约束' },
    { keys: ['sum', 'sumpt'], label: '-sum- / -sumpt-', meaning: '拿取；总计' },
    { keys: ['tact', 'tang', 'tig'], label: '-tact- / -tang-', meaning: '接触' },
    { keys: ['techn'], label: '-techn-', meaning: '技艺；技术' },
    { keys: ['tele'], label: 'tele-', meaning: '远距离' },
    { keys: ['temp'], label: '-temp-', meaning: '时间；调节' },
    { keys: ['term'], label: '-term-', meaning: '界限；终止' },
    { keys: ['terr'], label: '-terr-', meaning: '土地；地域' },
    { keys: ['test'], label: '-test-', meaning: '见证；测试' },
    { keys: ['text'], label: '-text-', meaning: '编织；文本' },
    { keys: ['therm'], label: '-therm-', meaning: '热；温度' },
    { keys: ['tort'], label: '-tort-', meaning: '扭曲' },
    { keys: ['trib'], label: '-trib-', meaning: '给予；分配' },
    { keys: ['turb'], label: '-turb-', meaning: '搅动；混乱' },
    { keys: ['vac', 'van', 'void'], label: '-vac- / -van-', meaning: '空；虚无' },
    { keys: ['val', 'vail'], label: '-val- / -vail-', meaning: '价值；强壮' },
    { keys: ['vari'], label: '-vari-', meaning: '变化；多样' },
    { keys: ['ver'], label: '-ver-', meaning: '真实' },
    { keys: ['via', 'vey'], label: '-via-', meaning: '道路；途径' },
    { keys: ['vict', 'vinc'], label: '-vict- / -vinc-', meaning: '征服；胜利' },
    { keys: ['vit', 'viv'], label: '-vit- / -viv-', meaning: '生命；活' },
    { keys: ['volv', 'volut'], label: '-volv- / -volut-', meaning: '卷；旋转' },
    { keys: ['bio'], label: 'bio-', meaning: '生命；生物' },
    { keys: ['chron'], label: '-chron-', meaning: '时间' },
    { keys: ['geo'], label: 'geo-', meaning: '地球；地理' },
    { keys: ['hydr'], label: 'hydr-', meaning: '水' },
    { keys: ['micro'], label: 'micro-', meaning: '微小' },
    { keys: ['macro', 'magn'], label: 'magn- / macro-', meaning: '大；宏大' },
    { keys: ['multi'], label: 'multi-', meaning: '多；多种' },
    { keys: ['auto'], label: 'auto-', meaning: '自己；自动' },
    { keys: ['trans'], label: 'trans-', meaning: '跨越；转变' },
    { keys: ['inter'], label: 'inter-', meaning: '在…之间；相互' },
    { keys: ['super', 'sur'], label: 'super-', meaning: '超过；在…之上' }
  ];

  const SUFFIXES = [
    'ization', 'isation', 'ational', 'iveness', 'fulness', 'lessness',
    'ication', 'ability', 'ibility', 'ically', 'ment', 'tion', 'sion',
    'ance', 'ence', 'able', 'ible', 'ious', 'eous', 'less', 'ness',
    'ship', 'ward', 'wise', 'ize', 'ise', 'ify', 'ate', 'ful', 'ous',
    'ive', 'ary', 'ory', 'ity', 'ing', 'est', 'ism', 'ist', 'al', 'ic', 'ly', 'er', 'or', 'ed'
  ];

  const PREFIXES = ['counter', 'under', 'over', 'inter', 'trans', 'super', 'multi', 'micro', 'anti', 'auto', 'semi', 'fore', 'pre', 'pro', 'mis', 'dis', 'non', 'sub', 'out', 'un', 're', 'im', 'in', 'ir', 'il', 'en', 'em', 'co', 'de'];

  function extractStem(word) {
    let w = word.toLowerCase().replace(/[^a-z]/g, '');
    if (w.length <= 4) return w;
    for (const pre of PREFIXES) {
      if (w.startsWith(pre) && w.length - pre.length >= 4) {
        w = w.slice(pre.length);
        break;
      }
    }
    for (const suf of SUFFIXES) {
      if (w.endsWith(suf) && w.length - suf.length >= 4) {
        w = w.slice(0, -suf.length);
        break;
      }
    }
    return w;
  }

  function editDistance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
      }
    }
    return dp[m][n];
  }

  function formatPosShort(rawPos) {
    if (!rawPos) return '';
    const tokens = String(rawPos)
      .split(/[;,/，；\s]+/)
      .map(t => t.trim().replace(/\.+$/, ''))
      .filter(Boolean);
    if (!tokens.length) return '';
    const unique = [];
    for (const t of tokens) {
      const normalized = t.toLowerCase();
      if (!unique.includes(normalized)) unique.push(normalized);
      if (unique.length >= 2) break;
    }
    return unique.map(t => `${t}.`).join(' / ');
  }

  /**
   * Find related root / word-family / look-alike words in the active lexicon
   * Returns { kindLabel, rootBadge, items: [{ w, pos, cn }] } or null
   */
  function findRelatedWords(targetWord, allWords, limit = 4) {
    if (!targetWord || !Array.isArray(allWords) || !allWords.length) return null;
    const lw = targetWord.toLowerCase();

    // Tier 1: High-frequency Latin/Greek root match (prefer longer root key match first)
    let matchedRoot = null;
    let matchedKeyLen = 0;
    for (const root of ROOTS) {
      for (const key of root.keys) {
        if (key.length >= 3 && lw.includes(key) && lw.length >= key.length + 1 && key.length > matchedKeyLen) {
          matchedRoot = root;
          matchedKeyLen = key.length;
        }
      }
    }

    if (matchedRoot) {
      const peers = [];
      for (let i = 0; i < allWords.length; i++) {
        const item = allWords[i];
        const iw = item.w.toLowerCase();
        if (iw === lw || iw.length < 4) continue;
        if (matchedRoot.keys.some(k => iw.includes(k))) {
          peers.push(item);
          if (peers.length >= 24) break;
        }
      }
      if (peers.length >= 1) {
        // Prioritize words sharing close length / varied forms
        peers.sort((a, b) => Math.abs(a.w.length - lw.length) - Math.abs(b.w.length - lw.length));
        return {
          kindLabel: '相同词根扩展',
          rootBadge: `${matchedRoot.label} = ${matchedRoot.meaning}`,
          items: peers.slice(0, limit).map(x => ({ w: x.w, pos: formatPosShort(x.pos), cn: window.LexiConfig.shortenMeaning(x.cn) }))
        };
      }
    }

    // Tier 2: Morphological stem / word family match
    const stem = extractStem(lw);
    if (stem.length >= 4) {
      const family = [];
      const stemPrefix = stem.slice(0, Math.min(stem.length, 6));
      for (let i = 0; i < allWords.length; i++) {
        const item = allWords[i];
        const iw = item.w.toLowerCase();
        if (iw === lw) continue;
        if (iw.includes(stemPrefix) && Math.abs(iw.length - lw.length) <= 7) {
          family.push(item);
          if (family.length >= 16) break;
        }
      }
      if (family.length >= 1) {
        return {
          kindLabel: '同族派生词',
          rootBadge: `词干 ${stemPrefix}-`,
          items: family.slice(0, limit).map(x => ({ w: x.w, pos: formatPosShort(x.pos), cn: window.LexiConfig.shortenMeaning(x.cn) }))
        };
      }
    }

    // Tier 3: Confusable look-alike words (for short basic words like muse / gum)
    if (lw.length >= 3) {
      const similar = [];
      for (let i = 0; i < allWords.length; i++) {
        const item = allWords[i];
        const iw = item.w.toLowerCase();
        if (iw === lw || Math.abs(iw.length - lw.length) > 1) continue;
        const dist = editDistance(lw, iw);
        if (dist === 1 || (lw.length >= 5 && dist === 2 && iw[0] === lw[0])) {
          similar.push({ item, dist });
          if (similar.length >= 12) break;
        }
      }
      if (similar.length >= 1) {
        similar.sort((a, b) => a.dist - b.dist);
        return {
          kindLabel: '形近易混词',
          rootBadge: '拼写对比记忆',
          items: similar.slice(0, limit).map(x => ({ w: x.item.w, pos: formatPosShort(x.item.pos), cn: window.LexiConfig.shortenMeaning(x.item.cn) }))
        };
      }
    }

    return null;
  }

  window.LexiRoots = {
    findRelatedWords,
    formatPosShort
  };
})();

/* ============================================================================
 * 02-lexicon.js — 「日常治愈 + 浪漫梦核」诗意词牌库与命题引擎（ES2017）
 * 支持同频整组发牌、单格不重复重抽、多字主词命题适配、3x2 诗意注脚与拼音标注。
 * ============================================================================ */
(function (global) {
  'use strict';

  global.Constitute = global.Constitute || {};

  // 多样化主词库：单字与多字自然并存
  var HERO_SUBJECTS = [
    { text: '我', en: 'SELF', pinyin: ['wǒ'], seal: '己' },
    { text: '夢', en: 'DREAM', pinyin: ['mèng'], seal: '梦' },
    { text: '你', en: 'YOU', pinyin: ['nǐ'], seal: '君' },
    { text: '夏天', en: 'SUMMER', pinyin: ['xià', 'tiān'], seal: '夏' },
    { text: '心脏', en: 'HEART', pinyin: ['xīn', 'zàng'], seal: '心' },
    { text: '此刻', en: 'NOW', pinyin: ['cǐ', 'kè'], seal: '壹' },
    { text: '白昼梦', en: 'DAYDREAM', pinyin: ['bái', 'zhòu', 'mèng'], seal: '昼' },
    { text: '晚风', en: 'BREEZE', pinyin: ['wǎn', 'fēng'], seal: '风' },
    { text: '温柔', en: 'TENDER', pinyin: ['wēn', 'róu'], seal: '柔' },
    { text: '2026', en: 'TWENTY-SIX', pinyin: ['è', 'r', 'l', 'i', 'ù'], seal: '廿六' },
    { text: '自由', en: 'FREE', pinyin: ['zì', 'yóu'], seal: '游' },
    { text: '玫瑰', en: 'ROSE', pinyin: ['méi', 'guī'], seal: '花' },
    { text: '构成', en: 'FORM', pinyin: ['gōu', 'chéng'], seal: '壹' }
  ];

  // 常见汉字拼音简表（用于生命图谱纵排拼音标题动态标注）
  var PINYIN_MAP = {
    '构': 'gōu', '構': 'gōu', '成': 'chéng', '我': 'wǒ', '你': 'nǐ', '他': 'tā', '她': 'tā',
    '梦': 'mèng', '夢': 'mèng', '心': 'xīn', '脏': 'zàng', '夏': 'xià', '天': 'tiān',
    '春': 'chūn', '秋': 'qiū', '冬': 'dōng', '风': 'fēng', '云': 'yún', '海': 'hǎi',
    '月': 'yuè', '光': 'guāng', '影': 'yǐng', '星': 'xīng', '辰': 'chén', '爱': 'ài',
    '愛': 'ài', '花': 'huā', '树': 'shù', '山': 'shān', '水': 'shuǐ', '河': 'hé',
    '此': 'cǐ', '刻': 'kè', '白': 'bái', '昼': 'zhòu', '晚': 'wǎn', '温': 'wēn',
    '柔': 'róu', '自': 'zì', '由': 'yóu', '人': 'rén', '生': 'shēng', '灵': 'líng',
    '魂': 'hún', '诗': 'shī', '歌': 'gē', '茶': 'chá', '雨': 'yǔ', '雪': 'xuě',
    '夜': 'yè', '晨': 'chén', '雾': 'wù', '岛': 'dǎo', '岸': 'àn', '纸': 'zhǐ',
    '船': 'chuán', '鸟': 'niǎo', '鱼': 'yú', '鲸': 'jīng', '知': 'zhī', '言': 'yán',
    '语': 'yǔ', '声': 'shēng', '色': 'sè', '香': 'xiāng', '味': 'wèi', '热': 'rè',
    '烈': 'liè', '慢': 'màn', '甜': 'tián', '暖': 'nuǎn', '青': 'qīng', '蓝': 'lán',
    '绿': 'lǜ', '红': 'hóng', '黑': 'hēi', '金': 'jīn', '银': 'yín', '玉': 'yù',
    '小': 'xiǎo', '大': 'dà', '好': 'hǎo', '真': 'zhēn', '诚': 'chéng', '远': 'yuǎn',
    '方': 'fāng', '路': 'lù', '家': 'jiā', '城': 'chéng', '市': 'shì', '街': 'jiē',
    '巷': 'xiàng', '窗': 'chuāng', '灯': 'dēng', '火': 'huǒ', '书': 'shū', '信': 'xìn',
    '画': 'huà', '曲': 'qǔ', '律': 'lǜ', '动': 'dòng', '跳': 'tiào', '望': 'wàng',
    '念': 'niàn', '想': 'xiǎng', '思': 'sī', '恋': 'liàn', '欢': 'huān', '喜': 'xǐ',
    '乐': 'lè', '安': 'ān', '宁': 'níng', '静': 'jìng', '清': 'qīng', '朗': 'lǎng',
    '明': 'míng', '亮': 'liàng', '微': 'wēi', '尘': 'chén', '烟': 'yān', '霞': 'xiá',
    '露': 'lù', '霜': 'shuāng', '叶': 'yè', '草': 'cǎo', '林': 'lín', '森': 'sēn',
    '竹': 'zhú', '松': 'sōng', '梅': 'méi', '兰': 'lán', '菊': 'jú', '桃': 'táo',
    '杏': 'xìng', '樱': 'yīng', '梨': 'lí', '橘': 'jú', '苹': 'píng', '果': 'guǒ',
    '猫': 'māo', '狗': 'gǒu', '鹿': 'lù', '鹤': 'hè', '蝶': 'dié', '蝉': 'chán',
    '玫': 'méi', '瑰': 'guī', '裴': 'péi', '陆': 'lù', '羽': 'yǔ', '深': 'shēn',
    '浅': 'qiǎn', '新': 'xīn', '旧': 'jiù', '初': 'chū', '终': 'zhōng', '一': 'yī',
    '二': 'èr', '三': 'sān', '四': 'sì', '五': 'wǔ', '六': 'liù', '七': 'qī',
    '八': 'bā', '九': 'jiǔ', '十': 'shí', '百': 'bǎi', '千': 'qiān', '万': 'wàn'
  };

  // 命题句式模板（前文 + 主词 + 后文）
  var TITLE_FRAMES = [
    { id: 'bracket', pre: '「', post: '」由什么构成？', quote: false },
    { id: 'dream', pre: '你的 ', post: ' 由什么構成', quote: false },
    { id: 'constitute', pre: '构成「', post: '」的是', quote: false },
    { id: 'simple', pre: '', post: ' 的構成', quote: false },
    { id: 'heartbeat', pre: '你的', post: '为何跳动', quote: false },
    { id: 'atlas', pre: '', post: ' · 构成', quote: false }
  ];

  // 五组「日常治愈 + 浪漫梦核」同频诗意词牌组
  // 每组含 14-18 个同频词项，支持 10 格/9 格/6 格无缝发牌 + 单格不重复重抽
  var DECKS = [
    {
      id: 'healing_life',
      defaultSubject: '我',
      defaultFrame: 'bracket',
      subtitle: '风吹过的时候，万事万物都在发亮。',
      signature: '记于今日',
      items: [
        { title: '理想主义', note: '明知山海遥远，仍愿意为一次日落出发。' },
        { title: '很远的远方', note: '车窗掠过的云层，总像未寄出的明信片。' },
        { title: '普通的苹果', note: '日常里最不起眼的甜，恰恰最让人安心。' },
        { title: '茂盛的树', note: '在风里轻轻摇晃，把夏天漏成满地碎金。' },
        { title: '我是谁？', note: '站在光影交界处，慢慢认识自己的轮廓。' },
        { title: '数不清的瞬间', note: '快门没来得及留下的，都存在了体温里。' },
        { title: '音乐和现场', note: '鼓点震落疲惫，那一刻我们与世界同频。' },
        { title: '阳光和摇曳的光斑', note: '手背上跳动的树影，是下午三点的情书。' },
        { title: '带着海水的贝壳', note: '贴近耳边，就能听见潮汐轻轻折返。' },
        { title: '晚风里的便利店', note: '亮着暖黄的灯，接住所有归途的微凉。' },
        { title: '刚切开的橙子', note: '细碎的果香散开，像心情突然放晴。' },
        { title: '耳机里的单曲循环', note: '把一段普通步行，走成自己的电影片头。' },
        { title: '窗边发呆的猫', note: '不赶时间，只负责晒暖一整块地板。' },
        { title: '雨后潮湿的柏油路', note: '倒映着霓虹与云，踩上去满是清冽。' },
        { title: '手写的小纸条', note: '墨迹微微晕开，留着说话时的语气。' },
        { title: '一次突如其来的大笑', note: '毫无防备地溢出胸口，比烟花更轻盈。' }
      ]
    },
    {
      id: 'dreamcore_memory',
      defaultSubject: '夢',
      defaultFrame: 'dream',
      subtitle: '在醒来之前，把光影再留一秒。',
      signature: '拾梦录',
      items: [
        { title: '童年', note: '蝉鸣拉得很长的午后，冰棍滴在石阶上。' },
        { title: '记忆最深的场景', note: '回头看去，那一帧至今仍然自带柔光。' },
        { title: 'TA的眼睛', note: '像盛着碎星的湖水，一眼就跌进潮汐。' },
        { title: 'TA的话语', note: '轻轻落进心里，很多年后依然有回声。' },
        { title: '心动', note: '世界忽然静音半拍，只剩呼吸在发烫。' },
        { title: '醒来忘掉的梦', note: '不记得情节，却留下一整个早晨的温柔。' },
        { title: '反复回放的夏天', note: '橘子汽水、白衬衫，和永远不散的黄昏。' },
        { title: '幸福感的来源', note: '被记住的小习惯，与恰逢其时的拥抱。' },
        { title: '你', note: '兜兜转转所有碎片，最后都拼向你。' },
        { title: '气味、光影、声音', note: '雨前青草、百叶窗斜阳、远处的列车。' },
        { title: '没寄出的晚安', note: '停在输入框里，替我陪你看过同一轮月。' },
        { title: '蓝调时刻', note: '天色将暗未暗，最适合悄悄许一个愿。' },
        { title: '失重与漂浮', note: '在云海边缘游弋，不必急着落回地面。' },
        { title: '旧胶片里的笑声', note: '颗粒感有点重，但快乐一点也没褪色。' },
        { title: '玻璃弹珠里的光', note: '转一转角度，就能藏进整座微型宇宙。' }
      ]
    },
    {
      id: 'poetic_fantasy',
      defaultSubject: '你',
      defaultFrame: 'simple',
      subtitle: '风动云涌鸟惊起。',
      signature: '白日画册',
      items: [
        { title: '你是谁？', note: '先抛出一个轻飘飘的问号，留给风回答。' },
        { title: '梦想的纸船', note: '折好放进浅溪，去往地图之外的海岸。' },
        { title: '太妃糖', note: '融化得很慢，像被仔细珍藏的一点甜。' },
        { title: '油画，模糊的梦', note: '笔触不用太工整，留白处自己会生长。' },
        { title: '无解方程', note: '不必急着求证，有些浪漫本来就没有答案。' },
        { title: '春林初盛', note: '新芽悄悄冒头，一切都在往更亮处去。' },
        { title: '野心', note: '藏在温和外表下，一朵热烈绽放的鸢尾。' },
        { title: '作为河流，以不息为本能', note: '绕过礁石也奔涌向前，带着粼粼星光。' },
        { title: '你是 自由的风', note: '不被定义，只沿着喜欢的方向轻轻吹过。' },
        { title: '口袋里的月亮', note: '夜色深的时候，掏出来照亮脚下两步。' },
        { title: '会发光的云', note: '傍晚六点半，天空突然送来一幅水彩。' },
        { title: '未拆封的奇迹', note: '总相信转角之后，还藏着下一份惊喜。' },
        { title: '微醺的星屑', note: '落在肩头不肯走，陪着晚归的人散步。' },
        { title: '游出画框的鱼', note: '尾巴一摆，就把平凡日子搅起温柔涟漪。' }
      ]
    },
    {
      id: 'eastern_breeze',
      defaultSubject: '此刻',
      defaultFrame: 'simple',
      subtitle: '松弛如风，自成山水。',
      signature: '山风草木',
      items: [
        { title: '你是谁？', note: '在竹影摇曳处停一停，听见自己的回响。' },
        { title: '孤雁与长空', note: '掠过清朗天际，自在不问来处与归途。' },
        { title: '悠悠江水', note: '慢慢流淌的时光，教会我不再匆忙。' },
        { title: '南京的梅雨', note: '梧桐叶滴落水珠，空气里满是青绿诗意。' },
        { title: '半盏清茶', note: '热气氤氲散开，烦躁也跟着轻了下来。' },
        { title: '风沙星斗', note: '抬头看一眼夜幕，心事便显得如此渺小。' },
        { title: '草木与山风', note: '走进自然里，整个人瞬间重新充好了电。' },
        { title: '慢半拍的下午', note: '允许自己虚度光阴，看云慢慢变幻形状。' },
        { title: '松弛感', note: '顺其自然地盛开，不急着和谁一较高下。' },
        { title: '窗前竹影', note: '一抹翡翠印在纸上，风动时便成了画。' },
        { title: '小城黄昏', note: '炊烟与橘红晚霞交融，人间值得慢慢爱。' },
        { title: '一纸新墨', note: '落笔随心，把今天的心情折成书签。' },
        { title: '林间白鹤', note: '羽翼沾着微光，穿过九重山岚自在飞去。' },
        { title: '我是谁不重要', note: '此刻正感受着微风与心跳，便已足够。' }
      ]
    },
    {
      id: 'spark_passion',
      defaultSubject: '心脏',
      defaultFrame: 'heartbeat',
      subtitle: '每一次跳动，都在奔赴热爱。',
      signature: '心跳档案',
      items: [
        { title: '故土与归处', note: '无论走得多远，心底总有一盏不灭的灯。' },
        { title: '热爱与灵感', note: '脑海突然亮起火花，把普通日常点燃。' },
        { title: '执念', note: '对喜欢的事物保持笨拙而炽热的偏爱。' },
        { title: '努力与机遇', note: '默默蓄力的日子，终会遇见顺风的潮水。' },
        { title: '砰', note: '听见胸口剧烈一响，知道自己鲜活地活着。' },
        { title: '未来', note: '像尚未涂满的画布，充满让人期待的留白。' },
        { title: '约定', note: '和朋友拉钩的下一场旅行，一直在倒计时。' },
        { title: '爱', note: '爱具体的人，爱清晨的粥，也爱勇敢的自己。' },
        { title: '答案', note: '一边走一边写，脚步本身就是最好的回答。' },
        { title: '多面手', note: '温柔与锋芒并存，每一个切片都是我。' },
        { title: '真诚', note: '同频的人是礼物，坦诚是最高级的浪漫。' },
        { title: '当下的瞬间', note: '蝴蝶掠过火光，此刻值得被无限放大。' },
        { title: '创作欲', note: '把说不出口的情绪，统统酿成句子与画面。' },
        { title: '未完待续', note: '故事刚刚翻到精彩处，下一页由我落笔。' }
      ]
    }
  ];

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function shuffleCopy(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function getDeckById(id) {
    for (var i = 0; i < DECKS.length; i += 1) {
      if (DECKS[i].id === id) {
        return DECKS[i];
      }
    }
    return DECKS[0];
  }

  function getFrameById(id) {
    for (var i = 0; i < TITLE_FRAMES.length; i += 1) {
      if (TITLE_FRAMES[i].id === id) {
        return TITLE_FRAMES[i];
      }
    }
    return TITLE_FRAMES[0];
  }

  /**
   * 为任意中文/英文主词生成纵排拼音标注（生命图谱用）
   */
  function getPinyinTokens(text) {
    var str = String(text || '构成').trim() || '构成';
    var chars = Array.from ? Array.from(str) : str.split('');
    var out = [];
    for (var i = 0; i < chars.length; i += 1) {
      var ch = chars[i];
      if (!ch || /\s/.test(ch)) {
        continue;
      }
      var py = PINYIN_MAP[ch] || '';
      out.push({ char: ch, pinyin: py });
    }
    return out;
  }

  /**
   * 整组同频发牌（返回 10 个槽位，兼容 10 格/9 格/6 格，且保持首尾韵律）
   */
  function dealDeck(deckId, keepExisting) {
    var deck = deckId ? getDeckById(deckId) : pickRandom(DECKS);
    var pool = deck.items.slice();
    // 前 10 条本身按最佳叙事顺序排列；若重复洗同一套，做轻度洗牌增添新鲜感
    var ordered = keepExisting ? shuffleCopy(pool) : pool;
    var defaultPercents = [20, 18, 16, 15, 19, 12, 10, 10, 10, 10];
    var slots = [];
    for (var i = 0; i < 10; i += 1) {
      var item = ordered[i % ordered.length];
      slots.push({
        title: item.title,
        note: item.note,
        percent: defaultPercents[i],
        edited: false
      });
    }
    return {
      deckId: deck.id,
      subtitle: deck.subtitle,
      signature: deck.signature,
      defaultSubject: deck.defaultSubject,
      defaultFrame: deck.defaultFrame,
      slots: slots
    };
  }

  /**
   * 单格重抽一个不与当前画面重复的诗意词项（优先同气场词库，其次全词库）
   */
  function rollSingleItem(deckId, currentTitles) {
    var used = {};
    for (var i = 0; i < currentTitles.length; i += 1) {
      used[currentTitles[i]] = true;
    }
    var deck = getDeckById(deckId);
    var candidates = [];
    for (var j = 0; j < deck.items.length; j += 1) {
      if (!used[deck.items[j].title]) {
        candidates.push(deck.items[j]);
      }
    }
    if (candidates.length === 0) {
      // 跨全部治愈/梦核词库抽取，保证永远有新鲜感
      for (var d = 0; d < DECKS.length; d += 1) {
        var items = DECKS[d].items;
        for (var k = 0; k < items.length; k += 1) {
          if (!used[items[k].title]) {
            candidates.push(items[k]);
          }
        }
      }
    }
    if (candidates.length === 0) {
      return pickRandom(deck.items);
    }
    return pickRandom(candidates);
  }

  function getNextDeckId(currentDeckId) {
    var idx = 0;
    for (var i = 0; i < DECKS.length; i += 1) {
      if (DECKS[i].id === currentDeckId) {
        idx = i;
        break;
      }
    }
    return DECKS[(idx + 1) % DECKS.length].id;
  }

  function getNextFrameId(currentFrameId) {
    var idx = 0;
    for (var i = 0; i < TITLE_FRAMES.length; i += 1) {
      if (TITLE_FRAMES[i].id === currentFrameId) {
        idx = i;
        break;
      }
    }
    return TITLE_FRAMES[(idx + 1) % TITLE_FRAMES.length].id;
  }

  function pickRandomSubject(excludeText) {
    var pool = HERO_SUBJECTS.filter(function (s) { return s.text !== excludeText; });
    return pickRandom(pool.length ? pool : HERO_SUBJECTS);
  }

  function getSubjectMeta(text) {
    for (var i = 0; i < HERO_SUBJECTS.length; i += 1) {
      if (HERO_SUBJECTS[i].text === text) {
        return HERO_SUBJECTS[i];
      }
    }
    var trimmed = String(text || '我').trim() || '我';
    var chars = Array.from ? Array.from(trimmed) : trimmed.split('');
    return {
      text: trimmed,
      en: 'ESSENCE',
      seal: chars.slice(0, 2).join('')
    };
  }

  global.Constitute.lexicon = {
    HERO_SUBJECTS: HERO_SUBJECTS,
    TITLE_FRAMES: TITLE_FRAMES,
    DECKS: DECKS,
    getDeckById: getDeckById,
    getFrameById: getFrameById,
    getPinyinTokens: getPinyinTokens,
    dealDeck: dealDeck,
    rollSingleItem: rollSingleItem,
    getNextDeckId: getNextDeckId,
    getNextFrameId: getNextFrameId,
    pickRandomSubject: pickRandomSubject,
    getSubjectMeta: getSubjectMeta
  };
}(window));

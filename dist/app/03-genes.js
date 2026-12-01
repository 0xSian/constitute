/* ============================================================================
 * 03-genes.js — 四维艺术基因：构图 / 底色 / 质地 / 词牌 + 八套作品级世界 + 和谐约束
 * 统一 1080 × 1440 海报坐标；实时画布与高清导出共用同一套几何。ES2017。
 * ============================================================================ */
(function (global) {
  'use strict';

  var C = global.Constitute = global.Constitute || {};
  var W = 1080;
  var H = 1440;

  // --------------------------------------------------------------------------
  // 1. 底色（色盘 + 底景材质）
  // --------------------------------------------------------------------------
  var PALETTES = [
    {
      id: 'cobalt', name: '钴蓝丝', kind: 'silk', dark: true,
      bg: ['#050a36', '#0e1f9a', '#3260ff', '#a9c2ff'],
      ink: '#f3f6ff', muted: 'rgba(226,234,255,0.74)', accent: '#a8c6ff', accent2: '#ffd9a8',
      tones: ['#c9d8ff', '#86a9ff', '#eef2ff', '#5f80ff', '#b6c8ff', '#dfe7ff', '#97b6f8', '#f5f7ff', '#a6bbff', '#7090ff'],
      cellInk: '#0a1442', line: 'rgba(255,255,255,0.55)', grain: 0.10,
      shade: '#071040', light: '#e6eeff'
    },
    {
      id: 'crimson', name: '绯红丝', kind: 'silk', dark: true,
      bg: ['#24030d', '#8a0d2b', '#e2355e', '#ffbccb'],
      ink: '#fff4f6', muted: 'rgba(255,232,238,0.76)', accent: '#ffb3c3', accent2: '#ffe2b3',
      tones: ['#ffc9d4', '#f58aa3', '#fff0f3', '#e85a7c', '#ffd6c9', '#fde4ea', '#f7a3b6', '#fff6f2', '#f2b4c8', '#ec7090'],
      cellInk: '#3a0716', line: 'rgba(255,240,244,0.55)', grain: 0.11,
      shade: '#3b0614', light: '#fff0f2'
    },
    {
      id: 'celadon', name: '青瓷丝', kind: 'silk', dark: true,
      bg: ['#021b1a', '#0a564f', '#40ad96', '#cff4e6'],
      ink: '#effff9', muted: 'rgba(226,252,244,0.74)', accent: '#a3f0d4', accent2: '#f6e6a6',
      tones: ['#c8f1e2', '#7fd6bd', '#ecfff8', '#4fb79d', '#bfe9d9', '#def8ee', '#93dcc6', '#f4fffb', '#a9e4d0', '#62c4a8'],
      cellInk: '#05302a', line: 'rgba(228,255,246,0.5)', grain: 0.10,
      shade: '#032825', light: '#ecfff7'
    },
    {
      id: 'sky', name: '晴空', kind: 'cloud', dark: false,
      bg: ['#4d8fd1', '#93c3ec', '#d6eafa', '#ffffff'],
      ink: '#13243a', muted: 'rgba(19,36,58,0.66)', accent: '#2a5fa6', accent2: '#f0ae55',
      tones: ['#cfe2f2', '#b6d2eb', '#e9f2f9', '#d8d0bf', '#a6c6e5', '#f2ede3', '#c2d8ee', '#dfe9f3', '#bcd1e6', '#e6dbc8'],
      cellInk: '#1b2a3c', line: 'rgba(255,255,255,0.9)', grain: 0.06,
      shade: '#1d3557', light: '#f7fbff'
    },
    {
      id: 'dusk', name: '晚霞', kind: 'cloud', dark: false,
      bg: ['#d98a9a', '#f2b9a6', '#fbe0cf', '#fff7ef'],
      ink: '#3a1f28', muted: 'rgba(58,31,40,0.66)', accent: '#b0435c', accent2: '#5f74b3',
      tones: ['#f6d9cf', '#eec3c9', '#fbebe2', '#e5cbd8', '#fde9dc', '#ecd1d3', '#f3dccd', '#f7e6e0', '#e9d3dc', '#f9ece4'],
      cellInk: '#3a1f28', line: 'rgba(255,250,246,0.92)', grain: 0.07,
      shade: '#5a2a3a', light: '#fff6ef'
    },
    {
      id: 'mint', name: '薄荷梦', kind: 'mist', dark: false,
      bg: ['#b9eed5', '#fff3c4', '#cbe4ff', '#ffd4e2'],
      ink: '#173f73', muted: 'rgba(23,63,115,0.7)', accent: '#ff7657', accent2: '#2c7bf0',
      tones: ['#a8e3ff', '#ffd2a6', '#c2f1c8', '#ffc1d4', '#e3d4ff', '#fff0a6', '#9de5d6', '#ffb7a4', '#cddfff', '#f6e0bf'],
      cellInk: '#173f73', line: 'rgba(255,255,255,0.85)', grain: 0.06,
      shade: '#1f4c7a', light: '#fffdf2'
    },
    {
      id: 'pulse', name: '心跳夜', kind: 'pulse', dark: true,
      bg: ['#010106', '#05082a', '#0c22d6', '#ff2b4e'],
      ink: '#f2f4ff', muted: 'rgba(220,228,255,0.7)', accent: '#3a64ff', accent2: '#ff2b4e',
      tones: ['#0b1450', '#101a63', '#0a0f3a', '#152280', '#0d1446', '#1a1f5c', '#0e1752', '#11185e', '#2a0b24', '#0c1349'],
      cellInk: '#eef1ff', line: '#4a6dff', grain: 0.09,
      shade: '#010106', light: '#e8edff'
    },
    {
      id: 'stardust', name: '星尘', kind: 'nebula', dark: true,
      bg: ['#05050a', '#151229', '#3e2c72', '#cfb2ff'],
      ink: '#f5f2ea', muted: 'rgba(240,236,228,0.72)', accent: '#dcc8ff', accent2: '#f4cf78',
      tones: ['#2a2544', '#332c55', '#221e38', '#3b3264', '#2b2747', '#40365f', '#26223e', '#4a3b70', '#4a2c48', '#2e2a4a'],
      cellInk: '#f5f2ea', line: 'rgba(245,242,234,0.42)', grain: 0.09,
      shade: '#05050a', light: '#f3eefc'
    },
    {
      id: 'klein', name: '克莱因', kind: 'archive', dark: true,
      bg: ['#000000', '#00071c', '#002fa7', '#6a8eff'],
      ink: '#f2f5ff', muted: 'rgba(214,224,255,0.7)', accent: '#3a6bff', accent2: '#ffffff',
      tones: ['#002fa7', '#0c1631', '#0f1d44', '#08112a', '#13245a', '#0a1636', '#002789', '#101c3d', '#0b1838', '#16285f'],
      cellInk: '#f2f5ff', line: 'rgba(120,150,255,0.55)', grain: 0.10,
      shade: '#000000', light: '#e4ebff'
    },
    {
      id: 'gallery', name: '白廊', kind: 'gallery', dark: false,
      bg: ['#ffffff', '#f6f6f8', '#e7e8f2', '#d6d9ee'],
      ink: '#16171f', muted: 'rgba(22,23,31,0.62)', accent: '#d21f2b', accent2: '#3c3fd8',
      tones: ['#f2f3f8', '#eceef6', '#f5f1f3', '#ebf2f7', '#eef6f4', '#f1f2f9', '#f4f4f7', '#ecf1f8', '#f2f3fa', '#eef3f8'],
      cellInk: '#16171f', line: 'rgba(22,23,31,0.55)', grain: 0.04,
      shade: '#1c1d3a', light: '#ffffff'
    },
    {
      id: 'notebook', name: '稿纸', kind: 'paper', dark: false,
      bg: ['#f6f2e8', '#eee7d6', '#e1d8c3', '#c9bea4'],
      ink: '#1c1b19', muted: 'rgba(28,27,25,0.62)', accent: '#c4362c', accent2: '#2c57a6',
      tones: ['#f0d3bf', '#d5e1e8', '#ede0b4', '#dbe6cf', '#ebcfd6', '#d3d9ee', '#f2dcc0', '#dce9e3', '#eadbcf', '#e4dcef'],
      cellInk: '#1c1b19', line: '#1f1e1b', grain: 0.08,
      shade: '#2a251c', light: '#fbf8f0'
    },
    {
      id: 'xuan', name: '宣纸', kind: 'xuan', dark: false,
      bg: ['#f4f1e7', '#e8e2d2', '#a7cbb4', '#1f6b4b'],
      ink: '#15221b', muted: 'rgba(21,34,27,0.64)', accent: '#b5302a', accent2: '#1d7a52',
      tones: ['#dcefe3', '#bfe1cc', '#e9f3ec', '#a7d4b9', '#d2eadb', '#c6e4d1', '#e2f1e7', '#b3d9c2', '#cfe8d8', '#9fcfb2'],
      cellInk: '#15221b', line: '#1d3a29', grain: 0.07,
      shade: '#10291d', light: '#f8f6ee'
    }
  ];

  // --------------------------------------------------------------------------
  // 2. 质地（框体材质 + 破格叠层 + 标题气质 三位一体，保证天然和谐）
  // --------------------------------------------------------------------------
  var FINISHES = [
    { id: 'glass', name: '磨砂', craft: 'glass', overlay: 'dust', typo: 'song', needs: 'any' },
    { id: 'polaroid', name: '拍立得', craft: 'polaroid', overlay: 'dapple', typo: 'hand', needs: 'any' },
    { id: 'soft', name: '柔光', craft: 'soft', overlay: 'koi', typo: 'duo', needs: 'light' },
    { id: 'neon', name: '霓虹', craft: 'neon', overlay: 'burst', typo: 'glitch', needs: 'dark' },
    { id: 'jigsaw', name: '咬合', craft: 'jigsaw', overlay: 'sparkle', typo: 'brush', needs: 'any' },
    { id: 'block', name: '色块', craft: 'block', overlay: 'dust', typo: 'song', needs: 'any' },
    { id: 'specimen', name: '标本', craft: 'specimen', overlay: 'none', typo: 'ruby', needs: 'any' },
    { id: 'boil', name: '手绘', craft: 'boil', overlay: 'ribbon', typo: 'hand', needs: 'light' },
    { id: 'torn', name: '撕纸', craft: 'torn', overlay: 'sparkle', typo: 'brush', needs: 'any' }
  ];

  // --------------------------------------------------------------------------
  // 3. 构图骨架（1080 × 1440 绝对坐标）
  // --------------------------------------------------------------------------
  function grid9Slots() {
    var out = [];
    var mx = 96;
    var gap = 34;
    var cw = (W - mx * 2 - gap * 2) / 3;
    var y0 = 342;
    var step = cw + 68;
    for (var r = 0; r < 3; r += 1) {
      for (var c = 0; c < 3; c += 1) {
        out.push({ x: mx + c * (cw + gap), y: y0 + r * step, w: cw, h: cw, row: r, col: c, z: (r * 3 + c) === 4 ? 3 : 2, label: 'below' });
      }
    }
    return out;
  }

  function jigsawSlots() {
    var out = [];
    var mx = 150;
    var cw = (W - mx * 2) / 3;
    var y0 = 392;
    var modes = ['above', 'above', 'above', 'left', 'inside', 'right', 'below', 'below', 'below'];
    for (var r = 0; r < 3; r += 1) {
      for (var c = 0; c < 3; c += 1) {
        out.push({ x: mx + c * cw, y: y0 + r * cw, w: cw, h: cw, row: r, col: c, z: 2, label: modes[r * 3 + c] });
      }
    }
    return out;
  }

  function ratio6Slots() {
    var out = [];
    var mx = 74;
    var gap = 40;
    var cw = (W - mx * 2 - gap * 2) / 3;
    var ch = cw * 0.86;
    var ys = [360, 868];
    for (var r = 0; r < 2; r += 1) {
      for (var c = 0; c < 3; c += 1) {
        out.push({ x: mx + c * (cw + gap), y: ys[r], w: cw, h: ch, row: r, col: c, z: 2, label: 'ratio' });
      }
    }
    return out;
  }

  // 错层：十块不规则 Z 轴叠压，大小、密度经过构图推敲（大块压角、小条穿插）
  var SCATTER = [
    { x: 92, y: 360, w: 330, h: 446, z: 2 },
    { x: 560, y: 330, w: 410, h: 342, z: 2 },
    { x: 330, y: 459, w: 290, h: 99, z: 6, strip: true },
    { x: 440, y: 607, w: 330, h: 91, z: 7, strip: true },
    { x: 300, y: 740, w: 170, h: 162, z: 8 },
    { x: 520, y: 731, w: 470, h: 238, z: 3 },
    { x: 70, y: 854, w: 360, h: 209, z: 4 },
    { x: 116, y: 1101, w: 300, h: 218, z: 3 },
    { x: 452, y: 987, w: 420, h: 314, z: 5, hero: true },
    { x: 640, y: 1253, w: 360, h: 87, z: 9, strip: true }
  ];

  // 生命图谱：左右各三枚标本切片，锚点落在人体脉络关键部位
  var ANATOMY = [
    { x: 54, y: 330, w: 228, h: 170, ax: 474, ay: 330, side: 'left', label: 'specimen' },
    { x: 40, y: 650, w: 228, h: 170, ax: 448, ay: 664, side: 'left', label: 'specimen' },
    { x: 66, y: 990, w: 228, h: 170, ax: 488, ay: 1030, side: 'left', label: 'specimen' },
    { x: 798, y: 290, w: 228, h: 170, ax: 586, ay: 470, side: 'right', label: 'specimen' },
    { x: 812, y: 610, w: 228, h: 170, ax: 628, ay: 760, side: 'right', label: 'specimen' },
    { x: 790, y: 950, w: 228, h: 170, ax: 600, ay: 1180, side: 'right', label: 'specimen' }
  ];

  var LAYOUTS = {
    scatter: { id: 'scatter', name: '错层', count: 10, finishes: ['glass', 'block', 'polaroid', 'torn', 'soft'] },
    grid9: { id: 'grid9', name: '九宫', count: 9, finishes: ['polaroid', 'soft', 'neon', 'boil', 'glass', 'block', 'torn'] },
    jigsaw: { id: 'jigsaw', name: '拼图', count: 9, finishes: ['jigsaw'] },
    ratio6: { id: 'ratio6', name: '占比', count: 6, finishes: ['block', 'glass', 'neon', 'boil', 'soft'], typo: 'archive' },
    anatomy: { id: 'anatomy', name: '图谱', count: 6, finishes: ['specimen', 'neon', 'boil'], typo: 'ruby' }
  };
  var LAYOUT_ORDER = ['grid9', 'scatter', 'jigsaw', 'ratio6', 'anatomy'];

  var CACHED_SLOTS = {
    grid9: grid9Slots(),
    jigsaw: jigsawSlots(),
    ratio6: ratio6Slots(),
    scatter: SCATTER.map(function (s) { return Object.assign({ label: 'inside' }, s); }),
    anatomy: ANATOMY.map(function (s) { return Object.assign({ z: 3 }, s); })
  };

  // 拼图凹凸拓扑：hTabs[行缝][列] +1 向下凸；vTabs[行][列缝] +1 向右凸
  var JIGSAW_TABS = {
    h: [[1, -1, 1], [-1, 1, -1]],
    v: [[1, -1], [-1, 1], [1, -1]]
  };

  // --------------------------------------------------------------------------
  // 4. 八套作品级世界
  // --------------------------------------------------------------------------
  var WORLDS = [
    { id: 'w_dream', name: '错层梦境', layout: 'scatter', palette: 'cobalt', finish: 'glass', deck: 'dreamcore_memory', subject: '我', frame: 'bracket', filter: 1 },
    { id: 'w_polaroid', name: '蓝梦拍立得', layout: 'grid9', palette: 'sky', finish: 'polaroid', deck: 'healing_life', subject: '我', frame: 'bracket', filter: 0 },
    { id: 'w_koi', name: '幻梦破格', layout: 'grid9', palette: 'mint', finish: 'soft', deck: 'poetic_fantasy', subject: '你', frame: 'simple', filter: 1 },
    { id: 'w_heart', name: '暗夜心跳', layout: 'grid9', palette: 'pulse', finish: 'neon', deck: 'spark_passion', subject: '心脏', frame: 'heartbeat', filter: 2 },
    { id: 'w_jigsaw', name: '咬合拼图', layout: 'jigsaw', palette: 'stardust', finish: 'jigsaw', deck: 'poetic_fantasy', subject: '我', frame: 'bracket', filter: 1 },
    { id: 'w_ratio', name: '成分档案', layout: 'ratio6', palette: 'klein', finish: 'block', deck: 'spark_passion', subject: '此刻', frame: 'constitute', filter: 2 },
    { id: 'w_atlas', name: '生命图谱', layout: 'anatomy', palette: 'gallery', finish: 'specimen', deck: 'healing_life', subject: '我', frame: 'atlas', filter: 1 },
    { id: 'w_notebook', name: '手账长卷', layout: 'grid9', palette: 'notebook', finish: 'boil', deck: 'eastern_breeze', subject: '我', frame: 'bracket', filter: 1 }
  ];

  function byId(list, id) {
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === id) { return list[i]; }
    }
    return list[0];
  }
  function getPalette(id) { return byId(PALETTES, id); }
  function getFinish(id) { return byId(FINISHES, id); }
  function getLayout(id) { return LAYOUTS[id] || LAYOUTS.grid9; }
  function getSlots(id) { return CACHED_SLOTS[id] || CACHED_SLOTS.grid9; }

  function fits(finish, palette) {
    if (finish.needs === 'dark') { return palette.dark; }
    if (finish.needs === 'light') { return !palette.dark; }
    return true;
  }

  /** 校正任意组合：构图 → 质地 → 底色 逐级约束，确保永不难看 */
  function harmonize(g) {
    var out = { layout: g.layout, palette: g.palette, finish: g.finish };
    var layout = getLayout(out.layout);
    out.layout = layout.id;
    if (layout.finishes.indexOf(out.finish) === -1) {
      var pal0 = getPalette(out.palette);
      var pick = null;
      for (var i = 0; i < layout.finishes.length; i += 1) {
        if (fits(getFinish(layout.finishes[i]), pal0)) { pick = layout.finishes[i]; break; }
      }
      out.finish = pick || layout.finishes[0];
    }
    var fin = getFinish(out.finish);
    var pal = getPalette(out.palette);
    if (!fits(fin, pal)) {
      var start = PALETTES.indexOf(pal);
      for (var k = 1; k <= PALETTES.length; k += 1) {
        var cand = PALETTES[(start + k) % PALETTES.length];
        if (fits(fin, cand)) { out.palette = cand.id; break; }
      }
    }
    return out;
  }

  function cycleLayout(g) {
    var idx = LAYOUT_ORDER.indexOf(g.layout);
    return harmonize({ layout: LAYOUT_ORDER[(idx + 1) % LAYOUT_ORDER.length], palette: g.palette, finish: g.finish });
  }

  function cyclePalette(g) {
    var fin = getFinish(g.finish);
    var start = PALETTES.indexOf(getPalette(g.palette));
    for (var k = 1; k <= PALETTES.length; k += 1) {
      var cand = PALETTES[(start + k) % PALETTES.length];
      if (fits(fin, cand)) {
        return harmonize({ layout: g.layout, palette: cand.id, finish: g.finish });
      }
    }
    return harmonize(g);
  }

  function cycleFinish(g) {
    var layout = getLayout(g.layout);
    var list = layout.finishes;
    var idx = list.indexOf(g.finish);
    var pal = getPalette(g.palette);
    // 优先找与当前底色天然相容的下一款，找不到再交给 harmonize 换底色
    for (var k = 1; k <= list.length; k += 1) {
      var cand = list[(idx + k + list.length) % list.length];
      if (fits(getFinish(cand), pal)) {
        return harmonize({ layout: g.layout, palette: g.palette, finish: cand });
      }
    }
    return harmonize({ layout: g.layout, palette: g.palette, finish: list[(idx + 1) % list.length] });
  }

  function rollBlindBox(g) {
    if (Math.random() < 0.62) {
      var pool = WORLDS.filter(function (w) {
        return !(w.layout === g.layout && w.palette === g.palette && w.finish === g.finish);
      });
      var w = pool[Math.floor(Math.random() * pool.length)];
      return { genes: harmonize({ layout: w.layout, palette: w.palette, finish: w.finish }), world: w };
    }
    var layoutId = LAYOUT_ORDER[Math.floor(Math.random() * LAYOUT_ORDER.length)];
    var layout = getLayout(layoutId);
    var finId = layout.finishes[Math.floor(Math.random() * layout.finishes.length)];
    var fin = getFinish(finId);
    var pals = PALETTES.filter(function (p) { return fits(fin, p) && p.id !== g.palette; });
    var pal = pals[Math.floor(Math.random() * pals.length)] || PALETTES[0];
    return { genes: harmonize({ layout: layoutId, palette: pal.id, finish: finId }), world: null };
  }

  function matchWorld(g) {
    for (var i = 0; i < WORLDS.length; i += 1) {
      var w = WORLDS[i];
      if (w.layout === g.layout && w.palette === g.palette && w.finish === g.finish) { return i; }
    }
    return -1;
  }

  /** 解析出渲染所需的完整视觉配方 */
  function resolve(g) {
    var layout = getLayout(g.layout);
    var finish = getFinish(g.finish);
    var palette = getPalette(g.palette);
    return {
      layout: layout,
      slots: getSlots(layout.id),
      palette: palette,
      finish: finish,
      craft: finish.craft,
      overlay: layout.id === 'jigsaw' && finish.overlay === 'koi' ? 'sparkle' : finish.overlay,
      typo: layout.typo || finish.typo
    };
  }

  C.genes = {
    W: W,
    H: H,
    PALETTES: PALETTES,
    FINISHES: FINISHES,
    LAYOUTS: LAYOUTS,
    LAYOUT_ORDER: LAYOUT_ORDER,
    WORLDS: WORLDS,
    JIGSAW_TABS: JIGSAW_TABS,
    getPalette: getPalette,
    getFinish: getFinish,
    getLayout: getLayout,
    getSlots: getSlots,
    harmonize: harmonize,
    cycleLayout: cycleLayout,
    cyclePalette: cyclePalette,
    cycleFinish: cycleFinish,
    rollBlindBox: rollBlindBox,
    matchWorld: matchWorld,
    resolve: resolve
  };
}(window));

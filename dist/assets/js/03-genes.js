/* ============================================================================
 * 03-genes.js — 五维可组合艺术基因引擎 + 八套经典世界 + 和谐兼容矩阵（ES2017）
 * 统一输出归一化 3:4 海报几何坐标，确保实时活态视图与高清导出 100% 一致。
 * ============================================================================ */
(function (global) {
  'use strict';

  global.Constitute = global.Constitute || {};

  // --------------------------------------------------------------------------
  // 1. 氛围底景与情绪色盘（Atmospheres & Mood Palettes）
  //    每套色盘保证严格明暗对比契约，支持任意兼容构图与破格装饰继承配色
  // --------------------------------------------------------------------------
  var ATMOSPHERES = [
    {
      id: 'silk_cobalt',
      kind: 'silk',
      isDark: true,
      bgBase: '#111c8a',
      silkColors: ['#0a1045', '#1d32c8', '#528dff', '#c5d7ff', '#161b66'],
      ink: '#f4f7ff',
      mutedInk: 'rgba(232, 240, 255, 0.78)',
      accent: '#76b9ff',
      accent2: '#b6a8ff',
      cardInk: '#0c1638',
      cardTones: [
        '#8baaf3', '#1db5f0', '#dbe7ff', '#d6e3ff', '#6cc8ff',
        '#aedcf6', '#69b0dc', '#c3c8f8', '#eef6ff', '#a8cdf8'
      ],
      borderColor: 'rgba(255, 255, 255, 0.35)',
      filterTint: { r: 28, g: 76, b: 224, shadowR: 10, shadowG: 18, shadowB: 66, lightR: 225, lightG: 242, lightB: 255 },
      grainAlpha: 0.14,
      uiBg: 'rgba(13, 20, 62, 0.76)',
      uiInk: '#f2f6ff'
    },
    {
      id: 'silk_crimson',
      kind: 'silk',
      isDark: true,
      bgBase: '#9e1334',
      silkColors: ['#4d091c', '#c91b42', '#e8688c', '#f5ced9', '#7d0f2b'],
      ink: '#fff5f8',
      mutedInk: 'rgba(255, 236, 242, 0.80)',
      accent: '#ff9ebb',
      accent2: '#ffd4be',
      cardInk: '#360c18',
      cardTones: [
        '#f2a69c', '#f37cb0', '#fff0f5', '#fff2f6', '#fb71c8',
        '#f1a7df', '#ea8bba', '#fce9e2', '#fff8fa', '#f8c5d8'
      ],
      borderColor: 'rgba(255, 242, 246, 0.42)',
      filterTint: { r: 214, g: 52, b: 104, shadowR: 62, shadowG: 10, shadowB: 26, lightR: 255, lightG: 236, lightB: 242 },
      grainAlpha: 0.15,
      uiBg: 'rgba(72, 12, 30, 0.76)',
      uiInk: '#fff4f7'
    },
    {
      id: 'silk_jade',
      kind: 'silk',
      isDark: true,
      bgBase: '#0d4f49',
      silkColors: ['#062426', '#0e6b62', '#47b89c', '#d4f5e9', '#123e42'],
      ink: '#f1fffb',
      mutedInk: 'rgba(226, 252, 244, 0.78)',
      accent: '#78f0c8',
      accent2: '#c8f590',
      cardInk: '#092a26',
      cardTones: [
        '#89d3c3', '#4cc2ad', '#def9f0', '#d8f4ec', '#7be3bc',
        '#a8e5d3', '#68b9b1', '#cceee7', '#f0fffb', '#9ad9ce'
      ],
      borderColor: 'rgba(220, 255, 244, 0.36)',
      filterTint: { r: 20, g: 138, b: 112, shadowR: 8, shadowG: 36, shadowB: 34, lightR: 226, lightG: 252, lightB: 244 },
      grainAlpha: 0.14,
      uiBg: 'rgba(9, 44, 42, 0.76)',
      uiInk: '#eefff9'
    },
    {
      id: 'cloud_blue',
      kind: 'cloud',
      isDark: false,
      bgBase: '#d8ecfa',
      silkColors: ['#eaf6ff', '#c5e2f7', '#9bc9ec', '#ffffff', '#b8dcf5'],
      ink: '#172330',
      mutedInk: 'rgba(26, 44, 62, 0.68)',
      accent: '#2c6cb0',
      accent2: '#66a6db',
      cardInk: '#1b2733',
      cardTones: [
        '#dceaf5', '#cfe4f2', '#e7f1f8', '#d5e7f2', '#eaf4fb',
        '#cfe0ee', '#dae9f4', '#e3eff7', '#d1e5f3', '#e5f1fa'
      ],
      borderColor: 'rgba(255, 255, 255, 0.88)',
      filterTint: { r: 108, g: 162, b: 214, shadowR: 32, shadowG: 56, shadowB: 84, lightR: 244, lightG: 250, lightB: 255 },
      grainAlpha: 0.06,
      uiBg: 'rgba(255, 255, 255, 0.82)',
      uiInk: '#1a2736'
    },
    {
      id: 'cloud_sunset',
      kind: 'cloud',
      isDark: false,
      bgBase: '#f7e6de',
      silkColors: ['#fff6f0', '#f5d4c8', '#e7b5c8', '#fffaf6', '#f2cfb8'],
      ink: '#2d1e24',
      mutedInk: 'rgba(56, 36, 44, 0.66)',
      accent: '#c25268',
      accent2: '#d98a5b',
      cardInk: '#2f1f24',
      cardTones: [
        '#f5dfd6', '#f2d4dc', '#faece6', '#eed8d0', '#fdf3ef',
        '#ebd2da', '#f3dfd4', '#f7e5e0', '#eed6cf', '#f9ece8'
      ],
      borderColor: 'rgba(255, 252, 248, 0.90)',
      filterTint: { r: 214, g: 130, b: 120, shadowR: 62, shadowG: 34, shadowB: 40, lightR: 255, lightG: 248, lightB: 242 },
      grainAlpha: 0.07,
      uiBg: 'rgba(255, 250, 246, 0.84)',
      uiInk: '#2e1e23'
    },
    {
      id: 'dream_mint',
      kind: 'dream',
      isDark: false,
      bgBase: '#eef9e6',
      silkColors: ['#fffde8', '#cff7d8', '#9aecc8', '#d6eaff', '#b4f0d0'],
      ink: '#1d4c85',
      mutedInk: 'rgba(26, 66, 108, 0.72)',
      accent: '#f08a4b',
      accent2: '#3278f0',
      cardInk: '#1a385c',
      cardTones: [
        '#191c24', '#6ec6f5', '#c98863', '#e8c499', '#f7d8b5',
        '#9de69e', '#d97a6b', '#8ab8c9', '#d7b98e', '#b5e6d8'
      ],
      borderColor: 'rgba(255, 255, 255, 0.75)',
      filterTint: { r: 92, g: 204, b: 172, shadowR: 28, shadowG: 66, shadowB: 96, lightR: 248, lightG: 255, lightB: 236 },
      grainAlpha: 0.08,
      uiBg: 'rgba(250, 255, 246, 0.84)',
      uiInk: '#193d66'
    },
    {
      id: 'heart_midnight',
      kind: 'heart',
      isDark: true,
      bgBase: '#05060f',
      silkColors: ['#03040a', '#0a125c', '#1832f2', '#e81c45', '#06081a'],
      ink: '#f5f7ff',
      mutedInk: 'rgba(220, 228, 255, 0.75)',
      accent: '#2848ff',
      accent2: '#ff244c',
      cardInk: '#f4f6ff',
      cardTones: [
        '#182468', '#151e4f', '#0d22a6', '#2a2a4c', '#1c2866',
        '#29356e', '#172059', '#1e2758', '#3c1428', '#1b2660'
      ],
      borderColor: 'rgba(92, 120, 255, 0.42)',
      filterTint: { r: 34, g: 64, b: 248, shadowR: 6, shadowG: 8, shadowB: 28, lightR: 232, lightG: 238, lightB: 255 },
      grainAlpha: 0.10,
      uiBg: 'rgba(10, 12, 28, 0.82)',
      uiInk: '#f0f4ff'
    },
    {
      id: 'void_ink',
      kind: 'void',
      isDark: true,
      bgBase: '#08090d',
      silkColors: ['#06070a', '#141724', '#272a3d', '#8a76e8', '#0c0d14'],
      ink: '#f6f5f0',
      mutedInk: 'rgba(240, 236, 228, 0.76)',
      accent: '#7ec8ff',
      accent2: '#f4cf72',
      cardInk: '#f6f5f0',
      cardTones: [
        '#2b2722', '#1b1d26', '#223344', '#27382e', '#262436',
        '#191b22', '#262b2c', '#35264c', '#3f1e24', '#222430'
      ],
      borderColor: 'rgba(246, 245, 240, 0.28)',
      filterTint: { r: 120, g: 138, b: 224, shadowR: 8, shadowG: 9, shadowB: 14, lightR: 240, lightG: 240, lightB: 248 },
      grainAlpha: 0.08,
      uiBg: 'rgba(14, 15, 22, 0.84)',
      uiInk: '#f6f5f0'
    },
    {
      id: 'archive_cobalt',
      kind: 'archive',
      isDark: true,
      bgBase: '#05060b',
      silkColors: ['#04050a', '#0c1646', '#1e46e8', '#7aa4ff', '#070a18'],
      ink: '#f2f5ff',
      mutedInk: 'rgba(218, 228, 255, 0.78)',
      accent: '#3d6eff',
      accent2: '#89b4ff',
      cardInk: '#edf2ff',
      cardTones: [
        '#151c2e', '#1c2b52', '#17141e', '#13244a', '#2452d6',
        '#1c2444', '#182442', '#141d38', '#1e2c52', '#16203c'
      ],
      borderColor: 'rgba(104, 146, 255, 0.36)',
      filterTint: { r: 32, g: 82, b: 235, shadowR: 6, shadowG: 10, shadowB: 26, lightR: 228, lightG: 238, lightB: 255 },
      grainAlpha: 0.11,
      uiBg: 'rgba(9, 12, 24, 0.84)',
      uiInk: '#edf2ff'
    },
    {
      id: 'gallery_white',
      kind: 'gallery',
      isDark: false,
      bgBase: '#fbfbfd',
      silkColors: ['#ffffff', '#eef0fb', '#2a3bd4', '#b8252a', '#e4e7f7'],
      ink: '#181a24',
      mutedInk: 'rgba(28, 32, 48, 0.66)',
      accent: '#c41e28',
      accent2: '#2332c8',
      cardInk: '#1c2030',
      cardTones: [
        '#f4f6fc', '#eef2fb', '#f6f2f5', '#edf5fa', '#eff8f7',
        '#f2f4fb', '#f5f6fa', '#eef3fa', '#f3f5fc', '#f0f5fa'
      ],
      borderColor: 'rgba(42, 48, 66, 0.42)',
      filterTint: { r: 62, g: 86, b: 204, shadowR: 20, shadowG: 26, shadowB: 68, lightR: 250, lightG: 251, lightB: 255 },
      grainAlpha: 0.04,
      uiBg: 'rgba(255, 255, 255, 0.88)',
      uiInk: '#181a24'
    },
    {
      id: 'paper_notebook',
      kind: 'paper',
      isDark: false,
      bgBase: '#f4f2eb',
      silkColors: ['#f8f6ef', '#ece8dc', '#181818', '#e68c44', '#dedad0'],
      ink: '#1a1a18',
      mutedInk: 'rgba(34, 34, 30, 0.66)',
      accent: '#c24132',
      accent2: '#e29642',
      cardInk: '#1c1b18',
      cardTones: [
        '#f6e4cf', '#ebeae4', '#f2e8e6', '#e6ecee', '#f4f2ea',
        '#e6efe4', '#e5e3df', '#f2ebe8', '#eceae2', '#f1eee6'
      ],
      borderColor: '#1f1f1d',
      filterTint: { r: 162, g: 132, b: 102, shadowR: 28, shadowG: 26, shadowB: 24, lightR: 248, lightG: 244, lightB: 234 },
      grainAlpha: 0.09,
      uiBg: 'rgba(248, 246, 239, 0.88)',
      uiInk: '#1c1b18'
    },
    {
      id: 'paper_emerald',
      kind: 'ricepaper',
      isDark: false,
      bgBase: '#f2f4f1',
      silkColors: ['#f7f8f6', '#d8eee0', '#168a52', '#0b5e36', '#e7f2ea'],
      ink: '#17261d',
      mutedInk: 'rgba(24, 48, 34, 0.68)',
      accent: '#1a9a58',
      accent2: '#4d6b8a',
      cardInk: '#12291c',
      cardTones: [
        '#dff2e6', '#bce4cc', '#88cfa6', '#d3eddc', '#9fd9b8',
        '#72bf94', '#c9e8d5', '#a3d8b8', '#85c9a1', '#d8efe0'
      ],
      borderColor: '#1d3a29',
      filterTint: { r: 22, g: 142, b: 84, shadowR: 10, shadowG: 48, shadowB: 28, lightR: 242, lightG: 252, lightB: 245 },
      grainAlpha: 0.07,
      uiBg: 'rgba(245, 249, 246, 0.88)',
      uiInk: '#15291d'
    }
  ];

  // --------------------------------------------------------------------------
  // 2. 五大空间构图骨架（Layout Topologies）— 统一 0..1 归一化坐标（3:4）
  // --------------------------------------------------------------------------
  var SCATTER_SLOTS = [
    { x: 0.115, y: 0.188, w: 0.292, h: 0.356, z: 2, parallax: 0.85, textMode: 'inside', labelSize: 1.0 },
    { x: 0.525, y: 0.172, w: 0.330, h: 0.290, z: 2, parallax: 0.85, textMode: 'inside', labelSize: 1.0 },
    { x: 0.292, y: 0.258, w: 0.214, h: 0.076, z: 5, parallax: 1.45, textMode: 'inside', labelSize: 0.92, strip: true },
    { x: 0.370, y: 0.358, w: 0.258, h: 0.066, z: 6, parallax: 1.55, textMode: 'inside', labelSize: 0.92, strip: true },
    { x: 0.298, y: 0.496, w: 0.140, h: 0.110, z: 7, parallax: 1.60, textMode: 'inside', labelSize: 0.95, strip: true },
    { x: 0.422, y: 0.480, w: 0.402, h: 0.162, z: 3, parallax: 0.95, textMode: 'inside', labelSize: 1.0 },
    { x: 0.088, y: 0.578, w: 0.320, h: 0.146, z: 2, parallax: 0.90, textMode: 'inside', labelSize: 0.95 },
    { x: 0.116, y: 0.746, w: 0.240, h: 0.172, z: 3, parallax: 1.00, textMode: 'inside', labelSize: 0.95 },
    { x: 0.394, y: 0.634, w: 0.360, h: 0.272, z: 4, parallax: 1.15, textMode: 'inside', labelSize: 1.25, heroCell: true },
    { x: 0.548, y: 0.806, w: 0.342, h: 0.064, z: 8, parallax: 1.65, textMode: 'inside', labelSize: 0.86, strip: true }
  ];

  function buildGrid9Slots() {
    var slots = [];
    var marginX = 0.082;
    var gapX = 0.036;
    var cellW = (1 - marginX * 2 - gapX * 2) / 3;
    // 在 3:4 画布里，宽 w 的正方形高为 w * 0.75
    var cellH = cellW * 0.75;
    var startY = 0.168;
    var rowStep = cellH + 0.061;
    for (var r = 0; r < 3; r += 1) {
      for (var c = 0; c < 3; c += 1) {
        var idx = r * 3 + c;
        slots.push({
          x: marginX + c * (cellW + gapX),
          y: startY + r * rowStep,
          w: cellW,
          h: cellH,
          z: idx === 4 ? 3 : 2,
          parallax: idx === 4 ? 1.1 : 1.0,
          textMode: 'below',
          col: c,
          row: r,
          heroCell: idx === 4
        });
      }
    }
    return slots;
  }

  function buildJigsawSlots() {
    var slots = [];
    var marginX = 0.115;
    var boardW = 1 - marginX * 2;
    var cellW = boardW / 3;
    var cellH = cellW * 0.75;
    var startY = 0.235;
    // 四周环绕排布文字位置
    var perimeterPos = [
      'above', 'above', 'above',
      'left', 'center', 'right',
      'left', 'below', 'right'
    ];
    for (var r = 0; r < 3; r += 1) {
      for (var c = 0; c < 3; c += 1) {
        var idx = r * 3 + c;
        slots.push({
          x: marginX + c * cellW,
          y: startY + r * cellH,
          w: cellW,
          h: cellH,
          z: idx === 4 ? 4 : 2,
          parallax: idx === 4 ? 1.12 : 1.0,
          textMode: perimeterPos[idx],
          col: c,
          row: r,
          heroCell: idx === 4
        });
      }
    }
    return slots;
  }

  function buildRatio6Slots() {
    var slots = [];
    var marginX = 0.068;
    var gapX = 0.044;
    var cellW = (1 - marginX * 2 - gapX * 2) / 3;
    var cellH = cellW * 0.62;
    var startY = 0.245;
    var rowStep = cellH + 0.215;
    for (var r = 0; r < 2; r += 1) {
      for (var c = 0; c < 3; c += 1) {
        slots.push({
          x: marginX + c * (cellW + gapX),
          y: startY + r * rowStep,
          w: cellW,
          h: cellH,
          z: 2,
          parallax: 1.0,
          textMode: 'ratio',
          col: c,
          row: r
        });
      }
    }
    return slots;
  }

  var ANATOMY_SLOTS = [
    { x: 0.065, y: 0.245, w: 0.245, h: 0.088, z: 3, parallax: 1.25, textMode: 'below', anchorX: 0.310, anchorY: 0.333, side: 'left' },
    { x: 0.055, y: 0.470, w: 0.252, h: 0.088, z: 3, parallax: 1.30, textMode: 'below', anchorX: 0.307, anchorY: 0.514, side: 'left' },
    { x: 0.072, y: 0.708, w: 0.255, h: 0.092, z: 3, parallax: 1.25, textMode: 'below', anchorX: 0.327, anchorY: 0.754, side: 'left' },
    { x: 0.695, y: 0.165, w: 0.255, h: 0.084, z: 3, parallax: 1.25, textMode: 'below', anchorX: 0.695, anchorY: 0.249, side: 'right' },
    { x: 0.750, y: 0.352, w: 0.205, h: 0.086, z: 3, parallax: 1.35, textMode: 'below', anchorX: 0.750, anchorY: 0.438, side: 'right' },
    { x: 0.715, y: 0.578, w: 0.245, h: 0.092, z: 3, parallax: 1.30, textMode: 'below', anchorX: 0.715, anchorY: 0.624, side: 'right' }
  ];

  var LAYOUTS = {
    scatter: {
      id: 'scatter',
      slotCount: 10,
      slots: SCATTER_SLOTS,
      titleY: 0.095,
      compatibleFrames: ['block', 'soft', 'polaroid', 'ink'],
      compatibleOverlays: ['none', 'dapple', 'sparkle', 'koi'],
      compatibleTypos: ['glow_serif', 'handwritten', 'gradient_serif', 'glitch_serif']
    },
    grid9: {
      id: 'grid9',
      slotCount: 9,
      slots: buildGrid9Slots(),
      titleY: 0.090,
      compatibleFrames: ['polaroid', 'soft', 'boil', 'torn', 'ink', 'block'],
      compatibleOverlays: ['dapple', 'koi', 'burst', 'ribbon', 'contour', 'sparkle', 'none'],
      compatibleTypos: ['handwritten', 'gradient_serif', 'glitch_serif', 'glow_serif', 'gothic_serif']
    },
    jigsaw: {
      id: 'jigsaw',
      slotCount: 9,
      slots: buildJigsawSlots(),
      titleY: 0.110,
      compatibleFrames: ['jigsaw'],
      compatibleOverlays: ['sparkle', 'burst', 'none', 'dapple'],
      compatibleTypos: ['gothic_serif', 'glow_serif', 'glitch_serif']
    },
    ratio6: {
      id: 'ratio6',
      slotCount: 6,
      slots: buildRatio6Slots(),
      titleY: 0.105,
      compatibleFrames: ['soft', 'ink', 'polaroid', 'boil', 'block'],
      compatibleOverlays: ['none', 'sparkle', 'dapple', 'ribbon'],
      compatibleTypos: ['archive_serif', 'glow_serif', 'handwritten', 'gradient_serif']
    },
    anatomy: {
      id: 'anatomy',
      slotCount: 6,
      slots: ANATOMY_SLOTS,
      titleY: 0.085,
      compatibleFrames: ['specimen', 'ink', 'soft'],
      compatibleOverlays: ['pulse', 'sparkle', 'none'],
      compatibleTypos: ['pinyin_vertical', 'glow_serif', 'archive_serif']
    }
  };

  var LAYOUT_ORDER = ['scatter', 'grid9', 'jigsaw', 'ratio6', 'anatomy'];

  // --------------------------------------------------------------------------
  // 3. 拼图咬合边缘拓扑定义（保证相邻两块凹凸完美互补）
  //    hTabs[row][col]: 水平缝（row 0..1 在上下格之间），+1 下凸 / -1 上凸
  //    vTabs[row][col]: 垂直缝（col 0..1 在左右格之间），+1 右凸 / -1 左凸
  // --------------------------------------------------------------------------
  var JIGSAW_TABS = {
    hTabs: [
      [1, -1, 1],
      [-1, 1, -1]
    ],
    vTabs: [
      [1, -1],
      [-1, 1],
      [1, -1]
    ]
  };

  // --------------------------------------------------------------------------
  // 4. 八套经典艺术世界预设（左右轻滑画布依次漫游）
  // --------------------------------------------------------------------------
  var SIGNATURE_WORLDS = [
    {
      id: 'world_dream_scatter',
      layout: 'scatter',
      atmosphere: 'silk_cobalt',
      frame: 'block',
      overlay: 'none',
      typo: 'glow_serif',
      defaultDeck: 'dreamcore_memory',
      defaultSubject: '夢',
      defaultFrame: 'dream',
      defaultFilter: 1,
      defaultPanoramic: false,
      defaultDoubleExp: false
    },
    {
      id: 'world_polaroid_cloud',
      layout: 'grid9',
      atmosphere: 'cloud_blue',
      frame: 'polaroid',
      overlay: 'dapple',
      typo: 'handwritten',
      defaultDeck: 'healing_life',
      defaultSubject: '我',
      defaultFrame: 'bracket',
      defaultFilter: 0,
      defaultPanoramic: false,
      defaultDoubleExp: true
    },
    {
      id: 'world_crimson_scatter',
      layout: 'scatter',
      atmosphere: 'silk_crimson',
      frame: 'block',
      overlay: 'none',
      typo: 'glow_serif',
      defaultDeck: 'dreamcore_memory',
      defaultSubject: '夢',
      defaultFrame: 'dream',
      defaultFilter: 1,
      defaultPanoramic: false,
      defaultDoubleExp: false
    },
    {
      id: 'world_dream_koi',
      layout: 'grid9',
      atmosphere: 'dream_mint',
      frame: 'soft',
      overlay: 'koi',
      typo: 'gradient_serif',
      defaultDeck: 'poetic_fantasy',
      defaultSubject: '你',
      defaultFrame: 'simple',
      defaultFilter: 1,
      defaultPanoramic: false,
      defaultDoubleExp: false
    },
    {
      id: 'world_midnight_heart',
      layout: 'grid9',
      atmosphere: 'heart_midnight',
      frame: 'ink',
      overlay: 'burst',
      typo: 'glitch_serif',
      defaultDeck: 'spark_passion',
      defaultSubject: '心脏',
      defaultFrame: 'heartbeat',
      defaultFilter: 2,
      defaultPanoramic: false,
      defaultDoubleExp: false
    },
    {
      id: 'world_jigsaw_void',
      layout: 'jigsaw',
      atmosphere: 'void_ink',
      frame: 'jigsaw',
      overlay: 'sparkle',
      typo: 'gothic_serif',
      defaultDeck: 'poetic_fantasy',
      defaultSubject: '我',
      defaultFrame: 'bracket',
      defaultFilter: 1,
      defaultPanoramic: false,
      defaultDoubleExp: false
    },
    {
      id: 'world_ratio_archive',
      layout: 'ratio6',
      atmosphere: 'archive_cobalt',
      frame: 'soft',
      overlay: 'none',
      typo: 'archive_serif',
      defaultDeck: 'spark_passion',
      defaultSubject: '此刻',
      defaultFrame: 'constitute',
      defaultFilter: 2,
      defaultPanoramic: false,
      defaultDoubleExp: false
    },
    {
      id: 'world_anatomy_atlas',
      layout: 'anatomy',
      atmosphere: 'gallery_white',
      frame: 'specimen',
      overlay: 'pulse',
      typo: 'pinyin_vertical',
      defaultDeck: 'healing_life',
      defaultSubject: '构成',
      defaultFrame: 'atlas',
      defaultFilter: 1,
      defaultPanoramic: false,
      defaultDoubleExp: false
    },
    {
      id: 'world_notebook_scroll',
      layout: 'grid9',
      atmosphere: 'paper_notebook',
      frame: 'boil',
      overlay: 'ribbon',
      typo: 'handwritten',
      defaultDeck: 'eastern_breeze',
      defaultSubject: '我',
      defaultFrame: 'bracket',
      defaultFilter: 1,
      defaultPanoramic: false,
      defaultDoubleExp: false
    }
  ];

  // --------------------------------------------------------------------------
  // 5. 基因查询与和谐自由组合算法（Harmony Engine）
  // --------------------------------------------------------------------------
  function getAtmosphere(id) {
    for (var i = 0; i < ATMOSPHERES.length; i += 1) {
      if (ATMOSPHERES[i].id === id) {
        return ATMOSPHERES[i];
      }
    }
    return ATMOSPHERES[0];
  }

  function getLayout(id) {
    return LAYOUTS[id] || LAYOUTS.grid9;
  }

  function pickDifferent(list, current) {
    if (!list || list.length === 0) {
      return current;
    }
    if (list.length === 1) {
      return list[0];
    }
    var idx = list.indexOf(current);
    if (idx === -1) {
      return list[0];
    }
    return list[(idx + 1) % list.length];
  }

  /**
   * 校验并修正任意基因组合，保证构图、框体、破格层、排版与底色绝对和谐
   */
  function harmonizeGenes(raw) {
    var g = Object.assign({
      layout: 'grid9',
      atmosphere: 'cloud_blue',
      frame: 'polaroid',
      overlay: 'dapple',
      typo: 'handwritten'
    }, raw || {});

    var layout = getLayout(g.layout);
    if (layout.compatibleFrames.indexOf(g.frame) === -1) {
      g.frame = layout.compatibleFrames[0];
    }
    if (layout.compatibleOverlays.indexOf(g.overlay) === -1) {
      g.overlay = layout.compatibleOverlays[0];
    }
    if (layout.compatibleTypos.indexOf(g.typo) === -1) {
      g.typo = layout.compatibleTypos[0];
    }
    // 生命图谱默认偏好明朗对比底景（允许浅底或深邃丝绸，但避免心脏图腾抢戏）
    if (g.layout === 'anatomy' && g.atmosphere === 'heart_midnight') {
      g.atmosphere = 'gallery_white';
    }
    return g;
  }

  /**
   * 仅重抽/切换「构图骨架」基因（保留色盘与用户图文）
   */
  function cycleLayoutGene(genes) {
    var nextLayout = pickDifferent(LAYOUT_ORDER, genes.layout);
    return harmonizeGenes(Object.assign({}, genes, { layout: nextLayout }));
  }

  /**
   * 仅重抽/切换「氛围底景与情绪色盘」基因
   */
  function cycleAtmosphereGene(genes) {
    var ids = ATMOSPHERES.map(function (a) { return a.id; });
    if (genes.layout === 'anatomy') {
      ids = ids.filter(function (id) { return id !== 'heart_midnight'; });
    }
    var nextAtm = pickDifferent(ids, genes.atmosphere);
    return harmonizeGenes(Object.assign({}, genes, { atmosphere: nextAtm }));
  }

  /**
   * 仅重抽/切换「框体材质 + 破格装饰 + 排版气质」组合基因
   */
  function cycleCraftGene(genes) {
    var layout = getLayout(genes.layout);
    var nextFrame = pickDifferent(layout.compatibleFrames, genes.frame);
    var nextOverlay = pickDifferent(layout.compatibleOverlays, genes.overlay);
    var nextTypo = pickDifferent(layout.compatibleTypos, genes.typo);
    return harmonizeGenes(Object.assign({}, genes, {
      frame: nextFrame,
      overlay: nextOverlay,
      typo: nextTypo
    }));
  }

  /**
   * 全维度盲盒洗牌：70% 命中精选跨界经典世界，30% 生成全新和谐自由混搭
   */
  function rollBlindBoxGenes(currentGenes) {
    if (Math.random() < 0.68) {
      var candidates = SIGNATURE_WORLDS.filter(function (w) {
        return !(w.layout === currentGenes.layout && w.atmosphere === currentGenes.atmosphere);
      });
      var chosen = candidates[Math.floor(Math.random() * candidates.length)] || SIGNATURE_WORLDS[0];
      return harmonizeGenes({
        layout: chosen.layout,
        atmosphere: chosen.atmosphere,
        frame: chosen.frame,
        overlay: chosen.overlay,
        typo: chosen.typo
      });
    }
    // 和谐自由混搭模式
    var layoutId = LAYOUT_ORDER[Math.floor(Math.random() * LAYOUT_ORDER.length)];
    var layout = getLayout(layoutId);
    var atmPool = ATMOSPHERES.filter(function (a) {
      return !(layoutId === 'anatomy' && a.id === 'heart_midnight');
    });
    var atm = atmPool[Math.floor(Math.random() * atmPool.length)];
    var frame = layout.compatibleFrames[Math.floor(Math.random() * layout.compatibleFrames.length)];
    var overlay = layout.compatibleOverlays[Math.floor(Math.random() * layout.compatibleOverlays.length)];
    var typo = layout.compatibleTypos[Math.floor(Math.random() * layout.compatibleTypos.length)];
    return harmonizeGenes({
      layout: layoutId,
      atmosphere: atm.id,
      frame: frame,
      overlay: overlay,
      typo: typo
    });
  }

  global.Constitute.genes = {
    ATMOSPHERES: ATMOSPHERES,
    LAYOUTS: LAYOUTS,
    LAYOUT_ORDER: LAYOUT_ORDER,
    JIGSAW_TABS: JIGSAW_TABS,
    SIGNATURE_WORLDS: SIGNATURE_WORLDS,
    getAtmosphere: getAtmosphere,
    getLayout: getLayout,
    harmonizeGenes: harmonizeGenes,
    cycleLayoutGene: cycleLayoutGene,
    cycleAtmosphereGene: cycleAtmosphereGene,
    cycleCraftGene: cycleCraftGene,
    rollBlindBoxGenes: rollBlindBoxGenes
  };
}(window));

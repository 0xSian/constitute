/* ============================================================================
 * 05-app.js — 「由什么构成」主交互编排引擎（ES2017 / Chrome 61）
 * 驱动多字主词开屏快闪、无字基因符号轨、免弹窗直觉编辑、实拍融色、陀螺仪三层视差与出片闭环。
 * ============================================================================ */
(function (global) {
  'use strict';

  var C = global.Constitute;
  var xhs = C.xhs;
  var lexicon = C.lexicon;
  var genesApi = C.genes;
  var art = C.art;

  var DRAFT_KEY = 'constitute_draft_v1';

  // --------------------------------------------------------------------------
  // 应用核心状态（统一 10 槽无损承接 10/9/6 异构布局切换）
  // --------------------------------------------------------------------------
  var state = {
    worldIndex: 0,
    genes: genesApi.harmonizeGenes({
      layout: 'scatter',
      atmosphere: 'silk_cobalt',
      frame: 'block',
      overlay: 'none',
      typo: 'glow_serif'
    }),
    deckId: 'dreamcore_memory',
    heroSubject: '夢',
    titleFrameId: 'dream',
    subtitle: '在醒来之前，把光影再留一秒。',
    signature: '拾梦录',
    hideSignature: false,
    slots: [],
    photos: new Array(10),
    panoramicPhoto: null,
    panoramicMode: false,
    doubleExposure: false,
    filterLevel: 1
  };

  // 运行时动画与交互状态
  var rafId = null;
  var animTime = 0;
  var lastFrameTs = 0;
  var parallaxTargetX = 0;
  var parallaxTargetY = 0;
  var parallaxX = 0;
  var parallaxY = 0;
  var gyroActive = false;
  var splashTimerIds = [];
  var activePickSlot = -1;
  var activeEditCellIdx = -1;
  var activeEditTarget = null; // 'title' | 'cell' | 'signature'
  var latestExportDataUri = '';
  var toastTimer = null;
  var draftSaveTimer = null;

  // DOM 缓存
  var dom = {};
  var cellDomList = [];

  // --------------------------------------------------------------------------
  // SVG 图标模板（统一 1.45px 线宽手绘几何风格）
  // --------------------------------------------------------------------------
  var ICON_CLEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>';

  // --------------------------------------------------------------------------
  // 1. 视口与 3:4 画布精准自适应（兼容安全区、软键盘与原生胶囊）
  // --------------------------------------------------------------------------
  function updateViewportMetrics() {
    var vh = (global.visualViewport && global.visualViewport.height)
      ? global.visualViewport.height
      : global.innerHeight;
    document.documentElement.style.setProperty('--app-height', Math.round(vh) + 'px');

    if (!dom.stageWrap || !dom.posterStage) {
      return;
    }
    var rect = dom.stageWrap.getBoundingClientRect();
    var availW = Math.max(220, rect.width - 8);
    var availH = Math.max(290, rect.height - 8);
    var targetW = availW;
    var targetH = targetW * (4 / 3);
    if (targetH > availH) {
      targetH = availH;
      targetW = targetH * (3 / 4);
    }
    targetW = Math.floor(Math.min(targetW, 460));
    targetH = Math.floor(targetW * (4 / 3));

    dom.posterStage.style.width = targetW + 'px';
    dom.posterStage.style.height = targetH + 'px';
    if (dom.cornerRail) {
      dom.cornerRail.style.maxWidth = Math.max(targetW, 300) + 'px';
    }

    resizeStageCanvases(targetW, targetH);
    renderAllPhotoCells();
    updateDynamicTitleScale();
  }

  function resizeStageCanvases(cssW, cssH) {
    var dpr = Math.min(global.devicePixelRatio || 1, 1.5);
    var bw = Math.max(1, Math.floor(cssW * dpr));
    var bh = Math.max(1, Math.floor(cssH * dpr));
    if (dom.bgCanvas.width !== bw || dom.bgCanvas.height !== bh) {
      dom.bgCanvas.width = bw;
      dom.bgCanvas.height = bh;
    }
    if (dom.fgCanvas.width !== bw || dom.fgCanvas.height !== bh) {
      dom.fgCanvas.width = bw;
      dom.fgCanvas.height = bh;
    }
  }

  // --------------------------------------------------------------------------
  // 2. 初始化 9 块拼图 SVG clipPath 与 10 个可变形复用的格子 DOM
  // --------------------------------------------------------------------------
  function buildJigsawClipDefs() {
    if (!dom.svgDefs) {
      return;
    }
    var ns = dom.svgDefs.namespaceURI;
    var defs = document.createElementNS(ns, 'defs');
    for (var r = 0; r < 3; r += 1) {
      for (var c = 0; c < 3; c += 1) {
        var idx = r * 3 + c;
        var cp = document.createElementNS(ns, 'clipPath');
        cp.setAttribute('id', 'jigsaw-clip-' + idx);
        cp.setAttribute('clipPathUnits', 'objectBoundingBox');
        var path = document.createElementNS(ns, 'path');
        // 把 [0..1.44] 空间缩放到 objectBoundingBox [0..1]
        path.setAttribute('d', art.buildJigsawSvgPath(r, c));
        path.setAttribute('transform', 'scale(0.6944444)');
        cp.appendChild(path);
        defs.appendChild(cp);
      }
    }
    dom.svgDefs.innerHTML = '';
    dom.svgDefs.appendChild(defs);
  }

  function buildCellDomPool() {
    var frag = document.createDocumentFragment();
    cellDomList = [];
    for (var i = 0; i < 10; i += 1) {
      var node = document.createElement('div');
      node.className = 'cell-node';
      node.setAttribute('data-slot', String(i));

      var parallax = document.createElement('div');
      parallax.className = 'cell-parallax';

      var pctBadge = document.createElement('div');
      pctBadge.className = 'cell-percent-badge';
      pctBadge.setAttribute('data-slot', String(i));

      var aperture = document.createElement('div');
      aperture.className = 'cell-aperture';
      aperture.setAttribute('data-slot', String(i));

      var inner = document.createElement('div');
      inner.className = 'cell-inner';

      var photoCanvas = document.createElement('canvas');
      photoCanvas.className = 'cell-photo-canvas';
      photoCanvas.hidden = true;

      var clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'cell-clear-photo';
      clearBtn.setAttribute('aria-label', '恢复纯色块');
      clearBtn.setAttribute('data-slot', String(i));
      clearBtn.innerHTML = ICON_CLEAR;
      clearBtn.hidden = true;

      inner.appendChild(photoCanvas);
      inner.appendChild(clearBtn);
      aperture.appendChild(inner);

      var capWrap = document.createElement('div');
      capWrap.className = 'cell-caption-wrap';
      capWrap.setAttribute('data-slot', String(i));

      var capText = document.createElement('div');
      capText.className = 'cell-caption';

      var noteText = document.createElement('div');
      noteText.className = 'cell-note';

      capWrap.appendChild(capText);
      capWrap.appendChild(noteText);

      parallax.appendChild(pctBadge);
      parallax.appendChild(aperture);
      parallax.appendChild(capWrap);
      node.appendChild(parallax);
      frag.appendChild(node);

      cellDomList.push({
        index: i,
        node: node,
        parallax: parallax,
        pctBadge: pctBadge,
        aperture: aperture,
        inner: inner,
        photoCanvas: photoCanvas,
        clearBtn: clearBtn,
        capWrap: capWrap,
        capText: capText,
        noteText: noteText
      });

      bindCellInteractions(i, aperture, capWrap, pctBadge, clearBtn);
    }
    dom.posterCells.innerHTML = '';
    dom.posterCells.appendChild(frag);
  }

  // --------------------------------------------------------------------------
  // 3. 应用基因、布局变形与文字状态到 DOM
  // --------------------------------------------------------------------------
  function applyVisualState() {
    var genes = state.genes;
    var atm = genesApi.getAtmosphere(genes.atmosphere);
    var layout = genesApi.getLayout(genes.layout);

    // 同步全局 CSS 变量（确保底板、无字基因轨与画布色相 100% 和谐）
    var rootStyle = document.documentElement.style;
    rootStyle.setProperty('--stage-bg', atm.bgBase);
    rootStyle.setProperty('--stage-ink', atm.ink);
    rootStyle.setProperty('--stage-muted', atm.mutedInk);
    rootStyle.setProperty('--stage-accent', atm.accent);
    rootStyle.setProperty('--stage-accent2', atm.accent2);
    rootStyle.setProperty('--stage-card-ink', atm.cardInk);
    rootStyle.setProperty('--stage-border', atm.borderColor);
    rootStyle.setProperty('--ui-bg', atm.uiBg);
    rootStyle.setProperty('--ui-ink', atm.uiInk);
    rootStyle.setProperty('--ui-border', atm.isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(24, 34, 52, 0.14)');

    dom.posterStage.setAttribute('data-layout', genes.layout);
    dom.posterStage.setAttribute('data-frame', genes.frame);
    dom.posterStage.setAttribute('data-typo', genes.typo);
    dom.posterStage.setAttribute('data-is-dark', atm.isDark ? '1' : '0');
    dom.posterStage.setAttribute('data-show-subtitle', (genes.layout === 'grid9' && genes.overlay === 'koi') ? '1' : '0');

    // 标题定位与模式（普通横排 vs 生命图谱纵排带拼音）
    var isVerticalAtlas = (genes.layout === 'anatomy' && genes.typo === 'pinyin_vertical');
    dom.titleWrap.className = 'poster-title-wrap' + (isVerticalAtlas ? ' is-vertical-atlas' : '');
    if (!isVerticalAtlas) {
      dom.titleWrap.style.top = (layout.titleY * 100).toFixed(2) + '%';
    } else {
      dom.titleWrap.style.top = '5.5%';
    }
    renderTitleDom();

    // 更新 10 个格子几何形态与内容（Morphing 变形重排！）
    for (var i = 0; i < 10; i += 1) {
      var item = cellDomList[i];
      var geom = layout.slots[i];
      var slotData = state.slots[i] || { title: '', note: '', percent: 16 };
      if (!geom) {
        item.node.className = 'cell-node is-inactive';
        continue;
      }

      var hasPhoto = !!(state.panoramicMode ? state.panoramicPhoto : state.photos[i]);
      item.node.className = 'cell-node' + (hasPhoto ? ' has-photo' : '');
      item.node.style.left = (geom.x * 100).toFixed(3) + '%';
      item.node.style.top = (geom.y * 100).toFixed(3) + '%';
      item.node.style.width = (geom.w * 100).toFixed(3) + '%';
      item.node.style.height = (geom.h * 100).toFixed(3) + '%';
      item.node.style.zIndex = String(geom.z || 2);
      item.node.setAttribute('data-text-mode', geom.textMode);
      item.node.setAttribute('data-hero-cell', geom.heroCell ? '1' : '0');
      item.node.setAttribute('data-strip', geom.strip ? '1' : '0');

      var tone = atm.cardTones[i % atm.cardTones.length];
      item.inner.style.setProperty('--cell-tone', tone);
      item.aperture.style.backgroundColor = tone;

      // 拼图模式启用真实凹凸 SVG clipPath
      if (genes.layout === 'jigsaw') {
        item.inner.style.webkitClipPath = 'url(#jigsaw-clip-' + i + ')';
        item.inner.style.clipPath = 'url(#jigsaw-clip-' + i + ')';
      } else {
        item.inner.style.webkitClipPath = 'none';
        item.inner.style.clipPath = 'none';
      }

      item.capText.textContent = slotData.title;
      item.noteText.textContent = slotData.note || '';
      item.pctBadge.textContent = String(slotData.percent || 16) + '%';

      // 清除单格照片小按钮
      item.clearBtn.hidden = !(hasPhoto && !state.panoramicMode);
    }

    // 错层右下角呼吸色条同色更新
    if (dom.scatterEcho) {
      dom.scatterEcho.style.backgroundColor = atm.cardTones[9];
    }

    // 落款 / 朱红印章样式
    renderSignatureDom();

    // 边角微开关激活态同步
    updateCornerToggleStates();

    // 重绘实拍照片滤镜层
    renderAllPhotoCells();
    scheduleDraftSave();
  }

  function renderTitleDom() {
    var genes = state.genes;
    var subject = String(state.heroSubject || '我');
    var frameObj = lexicon.getFrameById(state.titleFrameId);
    var meta = lexicon.getSubjectMeta(subject);
    var isVerticalAtlas = (genes.layout === 'anatomy' && genes.typo === 'pinyin_vertical');

    dom.titleGhostEn.textContent = meta.en;
    dom.posterSubtitle.textContent = state.subtitle || '';

    if (isVerticalAtlas) {
      dom.titleLine.hidden = true;
      dom.titlePinyinCol.hidden = false;
      var chars = Array.from ? Array.from(subject) : subject.split('');
      var tokens = lexicon.getPinyinTokens(chars.slice(0, 4).join(''));
      var html = '';
      for (var i = 0; i < tokens.length; i += 1) {
        html += '<span class="pinyin-token">' +
          '<span class="pinyin-ruby">' + escapeHtml(tokens[i].pinyin) + '</span>' +
          '<span class="pinyin-char">' + escapeHtml(tokens[i].char) + '</span>' +
          '</span>';
      }
      dom.titlePinyinCol.innerHTML = html;
    } else {
      dom.titleLine.hidden = false;
      dom.titlePinyinCol.hidden = true;
      dom.titlePre.textContent = frameObj.pre;
      dom.titleSubject.textContent = subject;
      dom.titlePost.textContent = frameObj.post;
      updateDynamicTitleScale();
    }
  }

  function updateDynamicTitleScale() {
    if (!dom.posterStage || !dom.titlePre) {
      return;
    }
    var stageW = dom.posterStage.clientWidth || 320;
    var subject = String(state.heroSubject || '我');
    var chars = Array.from ? Array.from(subject) : subject.split('');
    var multiFactor = chars.length > 4 ? 0.66 : (chars.length > 2 ? 0.78 : (chars.length === 2 ? 0.88 : 1.0));
    var basePx = Math.round(stageW * 0.068 * multiFactor);
    var heroPx = Math.round(stageW * (state.genes.typo === 'glow_serif' ? 0.112 : 0.090) * multiFactor);

    dom.titlePre.style.fontSize = basePx + 'px';
    dom.titlePost.style.fontSize = basePx + 'px';
    dom.titleSubject.style.fontSize = heroPx + 'px';
  }

  function renderSignatureDom() {
    var genes = state.genes;
    var el = dom.posterSignature;
    if (!el) {
      return;
    }
    if (state.hideSignature) {
      el.className = 'poster-signature is-hidden';
      el.textContent = '·';
      return;
    }
    if (genes.layout === 'anatomy') {
      var meta = lexicon.getSubjectMeta(state.heroSubject);
      el.className = 'poster-signature is-atlas-seal';
      el.textContent = meta.seal || '壹';
    } else if (genes.frame === 'boil' || genes.overlay === 'ribbon') {
      el.className = 'poster-signature is-seal';
      el.textContent = String(state.signature || '印').slice(0, 2);
    } else {
      el.className = 'poster-signature';
      el.textContent = '——  ' + (state.signature || '此刻') + '  ——';
    }
  }

  function updateCornerToggleStates() {
    if (dom.btnPanoramic) {
      dom.btnPanoramic.className = 'micro-btn' + (state.panoramicMode ? ' is-active' : '');
    }
    if (dom.btnDoubleExp) {
      dom.btnDoubleExp.className = 'micro-btn' + (state.doubleExposure ? ' is-active' : '');
    }
    if (dom.gradeDots) {
      var spans = dom.gradeDots.getElementsByTagName('span');
      for (var i = 0; i < spans.length; i += 1) {
        spans[i].className = (i <= state.filterLevel) ? 'on' : '';
      }
    }
  }

  // --------------------------------------------------------------------------
  // 4. 实时实拍照片渲染到每个格子 Canvas（支持拖动裁切、一图穿全格、三档艺术融色）
  // --------------------------------------------------------------------------
  function renderPhotoForCell(i) {
    var item = cellDomList[i];
    if (!item) {
      return;
    }
    var layout = genesApi.getLayout(state.genes.layout);
    var geom = layout.slots[i];
    if (!geom) {
      return;
    }
    var photoEntry = state.panoramicMode ? state.panoramicPhoto : state.photos[i];
    if (!photoEntry || !photoEntry.img) {
      item.photoCanvas.hidden = true;
      return;
    }

    var rect = item.inner.getBoundingClientRect();
    var cssW = Math.max(40, Math.round(rect.width || 100));
    var cssH = Math.max(40, Math.round(rect.height || 100));
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var cw = Math.round(cssW * dpr);
    var ch = Math.round(cssH * dpr);

    if (item.photoCanvas.width !== cw || item.photoCanvas.height !== ch) {
      item.photoCanvas.width = cw;
      item.photoCanvas.height = ch;
    }

    var ctx = item.photoCanvas.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.clearRect(0, 0, cw, ch);

    var atm = genesApi.getAtmosphere(state.genes.atmosphere);
    var img = photoEntry.img;

    if (state.panoramicMode) {
      // 计算该格在整个九宫格大框中的精确归一化窗口
      var minX = 1;
      var minY = 1;
      var maxX = 0;
      var maxY = 0;
      for (var k = 0; k < layout.slots.length; k += 1) {
        var gs = layout.slots[k];
        if (gs.x < minX) minX = gs.x;
        if (gs.y < minY) minY = gs.y;
        if (gs.x + gs.w > maxX) maxX = gs.x + gs.w;
        if (gs.y + gs.h > maxY) maxY = gs.y + gs.h;
      }
      var totalW = Math.max(0.01, maxX - minX);
      var totalH = Math.max(0.01, maxY - minY);
      // 先把原图 center-crop 成与 totalW : totalH*4/3 匹配的大图比例
      var boardAspect = (totalW * 3) / (totalH * 4);
      var imgAspect = img.width / img.height;
      var srcX = 0;
      var srcY = 0;
      var srcW = img.width;
      var srcH = img.height;
      if (imgAspect > boardAspect) {
        srcW = img.height * boardAspect;
        srcX = (img.width - srcW) * 0.5;
      } else {
        srcH = img.width / boardAspect;
        srcY = (img.height - srcH) * 0.5;
      }
      var relX = (geom.x - minX) / totalW;
      var relY = (geom.y - minY) / totalH;
      var relW = geom.w / totalW;
      var relH = geom.h / totalH;
      ctx.drawImage(
        img,
        srcX + relX * srcW,
        srcY + relY * srcH,
        relW * srcW,
        relH * srcH,
        0,
        0,
        cw,
        ch
      );
    } else {
      var scale = Math.max(cw / img.width, ch / img.height);
      var rw = img.width * scale;
      var rh = img.height * scale;
      var maxShiftX = Math.max(0, (rw - cw) * 0.5);
      var maxShiftY = Math.max(0, (rh - ch) * 0.5);
      var panX = Math.max(-1, Math.min(1, photoEntry.panX || 0));
      var panY = Math.max(-1, Math.min(1, photoEntry.panY || 0));
      var dx = (cw - rw) * 0.5 + panX * maxShiftX;
      var dy = (ch - rh) * 0.5 + panY * maxShiftY;
      ctx.drawImage(img, dx, dy, rw, rh);
    }

    // 实时艺术融色滤镜（原片 / 柔融 / 版画套色）
    if (state.filterLevel > 0) {
      var tint = atm.filterTint;
      ctx.save();
      if (state.filterLevel === 1) {
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ', 0.24)';
        ctx.fillRect(0, 0, cw, ch);
        ctx.globalCompositeOperation = 'color';
        ctx.fillStyle = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ', 0.26)';
        ctx.fillRect(0, 0, cw, ch);
      } else {
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, cw, ch);
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = 'rgba(' + tint.lightR + ',' + tint.lightG + ',' + tint.lightB + ', 0.92)';
        ctx.fillRect(0, 0, cw, ch);
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = 'rgba(' + tint.shadowR + ',' + tint.shadowG + ',' + tint.shadowB + ', 0.78)';
        ctx.fillRect(0, 0, cw, ch);
        ctx.globalCompositeOperation = 'color';
        ctx.fillStyle = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ', 0.68)';
        ctx.fillRect(0, 0, cw, ch);
      }
      ctx.restore();
    }

    item.photoCanvas.hidden = false;
  }

  function renderAllPhotoCells() {
    var layout = genesApi.getLayout(state.genes.layout);
    for (var i = 0; i < layout.slots.length; i += 1) {
      renderPhotoForCell(i);
    }
  }

  // --------------------------------------------------------------------------
  // 5. 电影级开屏快闪仪式（支持单字凝视与多字错落快显 -> 意识快闪 -> 丝滑展开）
  // --------------------------------------------------------------------------
  function clearSplashTimers() {
    for (var i = 0; i < splashTimerIds.length; i += 1) {
      clearTimeout(splashTimerIds[i]);
    }
    splashTimerIds = [];
  }

  function playOpeningSplash(shortMode) {
    clearSplashTimers();
    var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      dom.splashCurtain.className = 'splash-curtain is-done';
      dom.posterLayer.className = 'poster-layer';
      return;
    }

    var atm = genesApi.getAtmosphere(state.genes.atmosphere);
    var subject = String(state.heroSubject || '我');
    var chars = Array.from ? Array.from(subject) : subject.split('');
    var stageW = dom.posterStage.clientWidth || 320;
    var heroFontPx = Math.round(stageW * (chars.length === 1 ? 0.28 : (chars.length === 2 ? 0.20 : 0.135)));

    dom.posterLayer.className = 'poster-layer is-hidden-for-splash';
    dom.splashCurtain.className = 'splash-curtain';
    dom.splashHeroWord.className = 'splash-hero-word';
    dom.splashHeroWord.style.fontSize = heroFontPx + 'px';
    dom.splashFlashWord.className = 'splash-flash-word';
    dom.splashFlashCard.className = 'splash-flash-card';

    // 逐字装入主词（支持单字与多字如「心脏」「裴知春」「白昼梦」）
    var charHtml = '';
    for (var i = 0; i < chars.length; i += 1) {
      charHtml += '<span class="splash-char">' + escapeHtml(chars[i]) + '</span>';
    }
    dom.splashHeroWord.innerHTML = charHtml;

    var charNodes = dom.splashHeroWord.getElementsByClassName('splash-char');
    for (var c = 0; c < charNodes.length; c += 1) {
      (function (el, delay) {
        splashTimerIds.push(setTimeout(function () {
          el.className = 'splash-char is-in';
        }, delay));
      }(charNodes[c], 40 + c * 95));
    }
    xhs.vibrateShort('light');

    // 第 2 幕：意识切片快闪（短模式用于切盲盒洗牌，完整模式用于首次开屏/重播）
    var flashStart = shortMode ? 240 : 540;
    var flashCount = shortMode ? 4 : 6;
    var flashStep = 110;
    for (var f = 0; f < flashCount; f += 1) {
      (function (stepIdx) {
        splashTimerIds.push(setTimeout(function () {
          var slot = state.slots[stepIdx % state.slots.length] || { title: subject };
          dom.splashFlashWord.textContent = slot.title;
          dom.splashFlashWord.className = 'splash-flash-word is-flash';
          dom.splashFlashCard.style.backgroundColor = atm.cardTones[stepIdx % atm.cardTones.length];
          dom.splashFlashCard.style.left = (12 + (stepIdx % 3) * 20) + '%';
          dom.splashFlashCard.style.top = (24 + (stepIdx % 2) * 24) + '%';
          dom.splashFlashCard.className = 'splash-flash-card is-flash';
          if (stepIdx % 2 === 0) {
            xhs.vibrateShort('light');
          }
        }, flashStart + stepIdx * flashStep));
      }(f));
    }

    // 第 3 幕：主词升格归位 + 海报丝滑展开
    var liftAt = flashStart + flashCount * flashStep + 40;
    splashTimerIds.push(setTimeout(function () {
      dom.splashFlashWord.className = 'splash-flash-word';
      dom.splashFlashCard.className = 'splash-flash-card';
      dom.splashHeroWord.className = 'splash-hero-word is-lifting';
      dom.posterLayer.className = 'poster-layer';
      xhs.vibrateShort('light');
    }, liftAt));

    splashTimerIds.push(setTimeout(function () {
      dom.splashCurtain.className = 'splash-curtain is-done';
    }, liftAt + 340));
  }

  // --------------------------------------------------------------------------
  // 6. 持续活态动画循环 & 三层陀螺仪视差
  // --------------------------------------------------------------------------
  function startLiveLoop() {
    if (rafId) {
      return;
    }
    lastFrameTs = Date.now();
    function frame() {
      rafId = global.requestAnimationFrame(frame);
      var now = Date.now();
      var dt = Math.min(0.06, Math.max(0.008, (now - lastFrameTs) / 1000));
      lastFrameTs = now;
      animTime += dt;

      // 无陀螺仪时提供极其克制的自然悬浮呼吸微倾
      if (!gyroActive) {
        parallaxTargetX = Math.sin(animTime * 0.55) * 0.28;
        parallaxTargetY = Math.cos(animTime * 0.42) * 0.22;
      }
      parallaxX += (parallaxTargetX - parallaxX) * 0.10;
      parallaxY += (parallaxTargetY - parallaxY) * 0.10;

      // Layer 1：底景呼吸与图腾
      var bgCtx = dom.bgCanvas.getContext('2d');
      if (bgCtx) {
        art.drawAtmosphere(bgCtx, dom.bgCanvas.width, dom.bgCanvas.height, state, animTime, parallaxX, parallaxY);
      }

      // Layer 2：错层压盖与格子微视差
      var layout = genesApi.getLayout(state.genes.layout);
      for (var i = 0; i < layout.slots.length; i += 1) {
        var geom = layout.slots[i];
        var cellItem = cellDomList[i];
        if (cellItem && geom) {
          var pf = geom.parallax || 1.0;
          var tx = (parallaxX * 5.5 * pf).toFixed(2);
          var ty = (parallaxY * 5.5 * pf).toFixed(2);
          cellItem.parallax.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0)';
        }
      }

      // Layer 3：破格前景层（游鱼 / 6fps 沸腾手绘线 / 红线脉冲 / 光斑 / 漫画星芒）
      var fgCtx = dom.fgCanvas.getContext('2d');
      if (fgCtx) {
        art.drawForeground(fgCtx, dom.fgCanvas.width, dom.fgCanvas.height, state, animTime, parallaxX, parallaxY);
      }
    }
    rafId = global.requestAnimationFrame(frame);
  }

  function stopLiveLoop() {
    if (rafId) {
      global.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  async function initGyroscope() {
    var ok = await xhs.startGyroscope(function (res) {
      // 积分阻尼角速度，限制在 [-1, 1] 柔和平滑范围内
      parallaxTargetX = Math.max(-1, Math.min(1, parallaxTargetX * 0.92 + res.y * 0.24));
      parallaxTargetY = Math.max(-1, Math.min(1, parallaxTargetY * 0.92 + res.x * 0.24));
    });
    gyroActive = ok;
  }

  // --------------------------------------------------------------------------
  // 7. 极简免弹窗单格交互（点图区选照/拖裁切、点字区原地改字+单格骰子、点占比配平）
  // --------------------------------------------------------------------------
  function bindCellInteractions(slotIndex, apertureEl, capWrapEl, pctEl, clearEl) {
    // A. 点画面区直接唤起相册；若已有图则支持单指拖动微调构图
    var dragStart = null;
    var didDrag = false;

    apertureEl.addEventListener('pointerdown', function (ev) {
      if (ev.target === clearEl || clearEl.contains(ev.target)) {
        return;
      }
      closeAllInlineEditors();
      var photoEntry = state.panoramicMode ? state.panoramicPhoto : state.photos[slotIndex];
      dragStart = {
        x: ev.clientX,
        y: ev.clientY,
        hasPhoto: !!(photoEntry && photoEntry.img && !state.panoramicMode),
        origPanX: (photoEntry && photoEntry.panX) || 0,
        origPanY: (photoEntry && photoEntry.panY) || 0
      };
      didDrag = false;
    });

    apertureEl.addEventListener('pointermove', function (ev) {
      if (!dragStart || !dragStart.hasPhoto) {
        return;
      }
      var dx = ev.clientX - dragStart.x;
      var dy = ev.clientY - dragStart.y;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        didDrag = true;
        var entry = state.photos[slotIndex];
        if (entry) {
          entry.panX = Math.max(-1, Math.min(1, dragStart.origPanX + dx / 90));
          entry.panY = Math.max(-1, Math.min(1, dragStart.origPanY + dy / 90));
          renderPhotoForCell(slotIndex);
        }
      }
    });

    apertureEl.addEventListener('pointerup', function (ev) {
      if (ev.target === clearEl || clearEl.contains(ev.target)) {
        dragStart = null;
        return;
      }
      if (!didDrag && dragStart) {
        // 干净轻点 -> 直接拉起相册换图
        ev.stopPropagation();
        activePickSlot = slotIndex;
        dom.singlePhotoInput.value = '';
        dom.singlePhotoInput.click();
      }
      dragStart = null;
    });

    // B. 清除单格照片回到纯色块
    clearEl.addEventListener('click', function (ev) {
      ev.stopPropagation();
      revokePhotoEntry(state.photos[slotIndex]);
      state.photos[slotIndex] = null;
      xhs.vibrateShort('light');
      applyVisualState();
    });

    // C. 点文字区 -> 原地极简改字 + 单格骰子重抽
    capWrapEl.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openCellInlineEditor(slotIndex);
    });

    // D. 3x2 百分比跨框大字 -> 轻点步进调节并自动配平 100%（带彩蛋破百）
    pctEl.addEventListener('click', function (ev) {
      ev.stopPropagation();
      adjustRatioPercent(slotIndex);
    });
  }

  function adjustRatioPercent(slotIndex) {
    var count = 6;
    var cur = state.slots[slotIndex].percent || 16;
    var nextVal = cur >= 40 ? 5 : cur + 5;
    state.slots[slotIndex].percent = nextVal;

    // 除当前格外其余 5 格按比例柔和配平到 100%（若用户刻意拉满某格到 40% 允许彩蛋 105%）
    var targetSum = (nextVal === 40 && slotIndex === 4) ? 105 : 100;
    var remain = Math.max(5, targetSum - nextVal);
    var othersSum = 0;
    for (var i = 0; i < count; i += 1) {
      if (i !== slotIndex) {
        othersSum += (state.slots[i].percent || 10);
      }
    }
    var distributed = 0;
    var lastOther = slotIndex === count - 1 ? count - 2 : count - 1;
    for (var j = 0; j < count; j += 1) {
      if (j === slotIndex) {
        continue;
      }
      if (j === lastOther) {
        state.slots[j].percent = Math.max(1, remain - distributed);
      } else {
        var share = Math.max(1, Math.round((state.slots[j].percent / Math.max(1, othersSum)) * remain));
        state.slots[j].percent = share;
        distributed += share;
      }
    }
    xhs.vibrateShort('light');
    applyVisualState();
  }

  function openCellInlineEditor(slotIndex) {
    closeAllInlineEditors();
    activeEditTarget = 'cell';
    activeEditCellIdx = slotIndex;

    var item = cellDomList[slotIndex];
    var stageRect = dom.posterStage.getBoundingClientRect();
    var capRect = item.capWrap.getBoundingClientRect();

    dom.cellEditorInput.value = state.slots[slotIndex].title || '';
    dom.cellInlineEditor.hidden = false;

    // 锚定在被点击文字下方，并自动夹紧不超出画布边界
    var relLeft = (capRect.left + capRect.width * 0.5) - stageRect.left;
    var relTop = (capRect.bottom - stageRect.top) + 4;
    var clampedLeft = Math.max(82, Math.min(stageRect.width - 82, relLeft));
    var clampedTop = Math.min(stageRect.height - 46, Math.max(12, relTop));

    dom.cellInlineEditor.style.left = clampedLeft + 'px';
    dom.cellInlineEditor.style.top = clampedTop + 'px';
    dom.cellEditorInput.focus();
    dom.cellEditorInput.select();
  }

  function openTitleInlineEditor() {
    closeAllInlineEditors();
    activeEditTarget = 'title';
    dom.titleEditorInput.value = state.heroSubject || '';
    dom.inlineTitleEditor.hidden = false;
    dom.titleEditorInput.focus();
    dom.titleEditorInput.select();
  }

  function openSignatureInlineEditor() {
    closeAllInlineEditors();
    activeEditTarget = 'signature';
    dom.cellEditorInput.value = state.signature || '';
    dom.cellInlineEditor.hidden = false;
    var stageRect = dom.posterStage.getBoundingClientRect();
    dom.cellInlineEditor.style.left = (stageRect.width * 0.5) + 'px';
    dom.cellInlineEditor.style.top = (stageRect.height - 54) + 'px';
    dom.cellEditorInput.focus();
  }

  function closeAllInlineEditors() {
    activeEditTarget = null;
    activeEditCellIdx = -1;
    if (dom.inlineTitleEditor) {
      dom.inlineTitleEditor.hidden = true;
    }
    if (dom.cellInlineEditor) {
      dom.cellInlineEditor.hidden = true;
    }
  }

  function rollSingleCellWord(slotIndex) {
    if (slotIndex < 0 || slotIndex >= state.slots.length) {
      return;
    }
    var currentTitles = state.slots.map(function (s) { return s.title; });
    var picked = lexicon.rollSingleItem(state.deckId, currentTitles);
    var item = cellDomList[slotIndex];
    if (item) {
      item.capText.className = 'cell-caption is-rolling';
    }
    xhs.vibrateShort('light');
    setTimeout(function () {
      state.slots[slotIndex].title = picked.title;
      state.slots[slotIndex].note = picked.note;
      state.slots[slotIndex].edited = false;
      if (activeEditTarget === 'cell' && activeEditCellIdx === slotIndex) {
        dom.cellEditorInput.value = picked.title;
      }
      applyVisualState();
      if (item) {
        item.capText.className = 'cell-caption';
      }
    }, 140);
  }

  // --------------------------------------------------------------------------
  // 8. 照片读取与内存安全管理（兼容 blob URL 及时释放与大照片降采样）
  // --------------------------------------------------------------------------
  function revokePhotoEntry(entry) {
    if (entry && entry.objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(entry.objectUrl);
      } catch (e) {
        // 忽略释放异常
      }
    }
  }

  function loadPhotoFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file) {
        reject(new Error('empty_file'));
        return;
      }
      var useObjectUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
      var src = useObjectUrl ? URL.createObjectURL(file) : null;
      var img = new Image();
      img.onload = function () {
        // 对超大 4K 原图降采样到长边 ≤ 1440px，确保移动端 WebView 显存与导出丝滑流畅
        var maxSide = 1440;
        if (img.width > maxSide || img.height > maxSide) {
          var scale = maxSide / Math.max(img.width, img.height);
          var c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          var cctx = c.getContext('2d');
          if (cctx) {
            cctx.drawImage(img, 0, 0, c.width, c.height);
            if (src) {
              URL.revokeObjectURL(src);
            }
            resolve({ img: c, panX: 0, panY: 0, objectUrl: null });
            return;
          }
        }
        resolve({ img: img, panX: 0, panY: 0, objectUrl: src });
      };
      img.onerror = function () {
        if (src) {
          URL.revokeObjectURL(src);
        }
        reject(new Error('img_decode_error'));
      };
      if (src) {
        img.src = src;
      } else {
        var reader = new FileReader();
        reader.onload = function () { img.src = reader.result; };
        reader.onerror = function () { reject(new Error('reader_error')); };
        reader.readAsDataURL(file);
      }
    });
  }

  async function handleSinglePhotoPicked(files) {
    if (!files || files.length === 0) {
      return;
    }
    try {
      var entry = await loadPhotoFile(files[0]);
      if (state.panoramicMode || activePickSlot === -2) {
        revokePhotoEntry(state.panoramicPhoto);
        state.panoramicPhoto = entry;
        state.panoramicMode = true;
      } else if (activePickSlot >= 0 && activePickSlot < 10) {
        revokePhotoEntry(state.photos[activePickSlot]);
        state.photos[activePickSlot] = entry;
      }
      xhs.vibrateShort('light');
      applyVisualState();
    } catch (e) {
      showToast('照片读取失败，请换一张重试');
    }
  }

  async function handleBatchPhotosPicked(files) {
    if (!files || files.length === 0) {
      return;
    }
    var layout = genesApi.getLayout(state.genes.layout);
    var limit = Math.min(files.length, layout.slots.length);
    state.panoramicMode = false;
    for (var i = 0; i < limit; i += 1) {
      try {
        var entry = await loadPhotoFile(files[i]);
        revokePhotoEntry(state.photos[i]);
        state.photos[i] = entry;
      } catch (e) {
        // 单张异常不阻断其余照片
      }
    }
    xhs.vibrateShort('medium');
    applyVisualState();
  }

  // --------------------------------------------------------------------------
  // 9. 左右轻滑切经典世界 & 底部无字基因符号轨事件
  // --------------------------------------------------------------------------
  function switchSignatureWorld(step) {
    var worlds = genesApi.SIGNATURE_WORLDS;
    state.worldIndex = (state.worldIndex + step + worlds.length) % worlds.length;
    var w = worlds[state.worldIndex];
    state.genes = genesApi.harmonizeGenes({
      layout: w.layout,
      atmosphere: w.atmosphere,
      frame: w.frame,
      overlay: w.overlay,
      typo: w.typo
    });
    state.filterLevel = w.defaultFilter;
    state.doubleExposure = w.defaultDoubleExp;
    // 切换世界时温柔保留用户已编辑文字与实拍照片，仅同步句式氛围
    if (!hasAnyUserEditedText()) {
      var dealt = lexicon.dealDeck(w.defaultDeck, false);
      state.deckId = dealt.deckId;
      state.subtitle = dealt.subtitle;
      state.signature = dealt.signature;
      state.heroSubject = w.defaultSubject;
      state.titleFrameId = w.defaultFrame;
      state.slots = dealt.slots;
    }
    xhs.vibrateShort('light');
    applyVisualState();
  }

  function hasAnyUserEditedText() {
    for (var i = 0; i < state.slots.length; i += 1) {
      if (state.slots[i] && state.slots[i].edited) {
        return true;
      }
    }
    return false;
  }

  function triggerFullBlindBox() {
    closeAllInlineEditors();
    state.genes = genesApi.rollBlindBoxGenes(state.genes);
    var nextDeckId = lexicon.getNextDeckId(state.deckId);
    var dealt = lexicon.dealDeck(nextDeckId, true);
    state.deckId = dealt.deckId;
    state.subtitle = dealt.subtitle;
    state.signature = dealt.signature;
    var pickedSubj = lexicon.pickRandomSubject(state.heroSubject);
    state.heroSubject = pickedSubj.text;
    state.titleFrameId = state.genes.layout === 'anatomy' ? 'atlas' : dealt.defaultFrame;

    // 保留已手改的槽位文字，未手改的换上全新同频词
    for (var i = 0; i < 10; i += 1) {
      if (!state.slots[i] || !state.slots[i].edited) {
        state.slots[i] = dealt.slots[i];
      }
    }
    xhs.vibrateShort('medium');
    applyVisualState();
    playOpeningSplash(true);
  }

  function triggerWordDeckShuffle() {
    closeAllInlineEditors();
    var nextDeckId = lexicon.getNextDeckId(state.deckId);
    var dealt = lexicon.dealDeck(nextDeckId, true);
    state.deckId = dealt.deckId;
    state.subtitle = dealt.subtitle;
    for (var i = 0; i < 10; i += 1) {
      if (!state.slots[i] || !state.slots[i].edited) {
        state.slots[i] = dealt.slots[i];
      }
    }
    xhs.vibrateShort('light');
    // 轻柔翻牌微动效
    for (var j = 0; j < cellDomList.length; j += 1) {
      cellDomList[j].capText.className = 'cell-caption is-rolling';
    }
    setTimeout(function () {
      applyVisualState();
      for (var k = 0; k < cellDomList.length; k += 1) {
        cellDomList[k].capText.className = 'cell-caption';
      }
    }, 150);
  }

  function bindStageSwipe() {
    var swipeStart = null;
    dom.posterStage.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest && ev.target.closest('.cell-aperture.has-photo-drag')) {
        return;
      }
      swipeStart = { x: ev.clientX, y: ev.clientY, time: Date.now() };
    });
    dom.posterStage.addEventListener('pointerup', function (ev) {
      if (!swipeStart) {
        return;
      }
      var dx = ev.clientX - swipeStart.x;
      var dy = ev.clientY - swipeStart.y;
      var elapsed = Date.now() - swipeStart.time;
      swipeStart = null;
      if (elapsed < 650 && Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.45) {
        // 如果是在有图格子里慢拖裁切则不切风格
        if (ev.target.closest && ev.target.closest('.cell-node.has-photo .cell-aperture') && !state.panoramicMode) {
          return;
        }
        closeAllInlineEditors();
        switchSignatureWorld(dx < 0 ? 1 : -1);
      }
    });
  }

  // --------------------------------------------------------------------------
  // 10. 高清出片与小红书生态闭环（Live 实况 / 两图悬念 / 静图 / 评论区晒同款）
  // --------------------------------------------------------------------------
  function generatePosterDataUri(width, height) {
    var canvas = document.createElement('canvas');
    canvas.width = width || 1080;
    canvas.height = height || 1440;
    art.renderFullPosterToCanvas(canvas, state, animTime, 1.0);
    return canvas.toDataURL('image/png');
  }

  function generateCoverDataUri(width, height) {
    var canvas = document.createElement('canvas');
    canvas.width = width || 1080;
    canvas.height = height || 1440;
    art.renderCoverSlideToCanvas(canvas, state, animTime);
    return canvas.toDataURL('image/png');
  }

  function buildNoteMetadata() {
    var frameObj = lexicon.getFrameById(state.titleFrameId);
    var title = (frameObj.pre + state.heroSubject + frameObj.post).slice(0, 20);
    var layout = genesApi.getLayout(state.genes.layout);
    var words = [];
    for (var i = 0; i < layout.slots.length; i += 1) {
      if (state.slots[i] && state.slots[i].title) {
        words.push(state.slots[i].title);
      }
    }
    var content = words.join(' · ') + '\n\n#由什么构成 #我的构成 #艺术海报';
    return { title: title, content: content };
  }

  function buildGeneSnapshot() {
    return {
      v: 1,
      g: state.genes,
      f: state.filterLevel,
      de: state.doubleExposure ? 1 : 0,
      tf: state.titleFrameId
    };
  }

  function openExportSheet() {
    closeAllInlineEditors();
    xhs.vibrateShort('light');
    try {
      latestExportDataUri = generatePosterDataUri(1080, 1440);
    } catch (e) {
      showToast('画面生成失败，请重试');
      return;
    }

    var meta = buildNoteMetadata();
    var hasMp4 = !!art.getSupportedMp4MimeType();
    var inXhs = xhs.isInXhsContainer();

    dom.exportThumb.src = latestExportDataUri;
    dom.exportTitle.textContent = meta.title;
    dom.exportHint.textContent = inXhs
      ? (hasMp4 ? '已就绪 · 支持动态 Live 实况与超清海报' : '已就绪 · 支持两图悬念组图与超清海报')
      : '预览模式 · 在小红书客户端内可一键发实况/存相册';

    dom.btnExportLiveLabel.textContent = hasMp4
      ? '发布动态 Live 实况笔记'
      : '发布两图悬念笔记（封面 + 构成）';

    dom.exportBackdrop.hidden = false;
  }

  function closeExportSheet() {
    dom.exportBackdrop.hidden = true;
  }

  async function handleExportLiveOrSlides() {
    var meta = buildNoteMetadata();
    var hasMp4 = !!art.getSupportedMp4MimeType();

    if (!xhs.isInXhsContainer()) {
      showToast('请在小红书真机或创服模拟器中发布笔记');
      return;
    }

    if (hasMp4) {
      dom.btnExportLive.disabled = true;
      dom.btnExportLiveLabel.textContent = '正在录制动态实况…';
      try {
        var videoUri = await art.recordLivePhotoMp4(state, function (p) {
          dom.btnExportLiveLabel.textContent = '正在录制动态实况 ' + Math.round(p * 100) + '%';
        });
        var liveRes = await xhs.postLivePhotoNote({
          title: meta.title,
          content: meta.content,
          coverDataUri: latestExportDataUri,
          videoDataUri: videoUri
        });
        if (liveRes.ok) {
          closeExportSheet();
          return;
        }
      } catch (e) {
        // 编码不兼容时自动无缝降级为两图悬念组图
      } finally {
        dom.btnExportLive.disabled = false;
        dom.btnExportLiveLabel.textContent = '发布动态 Live 实况笔记';
      }
    }

    // 稳妥降级 / 标准两图悬念叙事组图：第 1 张发光主词封面 + 第 2 张完整构成海报
    var coverUri = generateCoverDataUri(1080, 1440);
    var res = await xhs.postPhotoNote({
      title: meta.title,
      content: meta.content,
      imageDataUris: [coverUri, latestExportDataUri]
    });
    if (res.ok) {
      closeExportSheet();
    } else {
      showToast('暂未唤起发布页，可尝试保存相册');
    }
  }

  async function handleExportStaticNote() {
    if (!xhs.isInXhsContainer()) {
      showToast('请在小红书真机或创服模拟器中发布笔记');
      return;
    }
    var meta = buildNoteMetadata();
    var res = await xhs.postPhotoNote({
      title: meta.title,
      content: meta.content,
      imageDataUris: [latestExportDataUri]
    });
    if (res.ok) {
      closeExportSheet();
    } else {
      showToast('暂未唤起发布页，请重试');
    }
  }

  async function handleSaveAlbum() {
    if (!xhs.isInXhsContainer()) {
      showToast('请在小红书客户端内保存至相册');
      return;
    }
    var res = await xhs.saveImageToAlbum(latestExportDataUri);
    if (res.ok) {
      xhs.vibrateShort('medium');
      showToast('已保存超清海报到相册');
    } else {
      showToast('保存未成功，请确认已开启相册权限');
    }
  }

  async function handlePostComment() {
    if (!xhs.isInXhsContainer()) {
      showToast('请在小红书笔记内使用评论区晒同款');
      return;
    }
    var meta = buildNoteMetadata();
    var res = await xhs.postToComment({
      content: meta.title + ' ✦',
      imageDataUri: latestExportDataUri,
      snapshot: buildGeneSnapshot()
    });
    if (res.ok) {
      closeExportSheet();
    } else {
      showToast('当前入口暂不支持直接发评论，已可保存相册');
    }
  }

  // --------------------------------------------------------------------------
  // 11. 容器本地草稿暂存（9.46+ Storage，严格不回退浏览器存储）
  // --------------------------------------------------------------------------
  function scheduleDraftSave() {
    if (draftSaveTimer) {
      clearTimeout(draftSaveTimer);
    }
    draftSaveTimer = setTimeout(function () {
      xhs.saveDraft(DRAFT_KEY, {
        genes: state.genes,
        deckId: state.deckId,
        heroSubject: state.heroSubject,
        titleFrameId: state.titleFrameId,
        subtitle: state.subtitle,
        signature: state.signature,
        hideSignature: state.hideSignature,
        filterLevel: state.filterLevel,
        doubleExposure: state.doubleExposure,
        slots: state.slots
      });
    }, 800);
  }

  // --------------------------------------------------------------------------
  // 12. 工具函数与全部事件绑定
  // --------------------------------------------------------------------------
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    if (!dom.toastPill) {
      return;
    }
    dom.toastPill.textContent = msg;
    dom.toastPill.className = 'toast-pill is-visible';
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function () {
      dom.toastPill.className = 'toast-pill';
    }, 2200);
  }

  function bindGlobalEvents() {
    // 标题点击与原地编辑
    dom.titleLine.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openTitleInlineEditor();
    });
    dom.titlePinyinCol.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openTitleInlineEditor();
    });
    dom.titleEditorInput.addEventListener('input', function () {
      var val = String(dom.titleEditorInput.value || '').trim();
      state.heroSubject = val ? val.slice(0, 8) : '我';
      renderTitleDom();
      renderSignatureDom();
      scheduleDraftSave();
    });
    dom.titleEditorInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        closeAllInlineEditors();
      }
    });
    dom.btnRollSubject.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var picked = lexicon.pickRandomSubject(state.heroSubject);
      state.heroSubject = picked.text;
      dom.titleEditorInput.value = picked.text;
      xhs.vibrateShort('light');
      renderTitleDom();
      renderSignatureDom();
      scheduleDraftSave();
    });
    dom.btnCycleTitleFrame.addEventListener('click', function (ev) {
      ev.stopPropagation();
      state.titleFrameId = lexicon.getNextFrameId(state.titleFrameId);
      xhs.vibrateShort('light');
      renderTitleDom();
      scheduleDraftSave();
    });

    // 单格原地文字编辑 + 单格骰子重抽（复用给落款编辑）
    dom.cellEditorInput.addEventListener('input', function () {
      var val = String(dom.cellEditorInput.value || '');
      if (activeEditTarget === 'cell' && activeEditCellIdx >= 0) {
        state.slots[activeEditCellIdx].title = val.slice(0, 18);
        state.slots[activeEditCellIdx].edited = true;
        cellDomList[activeEditCellIdx].capText.textContent = state.slots[activeEditCellIdx].title;
        scheduleDraftSave();
      } else if (activeEditTarget === 'signature') {
        state.signature = val.slice(0, 12);
        state.hideSignature = !state.signature.trim();
        renderSignatureDom();
        scheduleDraftSave();
      }
    });
    dom.cellEditorInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        closeAllInlineEditors();
      }
    });
    dom.btnCellDice.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (activeEditTarget === 'cell' && activeEditCellIdx >= 0) {
        rollSingleCellWord(activeEditCellIdx);
      } else if (activeEditTarget === 'signature') {
        state.hideSignature = !state.hideSignature;
        renderSignatureDom();
        closeAllInlineEditors();
      }
    });

    // 落款点击修改或隐藏
    dom.posterSignature.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openSignatureInlineEditor();
    });

    // 点击画布空白处关闭原地输入框
    document.addEventListener('click', function (ev) {
      if (dom.inlineTitleEditor && !dom.inlineTitleEditor.hidden &&
          !dom.inlineTitleEditor.contains(ev.target)) {
        closeAllInlineEditors();
      }
      if (dom.cellInlineEditor && !dom.cellInlineEditor.hidden &&
          !dom.cellInlineEditor.contains(ev.target)) {
        closeAllInlineEditors();
      }
    });

    // 底部无字「艺术基因符号轨」
    dom.btnGeneLayout.addEventListener('click', function () {
      closeAllInlineEditors();
      state.genes = genesApi.cycleLayoutGene(state.genes);
      xhs.vibrateShort('light');
      applyVisualState();
    });
    dom.btnGeneAtmosphere.addEventListener('click', function () {
      closeAllInlineEditors();
      state.genes = genesApi.cycleAtmosphereGene(state.genes);
      xhs.vibrateShort('light');
      applyVisualState();
    });
    dom.btnGeneCraft.addEventListener('click', function () {
      closeAllInlineEditors();
      state.genes = genesApi.cycleCraftGene(state.genes);
      xhs.vibrateShort('light');
      applyVisualState();
    });
    dom.btnGeneBlindbox.addEventListener('click', triggerFullBlindBox);
    dom.btnGeneWords.addEventListener('click', triggerWordDeckShuffle);
    dom.btnGeneExport.addEventListener('click', openExportSheet);

    // 顶部边角无字微开关
    dom.btnBatchPhoto.addEventListener('click', function () {
      closeAllInlineEditors();
      dom.batchPhotoInput.value = '';
      dom.batchPhotoInput.click();
    });
    dom.btnPanoramic.addEventListener('click', function () {
      closeAllInlineEditors();
      if (state.panoramicMode) {
        state.panoramicMode = false;
        xhs.vibrateShort('light');
        applyVisualState();
        return;
      }
      if (!state.panoramicPhoto) {
        // 若用户已传过单格照片，默认借用第一张立刻展开穿格；否则拉起选图
        var firstPhoto = null;
        for (var i = 0; i < state.photos.length; i += 1) {
          if (state.photos[i] && state.photos[i].img) {
            firstPhoto = state.photos[i];
            break;
          }
        }
        if (firstPhoto) {
          state.panoramicPhoto = { img: firstPhoto.img, panX: 0, panY: 0, objectUrl: null };
          state.panoramicMode = true;
          xhs.vibrateShort('medium');
          applyVisualState();
        } else {
          activePickSlot = -2;
          dom.singlePhotoInput.value = '';
          dom.singlePhotoInput.click();
        }
      } else {
        state.panoramicMode = true;
        xhs.vibrateShort('medium');
        applyVisualState();
      }
    });
    dom.btnDoubleExp.addEventListener('click', function () {
      closeAllInlineEditors();
      state.doubleExposure = !state.doubleExposure;
      xhs.vibrateShort('light');
      applyVisualState();
    });
    dom.btnFilterGrade.addEventListener('click', function () {
      closeAllInlineEditors();
      state.filterLevel = (state.filterLevel + 1) % 3;
      xhs.vibrateShort('light');
      applyVisualState();
    });
    dom.btnReplaySplash.addEventListener('click', function () {
      closeAllInlineEditors();
      playOpeningSplash(false);
    });

    // 相册文件回调
    dom.singlePhotoInput.addEventListener('change', function () {
      handleSinglePhotoPicked(dom.singlePhotoInput.files);
    });
    dom.batchPhotoInput.addEventListener('change', function () {
      handleBatchPhotosPicked(dom.batchPhotoInput.files);
    });

    // 出片浮层交互
    dom.btnExportLive.addEventListener('click', handleExportLiveOrSlides);
    dom.btnExportStatic.addEventListener('click', handleExportStaticNote);
    dom.btnExportAlbum.addEventListener('click', handleSaveAlbum);
    dom.btnExportComment.addEventListener('click', handlePostComment);
    dom.btnExportClose.addEventListener('click', closeExportSheet);
    dom.exportBackdrop.addEventListener('click', function (ev) {
      if (ev.target === dom.exportBackdrop) {
        closeExportSheet();
      }
    });

    // 舞台左右轻滑切世界
    bindStageSwipe();

    // 窗口变化与后台挂起省电
    global.addEventListener('resize', updateViewportMetrics);
    if (global.visualViewport && typeof global.visualViewport.addEventListener === 'function') {
      global.visualViewport.addEventListener('resize', updateViewportMetrics);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopLiveLoop();
        xhs.stopGyroscope();
      } else {
        startLiveLoop();
        initGyroscope();
      }
    });
  }

  // --------------------------------------------------------------------------
  // 13. 启动入口（支持评论区快照复刻同款 -> 草稿恢复 -> 盲盒首抽）
  // --------------------------------------------------------------------------
  async function boot() {
    dom.atelierShell = document.getElementById('atelier-shell');
    dom.cornerRail = document.getElementById('corner-rail');
    dom.stageWrap = document.getElementById('stage-wrap');
    dom.posterStage = document.getElementById('poster-stage');
    dom.bgCanvas = document.getElementById('bg-canvas');
    dom.fgCanvas = document.getElementById('fg-canvas');
    dom.posterLayer = document.getElementById('poster-layer');
    dom.posterCells = document.getElementById('poster-cells');
    dom.scatterEcho = document.getElementById('scatter-echo');
    dom.titleWrap = document.getElementById('poster-title-wrap');
    dom.titleGhostEn = document.getElementById('title-ghost-en');
    dom.titleLine = document.getElementById('title-line');
    dom.titlePre = document.getElementById('title-pre');
    dom.titleSubject = document.getElementById('title-subject');
    dom.titlePost = document.getElementById('title-post');
    dom.titlePinyinCol = document.getElementById('title-pinyin-col');
    dom.posterSubtitle = document.getElementById('poster-subtitle');
    dom.posterSignature = document.getElementById('poster-signature');
    dom.inlineTitleEditor = document.getElementById('inline-title-editor');
    dom.titleEditorInput = document.getElementById('title-editor-input');
    dom.btnRollSubject = document.getElementById('btn-roll-subject');
    dom.btnCycleTitleFrame = document.getElementById('btn-cycle-title-frame');
    dom.cellInlineEditor = document.getElementById('cell-inline-editor');
    dom.cellEditorInput = document.getElementById('cell-editor-input');
    dom.btnCellDice = document.getElementById('btn-cell-dice');
    dom.splashCurtain = document.getElementById('splash-curtain');
    dom.splashHeroWord = document.getElementById('splash-hero-word');
    dom.splashFlashWord = document.getElementById('splash-flash-word');
    dom.splashFlashCard = document.getElementById('splash-flash-card');
    dom.svgDefs = document.getElementById('jigsaw-svg-defs');
    dom.staticBootNote = document.getElementById('static-boot-note');

    dom.btnGeneLayout = document.getElementById('btn-gene-layout');
    dom.btnGeneAtmosphere = document.getElementById('btn-gene-atmosphere');
    dom.btnGeneCraft = document.getElementById('btn-gene-craft');
    dom.btnGeneBlindbox = document.getElementById('btn-gene-blindbox');
    dom.btnGeneWords = document.getElementById('btn-gene-words');
    dom.btnGeneExport = document.getElementById('btn-gene-export');

    dom.btnBatchPhoto = document.getElementById('btn-batch-photo');
    dom.btnPanoramic = document.getElementById('btn-panoramic');
    dom.btnDoubleExp = document.getElementById('btn-double-exp');
    dom.btnFilterGrade = document.getElementById('btn-filter-grade');
    dom.gradeDots = document.getElementById('grade-dots');
    dom.btnReplaySplash = document.getElementById('btn-replay-splash');

    dom.singlePhotoInput = document.getElementById('single-photo-input');
    dom.batchPhotoInput = document.getElementById('batch-photo-input');

    dom.exportBackdrop = document.getElementById('export-sheet-backdrop');
    dom.exportThumb = document.getElementById('export-preview-thumb');
    dom.exportTitle = document.getElementById('export-preview-title');
    dom.exportHint = document.getElementById('export-preview-hint');
    dom.btnExportLive = document.getElementById('btn-export-live');
    dom.btnExportLiveLabel = document.getElementById('btn-export-live-label');
    dom.btnExportStatic = document.getElementById('btn-export-static');
    dom.btnExportAlbum = document.getElementById('btn-export-album');
    dom.btnExportComment = document.getElementById('btn-export-comment');
    dom.btnExportClose = document.getElementById('btn-export-close');
    dom.toastPill = document.getElementById('toast-pill');

    if (dom.staticBootNote) {
      dom.staticBootNote.hidden = true;
    }

    // 1. 准备基础 DOM 与 SVG 拼图遮罩
    buildJigsawClipDefs();
    buildCellDomPool();
    bindGlobalEvents();

    // 2. 初始发牌（默认首帧从精选世界池盲盒起手）
    var initialWorldIdx = Math.floor(Math.random() * 2); // 优先从最具代表性的错层梦境或蓝梦拍立得起手
    var w0 = genesApi.SIGNATURE_WORLDS[initialWorldIdx];
    state.worldIndex = initialWorldIdx;
    state.genes = genesApi.harmonizeGenes({
      layout: w0.layout,
      atmosphere: w0.atmosphere,
      frame: w0.frame,
      overlay: w0.overlay,
      typo: w0.typo
    });
    state.filterLevel = w0.defaultFilter;
    state.doubleExposure = w0.defaultDoubleExp;
    var initDeal = lexicon.dealDeck(w0.defaultDeck, false);
    state.deckId = initDeal.deckId;
    state.heroSubject = w0.defaultSubject;
    state.titleFrameId = w0.defaultFrame;
    state.subtitle = initDeal.subtitle;
    state.signature = initDeal.signature;
    state.slots = initDeal.slots;

    // 3. 优先应用评论区快照（同款画风接力）或恢复容器草稿
    var snapshot = await xhs.getIncomingSnapshot();
    if (snapshot && snapshot.g) {
      state.genes = genesApi.harmonizeGenes(snapshot.g);
      if (typeof snapshot.f === 'number') {
        state.filterLevel = snapshot.f;
      }
      if (snapshot.de !== undefined) {
        state.doubleExposure = !!snapshot.de;
      }
      if (snapshot.tf) {
        state.titleFrameId = snapshot.tf;
      }
    } else {
      var draft = await xhs.loadDraft(DRAFT_KEY);
      if (draft && draft.genes && Array.isArray(draft.slots) && draft.slots.length >= 6) {
        state.genes = genesApi.harmonizeGenes(draft.genes);
        state.deckId = draft.deckId || state.deckId;
        state.heroSubject = draft.heroSubject || state.heroSubject;
        state.titleFrameId = draft.titleFrameId || state.titleFrameId;
        state.subtitle = draft.subtitle || state.subtitle;
        state.signature = draft.signature || state.signature;
        state.hideSignature = !!draft.hideSignature;
        if (typeof draft.filterLevel === 'number') {
          state.filterLevel = draft.filterLevel;
        }
        state.doubleExposure = !!draft.doubleExposure;
        state.slots = draft.slots;
      }
    }

    // 4. 容器胶囊避让（9.49+ / 9.55+）
    var clearance = await xhs.getSafeTopClearance();
    if (clearance && clearance.top > 0) {
      document.documentElement.style.setProperty('--capsule-top', Math.min(88, Math.round(clearance.top)) + 'px');
    }

    // 5. 计算舞台尺寸、挂载状态、启动活态渲染与 2.2s 电影感开屏
    updateViewportMetrics();
    applyVisualState();
    startLiveLoop();
    initGyroscope();
    playOpeningSplash(false);

    // 暴露调试钩子（仅用于本地/模拟器无侵入检视，不涉及任何敏感权限）
    C.debug = {
      getState: function () { return state; },
      setWorld: function (idx) {
        var worlds = genesApi.SIGNATURE_WORLDS;
        state.worldIndex = ((idx % worlds.length) + worlds.length) % worlds.length;
        var w = worlds[state.worldIndex];
        state.genes = genesApi.harmonizeGenes({
          layout: w.layout,
          atmosphere: w.atmosphere,
          frame: w.frame,
          overlay: w.overlay,
          typo: w.typo
        });
        state.filterLevel = w.defaultFilter;
        state.doubleExposure = w.defaultDoubleExp;
        var dealt = lexicon.dealDeck(w.defaultDeck, false);
        state.deckId = dealt.deckId;
        state.heroSubject = w.defaultSubject;
        state.titleFrameId = w.defaultFrame;
        state.subtitle = dealt.subtitle;
        state.signature = dealt.signature;
        state.slots = dealt.slots;
        clearSplashTimers();
        dom.splashCurtain.className = 'splash-curtain is-done';
        dom.posterLayer.className = 'poster-layer';
        applyVisualState();
      },
      setGenes: function (g) {
        state.genes = genesApi.harmonizeGenes(g);
        clearSplashTimers();
        dom.splashCurtain.className = 'splash-curtain is-done';
        dom.posterLayer.className = 'poster-layer';
        applyVisualState();
      },
      renderExportUri: function () { return generatePosterDataUri(1080, 1440); }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}(window));

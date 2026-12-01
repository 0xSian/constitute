/* ============================================================================
 * 06-app.js — 编排：状态 / 布局 / 渲染循环 / 开屏 / 构成式操作台 / 便签 / 出片
 * ES2017 · 经典脚本 · 仅通过 Constitute.xhs 访问容器能力
 * ============================================================================ */
(function (global) {
  'use strict';

  var C = global.Constitute;
  var X = C.xhs;
  var L = C.lexicon;
  var G = C.genes;
  var Rn = C.render;
  var S = C.splash;
  var U = Rn.util;
  var doc = document;

  var DRAFT_KEY = 'constitute_draft_v2';
  var DECK_SHORT = { healing_life: '日常', dreamcore_memory: '梦核', poetic_fantasy: '诗境', eastern_breeze: '东方', spark_passion: '热爱' };
  var FILTER_N = ['Ⅰ', 'Ⅱ', 'Ⅲ'];
  var SCRAMBLE = '光风云梦星海雾月花山水夜晨潮影色岚心焰雪雨川林岛灯'.split('');

  function $(id) { return doc.getElementById(id); }
  var el = {
    ambient: $('ambient'), veil: $('veil'), poster: $('poster'), fx: $('fx'), stage: $('stage'),
    placardNo: $('placard-no'), placardName: $('placard-name'), ticks: $('ticks'), hint: $('hint'),
    vSubject: $('v-subject'), vLayout: $('v-layout'), vPalette: $('v-palette'), vFinish: $('v-finish'), vDeck: $('v-deck'),
    tPan: $('t-panoramic'), tDouble: $('t-double'), tFilterN: $('t-filter-n'), seal: $('seal-btn'),
    scrim: $('scrim'), sheetCell: $('sheet-cell'), sheetTitle: $('sheet-title'), sheetExport: $('sheet-export'),
    cellNo: $('cell-no'), cellTitle: $('cell-title'), cellNote: $('cell-note'), cellNoteRow: $('cell-note-row'),
    cellPctRow: $('cell-pct-row'), cellPct: $('cell-pct'), cellPhotoBtn: $('cell-photo-btn'), cellClearBtn: $('cell-clear-btn'), cellTip: $('cell-tip'),
    titleSubject: $('title-subject'), frames: $('frames'), titleSign: $('title-sign'), signToggle: $('sign-toggle'),
    busy: $('busy'), busyT: $('busy-t'), busyBar: $('busy-bar'), toast: $('toast'),
    fileOne: $('file-one'), fileMany: $('file-many')
  };

  // --------------------------------------------------------------------------
  // 状态
  // --------------------------------------------------------------------------
  var state = null;
  var ui = {
    selected: -1,
    sheet: null,
    splashStart: 0,
    splashOn: false,
    swapStart: 0,
    swapOrigin: [540, 720],
    px: 0, py: 0, tx: 0, ty: 0,
    rect: { x: 0, y: 0, w: 0, h: 0 },
    dpr: 1,
    hintOn: true,
    busy: false,
    worldIdx: 0
  };

  function worldState(w, keepPhotos) {
    var deal = L.dealDeck(w.deck, false);
    var old = state;
    var st = {
      genes: G.harmonize({ layout: w.layout, palette: w.palette, finish: w.finish }),
      seed: 1 + Math.floor(Math.random() * 9999),
      deckId: deal.deckId,
      slots: deal.slots,
      subject: w.subject,
      frameId: w.frame,
      subtitle: deal.subtitle,
      signature: deal.signature,
      showSignature: true,
      filter: w.filter,
      panoramic: false,
      doubleExp: false
    };
    if (old && keepPhotos) {
      for (var i = 0; i < 10; i += 1) {
        if (old.slots[i] && old.slots[i].photo) { st.slots[i].photo = old.slots[i].photo; }
        if (old.slots[i] && old.slots[i].edited) {
          st.slots[i].title = old.slots[i].title;
          st.slots[i].note = old.slots[i].note;
          st.slots[i].edited = true;
        }
      }
      st.panoramic = old.panoramic;
      st.doubleExp = old.doubleExp;
      if (old.subjectEdited) { st.subject = old.subject; st.subjectEdited = true; }
    }
    return st;
  }

  function serialize() {
    return {
      v: 2,
      g: [state.genes.layout, state.genes.palette, state.genes.finish],
      d: state.deckId,
      s: state.subject,
      se: state.subjectEdited ? 1 : 0,
      f: state.frameId,
      st: state.subtitle,
      sg: state.signature,
      ss: state.showSignature ? 1 : 0,
      fl: state.filter,
      sd: state.seed,
      sl: state.slots.map(function (x) { return [x.title, x.note || '', x.percent || 0, x.edited ? 1 : 0]; })
    };
  }

  function hydrate(o) {
    if (!o || o.v !== 2 || !o.g || !o.sl) { return null; }
    var w = G.WORLDS[0];
    var st = worldState(w, false);
    st.genes = G.harmonize({ layout: o.g[0], palette: o.g[1], finish: o.g[2] });
    st.deckId = L.getDeckById(o.d).id;
    st.subject = String(o.s || '我').slice(0, 8);
    st.subjectEdited = !!o.se;
    st.frameId = L.getFrameById(o.f).id;
    st.subtitle = String(o.st || st.subtitle).slice(0, 40);
    st.signature = String(o.sg || st.signature).slice(0, 12);
    st.showSignature = o.ss !== 0;
    st.filter = [0, 1, 2].indexOf(o.fl) >= 0 ? o.fl : 1;
    st.seed = o.sd || st.seed;
    for (var i = 0; i < 10 && i < o.sl.length; i += 1) {
      var r = o.sl[i];
      if (!r) { continue; }
      st.slots[i].title = String(r[0] || st.slots[i].title).slice(0, 10);
      st.slots[i].note = String(r[1] || st.slots[i].note || '').slice(0, 16);
      st.slots[i].percent = Math.max(1, Math.min(99, r[2] | 0)) || st.slots[i].percent;
      st.slots[i].edited = !!r[3];
    }
    return st;
  }

  var saveTimer = 0;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { X.saveDraft(DRAFT_KEY, serialize()); }, 600);
  }

  // --------------------------------------------------------------------------
  // 布局：海报在可用空间内等比最大化
  // --------------------------------------------------------------------------
  var safe = { top: 0, bottom: 0 };
  function layout() {
    var vw = global.innerWidth;
    var vh = global.innerHeight;
    var top = Math.max(safe.top, 20);
    doc.documentElement.style.setProperty('--safe-top', top + 'px');
    doc.documentElement.style.setProperty('--safe-bottom', safe.bottom + 'px');
    var stageRect = el.stage.getBoundingClientRect();
    var availW = vw - 24;
    var availH = Math.max(200, stageRect.height - 26);
    var w = Math.min(availW, availH * 3 / 4);
    w = Math.floor(w);
    var h = Math.floor(w * 4 / 3);
    ui.dpr = Math.min(2, global.devicePixelRatio || 1);
    el.poster.style.width = w + 'px';
    el.poster.style.height = h + 'px';
    el.poster.width = Math.round(w * ui.dpr);
    el.poster.height = Math.round(h * ui.dpr);
    var r = el.poster.getBoundingClientRect();
    ui.rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    el.fx.width = Math.round(vw * ui.dpr);
    el.fx.height = Math.round(vh * ui.dpr);
    el.ambient.width = Math.max(24, Math.round(vw / 10));
    el.ambient.height = Math.max(40, Math.round(vh / 10));
  }

  // --------------------------------------------------------------------------
  // 主题：色盘 → CSS 变量（操作台与海报同色温）
  // --------------------------------------------------------------------------
  var lastPal = '';
  function applyTheme() {
    var R = G.resolve(state.genes);
    var p = R.palette;
    if (p.id === lastPal) { return; }
    lastPal = p.id;
    var root = doc.documentElement.style;
    var bg = p.dark ? p.shade : p.bg[2];
    root.setProperty('--bg', p.dark ? p.shade : p.bg[1]);
    root.setProperty('--ink', p.dark ? p.ink : p.ink);
    root.setProperty('--muted', p.muted);
    root.setProperty('--faint', U.rgba(p.dark ? p.ink : p.ink, 0.22));
    root.setProperty('--accent', p.dark ? p.accent : p.accent);
    root.setProperty('--veil', U.rgba(bg, p.dark ? 0.52 : 0.46));
    root.setProperty('--paper', p.dark ? '#f3eee4' : p.light);
    root.setProperty('--paper-ink', p.dark ? '#16151a' : p.ink);
  }

  function makeGrainUri() {
    try {
      var c = U.makeCanvas(160, 160);
      var g = c.getContext('2d');
      var img = g.createImageData(160, 160);
      for (var i = 0; i < img.data.length; i += 4) {
        var v = Math.random() * 255;
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 40;
      }
      g.putImageData(img, 0, 0);
      doc.documentElement.style.setProperty('--grain', 'url(' + c.toDataURL('image/png') + ')');
    } catch (e) { /* 忽略 */ }
  }

  // --------------------------------------------------------------------------
  // 展签 + 刻度 + 构成式文字（带字符扰动动画）
  // --------------------------------------------------------------------------
  function buildTicks() {
    var html = '';
    for (var i = 0; i < G.WORLDS.length; i += 1) {
      html += '<button class="tick" type="button" role="tab" data-world="' + i + '" aria-label="' + G.WORLDS[i].name + '"></button>';
    }
    el.ticks.innerHTML = html;
  }

  var scrambles = [];
  function scrambleTo(node, text, flash) {
    if (node._target === text) { return; }
    node._target = text;
    var host = node.parentNode;
    if (flash && host) {
      host.classList.add('is-flash');
      setTimeout(function () { host.classList.remove('is-flash'); }, 520);
    }
    scrambles = scrambles.filter(function (s) { return s.node !== node; });
    if (!flash) { node.textContent = text; return; }
    scrambles.push({ node: node, text: text, t0: performance.now() });
  }
  function tickScrambles(now) {
    for (var i = scrambles.length - 1; i >= 0; i -= 1) {
      var s = scrambles[i];
      var p = (now - s.t0) / 380;
      var chars = U.chars(s.text);
      if (p >= 1) { s.node.textContent = s.text; scrambles.splice(i, 1); continue; }
      var settled = Math.floor(chars.length * p);
      var out = '';
      for (var k = 0; k < chars.length; k += 1) {
        out += k < settled ? chars[k] : SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)];
      }
      s.node.textContent = out;
    }
  }

  function syncConsole(flashKey) {
    var R = G.resolve(state.genes);
    var wi = G.matchWorld(state.genes);
    if (wi >= 0) { ui.worldIdx = wi; }
    var no = (wi >= 0 ? wi : ui.worldIdx) + 1;
    el.placardNo.textContent = wi >= 0 ? 'N\u00ba0' + no : 'N\u00ba\u221e';
    var name = wi >= 0 ? G.WORLDS[wi].name : '混搭 · ' + R.palette.name + ' × ' + R.finish.name;
    scrambleTo(el.placardName, name, !!flashKey);
    el.placardName.classList.toggle('is-remix', wi < 0);
    var ticks = el.ticks.children;
    for (var i = 0; i < ticks.length; i += 1) { ticks[i].classList.toggle('is-on', i === wi); }
    var sub = U.chars(state.subject || '我');
    scrambleTo(el.vSubject, sub.length > 3 ? sub.slice(0, 3).join('') + '…' : '「' + sub.join('') + '」', flashKey === 'subject');
    scrambleTo(el.vLayout, R.layout.name, flashKey === 'layout' || flashKey === 'all');
    scrambleTo(el.vPalette, R.palette.name, flashKey === 'palette' || flashKey === 'all');
    scrambleTo(el.vFinish, R.finish.name, flashKey === 'finish' || flashKey === 'all');
    scrambleTo(el.vDeck, DECK_SHORT[state.deckId] || '日常', flashKey === 'deck' || flashKey === 'all');
    el.tPan.setAttribute('aria-pressed', state.panoramic ? 'true' : 'false');
    el.tDouble.setAttribute('aria-pressed', state.doubleExp ? 'true' : 'false');
    el.tFilterN.textContent = FILTER_N[state.filter] || 'Ⅱ';
    applyTheme();
  }

  // --------------------------------------------------------------------------
  // 渲染循环
  // --------------------------------------------------------------------------
  var pctx = el.poster.getContext('2d');
  var fctx = el.fx.getContext('2d');
  var actx = el.ambient.getContext('2d');
  var running = false;
  var frameN = 0;
  var lastNow = 0;
  var slowFrames = 0;

  function posterEnv(now) {
    var env = { px: ui.px, py: ui.py, selected: ui.selected };
    if (ui.splashOn) {
      var se = S.posterEnv(now - ui.splashStart);
      env.reveal = se.reveal;
      env.origin = se.origin;
      env.hideSubject = se.hideSubject;
    } else if (ui.swapStart) {
      var sp = (now - ui.swapStart) / 900;
      if (sp >= 1) { ui.swapStart = 0; } else {
        env.reveal = 0.3 + 0.7 * sp;
        env.origin = ui.swapOrigin;
      }
    }
    return env;
  }

  function loop() {
    if (!running) { return; }
    global.requestAnimationFrame(loop);
    var now = performance.now();
    var dt = lastNow ? now - lastNow : 16;
    lastNow = now;
    // 自适应：持续掉帧则降低像素密度
    if (dt > 40) { slowFrames += 1; } else if (slowFrames > 0) { slowFrames -= 0.25; }
    if (slowFrames > 30 && ui.dpr > 1.25) {
      slowFrames = 0;
      ui.dpr = Math.max(1.25, ui.dpr - 0.375);
      el.poster.width = Math.round(ui.rect.w * ui.dpr);
      el.poster.height = Math.round(ui.rect.h * ui.dpr);
    }
    frameN += 1;
    tickScrambles(now);
    ui.px += (ui.tx - ui.px) * 0.06;
    ui.py += (ui.ty - ui.py) * 0.06;
    ui.tx *= 0.985;
    ui.ty *= 0.985;

    var t = now / 1000;
    var k = el.poster.width / G.W;
    pctx.setTransform(k, 0, 0, k, 0, 0);
    Rn.drawPoster(pctx, state, t, posterEnv(now));

    if (frameN % 4 === 0) {
      actx.imageSmoothingEnabled = true;
      actx.drawImage(el.poster, 0, 0, el.ambient.width, el.ambient.height);
    }

    if (ui.splashOn) {
      var ms = now - ui.splashStart;
      fctx.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
      fctx.clearRect(0, 0, el.fx.width, el.fx.height);
      var alive = S.drawOverlay(fctx, el.fx.width / ui.dpr, el.fx.height / ui.dpr, ui.rect, state, ms, {});
      if (ms > S.T.revealStart + 300 && !doc.body.classList.contains('is-ready')) {
        doc.body.classList.add('is-ready');
      }
      if (!alive) { endSplash(); }
    }
  }

  function start() {
    if (running) { return; }
    running = true;
    lastNow = 0;
    global.requestAnimationFrame(loop);
  }
  function stop() { running = false; }

  // --------------------------------------------------------------------------
  // 开屏
  // --------------------------------------------------------------------------
  var hapticTimers = [];
  function playSplash() {
    closeSheet();
    ui.selected = -1;
    ui.splashOn = true;
    ui.splashStart = performance.now();
    el.fx.classList.add('is-live');
    el.fx.style.display = 'block';
    hapticTimers.forEach(clearTimeout);
    hapticTimers = [
      setTimeout(function () { X.vibrateShort('medium'); }, 260),
      setTimeout(function () { X.vibrateShort('light'); }, S.T.cutStart),
      setTimeout(function () { X.vibrateShort('light'); }, S.T.cutStart + S.T.cutLen * 4),
      setTimeout(function () { X.vibrateShort('heavy'); }, S.T.revealStart)
    ];
  }
  function endSplash() {
    ui.splashOn = false;
    hapticTimers.forEach(clearTimeout);
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, el.fx.width, el.fx.height);
    el.fx.classList.remove('is-live');
    el.fx.style.display = 'none';
    doc.body.classList.add('is-ready');
  }
  function skipSplash() {
    if (!ui.splashOn) { return; }
    var ms = performance.now() - ui.splashStart;
    if (ms < S.T.revealStart - 50) { ui.splashStart = performance.now() - (S.T.revealStart - 50); }
  }

  // --------------------------------------------------------------------------
  // 基因变化
  // --------------------------------------------------------------------------
  function swap(origin) {
    ui.swapStart = performance.now();
    ui.swapOrigin = origin || [540, 760];
    ui.selected = -1;
  }

  function setWorld(i, dir) {
    var n = G.WORLDS.length;
    i = ((i % n) + n) % n;
    ui.worldIdx = i;
    state = worldState(G.WORLDS[i], true);
    swap([dir < 0 ? 80 : 1000, 760]);
    syncConsole('all');
    X.vibrateShort('light');
    saveSoon();
    dismissHint();
  }

  function act(name) {
    var g = state.genes;
    if (name === 'layout') { state.genes = G.cycleLayout(g); }
    else if (name === 'palette') { state.genes = G.cyclePalette(g); }
    else if (name === 'finish') { state.genes = G.cycleFinish(g); }
    else if (name === 'deck') {
      var keep = state.slots;
      var deal = L.dealDeck(L.getNextDeckId(state.deckId), false);
      for (var i = 0; i < 10; i += 1) {
        if (keep[i].edited) { deal.slots[i].title = keep[i].title; deal.slots[i].note = keep[i].note; deal.slots[i].edited = true; }
        deal.slots[i].photo = keep[i].photo;
      }
      state.deckId = deal.deckId;
      state.slots = deal.slots;
      state.subtitle = deal.subtitle;
      state.signature = deal.signature;
    } else if (name === 'blind') {
      var roll = G.rollBlindBox(g);
      state.genes = roll.genes;
      state.seed = 1 + Math.floor(Math.random() * 9999);
      if (roll.world && !state.subjectEdited) { state.frameId = roll.world.frame; }
      var spin = doc.querySelector('.op-eq');
      spin.classList.remove('is-spin');
      void spin.offsetWidth;
      spin.classList.add('is-spin');
      setTimeout(function () { spin.classList.remove('is-spin'); }, 820);
      X.vibrateShort('medium');
      swap([540, 760]);
      syncConsole('all');
      saveSoon();
      return;
    }
    X.vibrateShort('light');
    swap(name === 'layout' ? [540, 760] : null);
    syncConsole(name);
    saveSoon();
  }

  // --------------------------------------------------------------------------
  // 照片
  // --------------------------------------------------------------------------
  var photoSeq = 0;
  function loadPhoto(file) {
    return new Promise(function (resolve) {
      if (!file) { resolve(null); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var maxSide = 1080;
        var s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        var c = U.makeCanvas(Math.max(1, Math.round(img.naturalWidth * s)), Math.max(1, Math.round(img.naturalHeight * s)));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        photoSeq += 1;
        resolve({ id: 'p' + photoSeq + '_' + Date.now(), img: c, panX: 0.5, panY: 0.5, zoom: 1 });
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }
  function setPhoto(i, photo) {
    var old = state.slots[i].photo;
    if (old) { Rn.forgetPhoto(old.id); }
    state.slots[i].photo = photo || null;
  }

  var pendingCell = -1;
  el.fileOne.addEventListener('change', function () {
    var f = el.fileOne.files && el.fileOne.files[0];
    el.fileOne.value = '';
    if (!f || pendingCell < 0) { return; }
    var idx = pendingCell;
    loadPhoto(f).then(function (p) {
      if (!p) { toast('这张照片读不出来，换一张试试'); return; }
      setPhoto(idx, p);
      X.vibrateShort('light');
      syncCellSheet();
    });
  });
  el.fileMany.addEventListener('change', function () {
    var files = Array.prototype.slice.call(el.fileMany.files || []);
    el.fileMany.value = '';
    if (!files.length) { return; }
    var n = G.resolve(state.genes).layout.count;
    var targets = [];
    for (var i = 0; i < n; i += 1) { if (!state.slots[i].photo) { targets.push(i); } }
    if (targets.length < files.length) {
      for (var j = 0; j < n && targets.length < files.length; j += 1) { if (targets.indexOf(j) < 0) { targets.push(j); } }
    }
    files = files.slice(0, targets.length);
    showBusy('入图中');
    var done = 0;
    Promise.all(files.map(function (f, k) {
      return loadPhoto(f).then(function (p) {
        done += 1;
        setBusy(done / files.length);
        if (p) { setPhoto(targets[k], p); }
      });
    })).then(function () {
      hideBusy();
      toast('已放入 ' + files.length + ' 张');
      X.vibrateShort('medium');
    });
  });

  // --------------------------------------------------------------------------
  // 便签
  // --------------------------------------------------------------------------
  function openSheet(node) {
    closeSheet(true);
    ui.sheet = node;
    el.scrim.hidden = false;
    node.hidden = false;
    void node.offsetWidth;
    node.classList.add('is-open');
  }
  function closeSheet(instant) {
    var node = ui.sheet;
    if (!node) { return; }
    ui.sheet = null;
    el.scrim.hidden = true;
    node.classList.remove('is-open');
    node.style.bottom = '';
    if (doc.activeElement && doc.activeElement.blur) { doc.activeElement.blur(); }
    if (node === el.sheetCell) { ui.selected = -1; }
    if (instant) { node.hidden = true; return; }
    setTimeout(function () { if (ui.sheet !== node) { node.hidden = true; } }, 560);
  }

  function syncCellSheet() {
    var i = ui.selected;
    if (i < 0) { return; }
    var R = G.resolve(state.genes);
    var sl = state.slots[i];
    el.cellNo.textContent = (i + 1 < 10 ? '0' : '') + (i + 1);
    if (doc.activeElement !== el.cellTitle) { el.cellTitle.value = sl.title || ''; }
    if (doc.activeElement !== el.cellNote) { el.cellNote.value = sl.note || ''; }
    var showNote = R.layout.id === 'ratio6' || R.layout.id === 'anatomy' || R.craft === 'polaroid';
    el.cellNoteRow.hidden = !showNote;
    el.cellPctRow.hidden = R.layout.id !== 'ratio6';
    el.cellPct.textContent = (sl.percent || 0) + '%';
    el.cellPhotoBtn.textContent = sl.photo ? '换一张' : '放入照片';
    el.cellClearBtn.hidden = !sl.photo;
    el.cellTip.hidden = !sl.photo;
  }
  function openCell(i) {
    ui.selected = i;
    syncCellSheet();
    openSheet(el.sheetCell);
    X.vibrateShort('light');
  }

  function buildFrames() {
    var html = '';
    for (var i = 0; i < L.TITLE_FRAMES.length; i += 1) {
      var f = L.TITLE_FRAMES[i];
      html += '<button class="frame-chip" type="button" data-frame="' + f.id + '"></button>';
    }
    el.frames.innerHTML = html;
  }
  function syncTitleSheet() {
    if (doc.activeElement !== el.titleSubject) { el.titleSubject.value = state.subject; }
    if (doc.activeElement !== el.titleSign) { el.titleSign.value = state.signature || ''; }
    el.signToggle.setAttribute('aria-pressed', state.showSignature ? 'true' : 'false');
    el.signToggle.textContent = state.showSignature ? '显示' : '隐藏';
    var chips = el.frames.children;
    for (var i = 0; i < chips.length; i += 1) {
      var f = L.TITLE_FRAMES[i];
      chips[i].textContent = (f.pre + (state.subject || '我') + f.post).replace(/\s+/g, ' ').trim();
      chips[i].classList.toggle('is-on', f.id === state.frameId);
    }
  }
  function openTitle() {
    syncTitleSheet();
    openSheet(el.sheetTitle);
    X.vibrateShort('light');
  }

  // 软键盘：把便签托在可视区底部
  function liftSheet() {
    var vv = global.visualViewport;
    if (!vv || !ui.sheet) { return; }
    var off = global.innerHeight - (vv.height + vv.offsetTop);
    ui.sheet.style.bottom = off > 40 ? off + 'px' : '';
  }
  if (global.visualViewport) {
    global.visualViewport.addEventListener('resize', liftSheet);
    global.visualViewport.addEventListener('scroll', liftSheet);
  }

  el.cellTitle.addEventListener('input', function () {
    var i = ui.selected;
    if (i < 0) { return; }
    state.slots[i].title = el.cellTitle.value.slice(0, 10);
    state.slots[i].edited = true;
    saveSoon();
  });
  el.cellNote.addEventListener('input', function () {
    var i = ui.selected;
    if (i < 0) { return; }
    state.slots[i].note = el.cellNote.value.slice(0, 16);
    state.slots[i].edited = true;
    saveSoon();
  });
  el.titleSubject.addEventListener('input', function () {
    var v = el.titleSubject.value.trim().slice(0, 8);
    state.subject = v || '我';
    state.subjectEdited = true;
    syncTitleSheet();
    syncConsole();
    saveSoon();
  });
  el.titleSign.addEventListener('input', function () {
    state.signature = el.titleSign.value.slice(0, 12);
    saveSoon();
  });
  [el.cellTitle, el.cellNote, el.titleSubject, el.titleSign].forEach(function (inp) {
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { inp.blur(); } });
    inp.addEventListener('focus', function () { setTimeout(liftSheet, 300); });
  });

  // --------------------------------------------------------------------------
  // 画布手势：轻点选格 / 拖动取景 / 横滑换世界 / 倾斜视差
  // --------------------------------------------------------------------------
  var touch = null;
  function toPoster(cx, cy) {
    var r = el.poster.getBoundingClientRect();
    return [(cx - r.left) / r.width * G.W, (cy - r.top) / r.height * G.H];
  }
  function pointerDown(cx, cy) {
    if (ui.splashOn) { skipSplash(); return; }
    var p = toPoster(cx, cy);
    var cell = Rn.hitTest(state, p[0], p[1]);
    var sl = cell >= 0 ? state.slots[cell] : null;
    var panTarget = cell >= 0 && cell === ui.selected && sl && sl.photo && !state.panoramic ? sl.photo : null;
    touch = { x0: cx, y0: cy, x: cx, y: cy, t0: performance.now(), pan: panTarget, px0: panTarget ? panTarget.panX : 0, py0: panTarget ? panTarget.panY : 0, moved: false };
  }
  function pointerMove(cx, cy) {
    if (!touch) { return; }
    touch.x = cx;
    touch.y = cy;
    var dx = cx - touch.x0;
    var dy = cy - touch.y0;
    if (Math.abs(dx) + Math.abs(dy) > 8) { touch.moved = true; }
    if (touch.pan) {
      var r = el.poster.getBoundingClientRect();
      touch.pan.panX = U.clamp(touch.px0 - dx / r.width * 2.2, 0, 1);
      touch.pan.panY = U.clamp(touch.py0 - dy / r.height * 2.2, 0, 1);
    } else {
      ui.tx = U.clamp(dx / 120, -1, 1);
      ui.ty = U.clamp(dy / 160, -1, 1);
    }
  }
  function pointerUp() {
    if (!touch) { return; }
    var tc = touch;
    touch = null;
    var dx = tc.x - tc.x0;
    var dy = tc.y - tc.y0;
    var dt = performance.now() - tc.t0;
    if (tc.pan) { return; }
    if (tc.moved && Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 700) {
      setWorld(ui.worldIdx + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
      return;
    }
    if (tc.moved) { return; }
    var p = toPoster(tc.x0, tc.y0);
    dismissHint();
    if (Rn.titleHit(state, p[0], p[1])) { closeSheet(true); openTitle(); return; }
    var cell = Rn.hitTest(state, p[0], p[1]);
    if (cell >= 0) {
      if (ui.selected === cell && ui.sheet === el.sheetCell) { return; }
      openCell(cell);
    } else {
      closeSheet();
    }
  }
  el.poster.addEventListener('touchstart', function (e) {
    var t = e.touches[0];
    pointerDown(t.clientX, t.clientY);
  }, { passive: true });
  el.poster.addEventListener('touchmove', function (e) {
    var t = e.touches[0];
    if (e.cancelable) { e.preventDefault(); }
    pointerMove(t.clientX, t.clientY);
  }, { passive: false });
  el.poster.addEventListener('touchend', function (e) {
    if (e.cancelable) { e.preventDefault(); }
    pointerUp();
  }, { passive: false });
  el.poster.addEventListener('mousedown', function (e) {
    pointerDown(e.clientX, e.clientY);
    function mm(ev) { pointerMove(ev.clientX, ev.clientY); }
    function mu() { doc.removeEventListener('mousemove', mm); doc.removeEventListener('mouseup', mu); pointerUp(); }
    doc.addEventListener('mousemove', mm);
    doc.addEventListener('mouseup', mu);
  });
  el.fx.addEventListener('touchstart', function () { skipSplash(); }, { passive: true });
  el.fx.addEventListener('mousedown', skipSplash);

  function dismissHint() {
    if (!ui.hintOn) { return; }
    ui.hintOn = false;
    el.hint.classList.remove('is-on');
  }

  // --------------------------------------------------------------------------
  // 出片
  // --------------------------------------------------------------------------
  function renderStill() {
    var c = U.makeCanvas(G.W, G.H);
    var ctx = c.getContext('2d');
    Rn.drawPoster(ctx, state, performance.now() / 1000, { still: true, selected: -1 });
    return c;
  }
  function noteTitle() {
    return ('「' + (state.subject || '我') + '」由什么构成').slice(0, 20);
  }
  function noteContent() {
    var R = G.resolve(state.genes);
    var n = R.layout.count;
    var words = [];
    for (var i = 0; i < n; i += 1) { words.push(state.slots[i].title); }
    return (state.subtitle || '') + '\n\n' + (state.subject || '我') + ' = ' + words.join(' + ') + '\n\n#由什么构成 #九宫格 #我的构成';
  }

  function showBusy(text) { ui.busy = true; el.busyT.textContent = text; el.busyBar.style.width = '0%'; el.busy.hidden = false; }
  function setBusy(p) { el.busyBar.style.width = Math.round(p * 100) + '%'; }
  function hideBusy() { ui.busy = false; el.busy.hidden = true; }

  var toastTimer = 0;
  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2200);
  }

  function failText(res) {
    if (res && res.reason === 'unavailable') { return '请在小红书 App 内使用这一步'; }
    return '没有成功，稍后再试一次';
  }

  async function outStatic() {
    showBusy('显影中');
    setBusy(0.4);
    await nextFrame();
    var uri = renderStill().toDataURL('image/jpeg', 0.93);
    setBusy(1);
    var res = await X.postPhotoNote({ title: noteTitle(), content: noteContent(), imageDataUris: [uri] });
    hideBusy();
    if (!res.ok) { toast(failText(res)); }
  }

  async function outLive() {
    showBusy('录制实况');
    stop();
    var video = null;
    try {
      if (S.canRecordLive()) {
        video = await S.recordLive(state, setBusy);
      }
    } catch (e) { video = null; }
    start();
    var still = renderStill().toDataURL('image/jpeg', 0.93);
    if (video) {
      var res = await X.postLivePhotoNote({ title: noteTitle(), content: noteContent(), coverDataUri: still, videoDataUri: video });
      hideBusy();
      if (res.ok) { return; }
      if (res.reason === 'unavailable') { toast(failText(res)); return; }
    }
    // 回退：悬念封面 + 揭晓海报 两图叙事
    setBusy(1);
    var cover = S.renderCover(state, 1080, 1440).toDataURL('image/jpeg', 0.92);
    var res2 = await X.postPhotoNote({ title: noteTitle(), content: noteContent(), imageDataUris: [cover, still] });
    hideBusy();
    if (!res2.ok) { toast(failText(res2)); } else if (!video) { toast('当前设备暂不支持实况，已改为两图揭晓'); }
  }

  async function outAlbum() {
    showBusy('显影中');
    await nextFrame();
    var uri = renderStill().toDataURL('image/jpeg', 0.95);
    setBusy(1);
    var res = await X.saveImageToAlbum(uri);
    hideBusy();
    toast(res.ok ? '已存入相册' : failText(res));
  }

  async function outComment() {
    showBusy('显影中');
    await nextFrame();
    var c = renderStill();
    var small = U.makeCanvas(720, 960);
    small.getContext('2d').drawImage(c, 0, 0, 720, 960);
    var uri = small.toDataURL('image/jpeg', 0.9);
    setBusy(1);
    var snap = serialize();
    var res = await X.postToComment({ content: '我的「' + (state.subject || '我') + '」由这些构成，点开做你的同款', imageDataUri: uri, snapshot: snap });
    hideBusy();
    if (!res.ok) { toast(failText(res)); }
  }

  function nextFrame() { return new Promise(function (r) { global.requestAnimationFrame(function () { r(); }); }); }

  // --------------------------------------------------------------------------
  // 事件委托
  // --------------------------------------------------------------------------
  doc.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== doc.body && !(t.getAttribute && (t.getAttribute('data-act') || t.getAttribute('data-world') || t.getAttribute('data-frame')))) { t = t.parentNode; }
    if (!t || t === doc.body || ui.busy) { return; }
    if (t.getAttribute('data-world')) { setWorld(parseInt(t.getAttribute('data-world'), 10), 1); return; }
    if (t.getAttribute('data-frame')) {
      state.frameId = t.getAttribute('data-frame');
      syncTitleSheet();
      X.vibrateShort('light');
      saveSoon();
      return;
    }
    var a = t.getAttribute('data-act');
    dismissHint();
    switch (a) {
      case 'layout': case 'palette': case 'finish': case 'deck': case 'blind':
        act(a); break;
      case 'subject': openTitle(); break;
      case 'batch': el.fileMany.click(); break;
      case 'panoramic':
        state.panoramic = !state.panoramic;
        toast(state.panoramic ? '一张照片穿过所有格子' : '每格各自成画');
        syncConsole(); X.vibrateShort('light'); break;
      case 'double':
        state.doubleExp = !state.doubleExp;
        toast(state.doubleExp ? '照片与底景叠影' : '叠影已关');
        syncConsole(); X.vibrateShort('light'); break;
      case 'filter':
        state.filter = (state.filter + 1) % 3;
        toast(['原色', '融色 · 与底色同温', '套色 · 版画双色调'][state.filter]);
        syncConsole(); X.vibrateShort('light'); saveSoon(); break;
      case 'replay': playSplash(); break;
      case 'export':
        el.seal.classList.remove('is-stamp'); void el.seal.offsetWidth; el.seal.classList.add('is-stamp');
        X.vibrateShort('medium');
        setTimeout(function () { openSheet(el.sheetExport); }, 220);
        break;
      case 'close': closeSheet(); break;
      case 'cell-photo': pendingCell = ui.selected; el.fileOne.click(); break;
      case 'cell-clear': if (ui.selected >= 0) { setPhoto(ui.selected, null); syncCellSheet(); } break;
      case 'cell-reroll':
        if (ui.selected >= 0) {
          var item = L.rollSingleItem(state.deckId, state.slots.map(function (s) { return s.title; }));
          state.slots[ui.selected].title = item.title;
          state.slots[ui.selected].note = item.note;
          state.slots[ui.selected].edited = true;
          syncCellSheet(); X.vibrateShort('light'); saveSoon();
        }
        break;
      case 'pct-': case 'pct+':
        if (ui.selected >= 0) {
          var sl = state.slots[ui.selected];
          sl.percent = U.clamp((sl.percent || 0) + (a === 'pct+' ? 1 : -1), 1, 99);
          syncCellSheet(); saveSoon();
        }
        break;
      case 'subject-dice':
        var s = L.pickRandomSubject(state.subject);
        state.subject = s.text; state.subjectEdited = true;
        syncTitleSheet(); syncConsole('subject'); X.vibrateShort('light'); saveSoon(); break;
      case 'sign-toggle':
        state.showSignature = !state.showSignature; syncTitleSheet(); saveSoon(); break;
      case 'out-live': closeSheet(); outLive(); break;
      case 'out-note': closeSheet(); outStatic(); break;
      case 'out-album': closeSheet(); outAlbum(); break;
      case 'out-comment': closeSheet(); outComment(); break;
      default: break;
    }
  });
  el.scrim.addEventListener('click', function () { closeSheet(); });

  // 陀螺仪：角速度积分为视差偏移
  function startTilt() {
    X.startGyroscope(function (res) {
      ui.tx = U.clamp(ui.tx + res.y * 0.04, -1, 1);
      ui.ty = U.clamp(ui.ty + res.x * 0.04, -1, 1);
    });
  }

  doc.addEventListener('visibilitychange', function () {
    if (doc.hidden) { stop(); X.stopGyroscope(); } else { start(); startTilt(); }
  });
  global.addEventListener('resize', function () { layout(); });

  // --------------------------------------------------------------------------
  // 启动
  // --------------------------------------------------------------------------
  function loadFonts() {
    if (!doc.fonts || !doc.fonts.load) { return Promise.resolve(); }
    var list = [
      '900 40px CSong', '40px CBrush', '40px CHand', 'italic 500 40px CBodoni'
    ];
    var all = Promise.all(list.map(function (f) { return doc.fonts.load(f, '我构成').catch(function () { return null; }); }));
    var timeout = new Promise(function (r) { setTimeout(r, 1800); });
    return Promise.race([all, timeout]);
  }

  async function boot() {
    var snap = null;
    var draft = null;
    try { snap = await X.getIncomingSnapshot(); } catch (e) { snap = null; }
    if (snap) { state = hydrate(snap); }
    if (!state) {
      try { draft = await X.loadDraft(DRAFT_KEY); } catch (e2) { draft = null; }
      state = hydrate(draft);
    }
    if (!state) { state = worldState(G.WORLDS[0], false); }
    try {
      var info = await X.getSafeTopClearance();
      if (info) { safe.top = info.top; safe.bottom = info.bottom; }
    } catch (e3) { /* 浏览器预览 */ }
    if (!safe.top) { safe.top = 44; }
    makeGrainUri();
    buildTicks();
    buildFrames();
    syncConsole();
    layout();
    await loadFonts();
    doc.body.classList.remove('is-booting');
    el.hint.classList.add('is-on');
    playSplash();
    start();
    startTilt();
    if (snap) { setTimeout(function () { toast('已载入同款配方，换上你的照片吧'); }, S.T.total + 200); }
  }

  global.Constitute.app = {
    getState: function () { return state; },
    setWorld: function (i) { setWorld(i, 1); ui.swapStart = 0; },
    setGenes: function (g) { state.genes = G.harmonize(g); syncConsole(); },
    skip: function () { if (ui.splashOn) { endSplash(); } },
    open: function (what, i) { if (what === 'cell') { openCell(i || 0); } else if (what === 'title') { openTitle(); } else if (what === 'export') { openSheet(el.sheetExport); } },
    seek: function (ms) { ui.splashOn = true; el.fx.style.display = 'block'; ui.splashStart = performance.now() - ms; }
  };

  boot();
}(window));

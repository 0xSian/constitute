/* ============================================================================
 * 04-render.js — 海报渲染引擎（实时 / 开屏 / 1080×1440 导出 共用一条管线）
 * 所有绘制都在 1080 × 1440 虚拟坐标内完成，调用方负责缩放。ES2017 / Canvas 2D。
 * ============================================================================ */
(function (global) {
  'use strict';

  var C = global.Constitute;
  var G = C.genes;
  var W = G.W;
  var H = G.H;
  var TAU = Math.PI * 2;

  // --------------------------------------------------------------------------
  // 0. 工具
  // --------------------------------------------------------------------------
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutExpo(t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }
  function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOutBack(t) { var c1 = 1.5; var c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

  function hash(n) {
    var x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }
  function srand(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var rgbCache = {};
  function rgb(hex) {
    if (rgbCache[hex]) { return rgbCache[hex]; }
    var h = hex.replace('#', '');
    if (h.length === 3) { h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; }
    var n = parseInt(h, 16);
    var out = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache[hex] = out;
    return out;
  }
  function rgba(hex, a) {
    if (hex.charAt(0) !== '#') { return hex; }
    var c = rgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function mix(a, b, t, alpha) {
    var x = rgb(a);
    var y = rgb(b);
    var r = Math.round(lerp(x[0], y[0], t));
    var g = Math.round(lerp(x[1], y[1], t));
    var bl = Math.round(lerp(x[2], y[2], t));
    return 'rgba(' + r + ',' + g + ',' + bl + ',' + (alpha === undefined ? 1 : alpha) + ')';
  }

  function chars(str) { return Array.from ? Array.from(String(str)) : String(str).split(''); }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  var FONT = {
    song: '"CSong", "Noto Serif SC", "Noto Serif CJK SC", "Songti SC", "STSong", "SimSun", serif',
    brush: '"CBrush", "CSong", "STXingkai", "Kaiti SC", "KaiTi", serif',
    hand: '"CHand", "CSong", "Kaiti SC", "KaiTi", serif',
    latin: '"CBodoni", "Bodoni 72", "Didot", "Times New Roman", serif',
    sans: '-apple-system, "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif'
  };
  function font(kind, size, weight) {
    return (weight ? weight + ' ' : '') + Math.round(size) + 'px ' + FONT[kind];
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  // 当前上下文的缩放倍数（shadowBlur 不随 transform 缩放，需手动换算）
  function ctxScale(ctx) {
    if (typeof ctx.getTransform === 'function') {
      var m = ctx.getTransform();
      return Math.sqrt(m.a * m.a + m.b * m.b) || 1;
    }
    return ctx.__scale || 1;
  }

  // --------------------------------------------------------------------------
  // 1. 一次性生成的纹理：胶片颗粒 / 柔影 / 光斑
  // --------------------------------------------------------------------------
  var grainTile = null;
  function getGrain() {
    if (grainTile) { return grainTile; }
    var s = 196;
    grainTile = makeCanvas(s, s);
    var g = grainTile.getContext('2d');
    var img = g.createImageData(s, s);
    var r = srand(77);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = Math.floor(r() * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = Math.floor(r() * 90 + 30);
    }
    g.putImageData(img, 0, 0);
    return grainTile;
  }

  var shadowSprite = null;
  function getShadow() {
    if (shadowSprite) { return shadowSprite; }
    var s = 96;
    shadowSprite = makeCanvas(s, s);
    var g = shadowSprite.getContext('2d');
    var grd = g.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)');
    grd.addColorStop(0.55, 'rgba(0,0,0,0.28)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    return shadowSprite;
  }
  // 拉伸柔影：比 shadowBlur 便宜一个数量级，且实时/导出完全一致
  function drawSoftShadow(ctx, x, y, w, h, spread, alpha, dy) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(getShadow(), x - spread, y - spread + (dy || 0), w + spread * 2, h + spread * 2);
    ctx.restore();
  }

  var dotSprites = {};
  function getDot(color) {
    if (dotSprites[color]) { return dotSprites[color]; }
    var s = 64;
    var c = makeCanvas(s, s);
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, rgba(color, 1));
    grd.addColorStop(0.35, rgba(color, 0.45));
    grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    dotSprites[color] = c;
    return c;
  }

  // 低分辨率柔焦层：在 1/4 尺寸绘制后放大，天然得到无成本的大半径模糊
  var SOFT_K = 0.25;
  var softLayer = makeCanvas(W * SOFT_K, H * SOFT_K);
  var softCtx = softLayer.getContext('2d');
  var fxLayer = makeCanvas(W * SOFT_K, H * SOFT_K);
  var fxCtx = fxLayer.getContext('2d');

  // --------------------------------------------------------------------------
  // 2. 文字排版：缓存折行 / 字距 / 竖排
  // --------------------------------------------------------------------------
  var wrapCache = {};
  var wrapCacheSize = 0;
  function wrapText(ctx, text, maxW, maxLines) {
    var key = ctx.font + '|' + maxW + '|' + maxLines + '|' + text;
    if (wrapCache[key]) { return wrapCache[key]; }
    var cs = chars(text);
    var lines = [];
    var cur = '';
    for (var i = 0; i < cs.length; i += 1) {
      var test = cur + cs[i];
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = cs[i];
        if (lines.length === maxLines) { break; }
      } else {
        cur = test;
      }
    }
    if (lines.length < maxLines && cur) { lines.push(cur); }
    if (lines.length === maxLines && lines.join('').length < cs.length) {
      var last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxW) { last = last.slice(0, -1); }
      lines[maxLines - 1] = last + '…';
    }
    if (wrapCacheSize > 600) { wrapCache = {}; wrapCacheSize = 0; }
    wrapCache[key] = lines;
    wrapCacheSize += 1;
    return lines;
  }

  function fitFont(ctx, kind, text, maxW, size, minSize, weight) {
    var s = size;
    ctx.font = font(kind, s, weight);
    while (s > minSize && ctx.measureText(text).width > maxW) {
      s -= 2;
      ctx.font = font(kind, s, weight);
    }
    return s;
  }

  function spacedWidth(ctx, text, spacing) {
    var cs = chars(text);
    var w = 0;
    for (var i = 0; i < cs.length; i += 1) { w += ctx.measureText(cs[i]).width; }
    return w + spacing * Math.max(0, cs.length - 1);
  }
  function drawSpaced(ctx, text, x, y, spacing, align, stroke) {
    var cs = chars(text);
    var total = spacedWidth(ctx, text, spacing);
    var cx = align === 'center' ? x - total / 2 : (align === 'right' ? x - total : x);
    var prev = ctx.textAlign;
    ctx.textAlign = 'left';
    for (var i = 0; i < cs.length; i += 1) {
      if (stroke) { ctx.strokeText(cs[i], cx, y); } else { ctx.fillText(cs[i], cx, y); }
      cx += ctx.measureText(cs[i]).width + spacing;
    }
    ctx.textAlign = prev;
    return total;
  }
  function drawVertical(ctx, text, x, y, step, reveal) {
    var cs = chars(text);
    var n = reveal === undefined ? cs.length : Math.ceil(cs.length * reveal);
    var prev = ctx.textAlign;
    ctx.textAlign = 'center';
    for (var i = 0; i < n; i += 1) { ctx.fillText(cs[i], x, y + i * step); }
    ctx.textAlign = prev;
  }
  function typed(text, p) {
    if (p >= 1) { return text; }
    var cs = chars(text);
    return cs.slice(0, Math.ceil(cs.length * clamp(p, 0, 1))).join('');
  }

  // --------------------------------------------------------------------------
  // 3. 照片：等比铺满 + 拖动取景 + 三档融色（结果缓存，零逐帧滤镜）
  // --------------------------------------------------------------------------
  var gradeCache = {};
  function gradedPhoto(photo, pal, level) {
    if (!photo || !photo.img) { return null; }
    if (level === 0) { return photo.img; }
    var key = photo.id + '|' + pal.id + '|' + level;
    var hit = gradeCache[photo.id];
    if (hit && hit.key === key) { return hit.canvas; }
    var src = photo.img;
    var c = makeCanvas(src.width, src.height);
    var g = c.getContext('2d');
    var w = c.width;
    var h = c.height;
    if (level === 1) {
      // 柔光氛围：抬暗部、压高光、染一层底色温度
      g.drawImage(src, 0, 0);
      g.globalCompositeOperation = 'soft-light';
      g.fillStyle = rgba(pal.accent, 0.55);
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'screen';
      g.fillStyle = rgba(pal.shade, 0.22);
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'multiply';
      var vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
      vg.addColorStop(0, 'rgba(255,255,255,1)');
      vg.addColorStop(1, mix(pal.light, pal.shade, 0.35));
      g.fillStyle = vg;
      g.fillRect(0, 0, w, h);
    } else {
      // 艺术版画套色：双色调 + 轻微错版
      g.fillStyle = pal.shade;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'luminosity';
      g.drawImage(src, 0, 0);
      g.globalCompositeOperation = 'screen';
      g.fillStyle = rgba(pal.dark ? pal.accent : pal.accent2, 0.5);
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = rgba(pal.light, 1);
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = 0.35;
      g.drawImage(src, Math.round(w * 0.006), 0);
    }
    gradeCache[photo.id] = { key: key, canvas: c };
    return c;
  }
  function forgetPhoto(id) { delete gradeCache[id]; }

  function drawCover(ctx, img, x, y, w, h, panX, panY, zoom) {
    var iw = img.width;
    var ih = img.height;
    var s = Math.max(w / iw, h / ih) * (zoom || 1);
    var sw = Math.min(iw, w / s);
    var sh = Math.min(ih, h / s);
    var sx = (iw - sw) * clamp(panX === undefined ? 0.5 : panX, 0, 1);
    var sy = (ih - sh) * clamp(panY === undefined ? 0.5 : panY, 0, 1);
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  // 一图穿全格：按全部格子外接框铺满，再取当前格子的局部
  function drawPanoramic(ctx, img, union, slot, x, y, w, h, photo) {
    var iw = img.width;
    var ih = img.height;
    var s = Math.max(union.w / iw, union.h / ih) * (photo.zoom || 1);
    var vw = union.w / s;
    var vh = union.h / s;
    var ox = (iw - vw) * clamp(photo.panX, 0, 1);
    var oy = (ih - vh) * clamp(photo.panY, 0, 1);
    var sx = ox + (slot.x - union.x) / s;
    var sy = oy + (slot.y - union.y) / s;
    var sw = slot.w / s;
    var sh = slot.h / s;
    if (sw <= 0 || sh <= 0) { return; }
    ctx.drawImage(img, clamp(sx, 0, iw - 1), clamp(sy, 0, ih - 1), Math.min(sw, iw), Math.min(sh, ih), x, y, w, h);
  }

  function unionOf(slots, n) {
    var x0 = 1e9; var y0 = 1e9; var x1 = -1e9; var y1 = -1e9;
    for (var i = 0; i < n; i += 1) {
      var s = slots[i];
      x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y);
      x1 = Math.max(x1, s.x + s.w); y1 = Math.max(y1, s.y + s.h);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // --------------------------------------------------------------------------
  // 4. 底景（Layer 1）：柔焦层 + 清晰细节
  // --------------------------------------------------------------------------
  function beat(t) {
    var period = 60 / 65;
    var p = (t % period) / period;
    return Math.exp(-Math.pow(p / 0.055, 2)) + 0.62 * Math.exp(-Math.pow((p - 0.19) / 0.06, 2)) + Math.exp(-Math.pow((p - 1) / 0.055, 2));
  }

  var heartPts = null;
  function heartPoints() {
    if (heartPts) { return heartPts; }
    heartPts = [];
    for (var i = 0; i <= 160; i += 1) {
      var a = i / 160 * TAU;
      var x = 16 * Math.pow(Math.sin(a), 3);
      var y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
      heartPts.push([x / 17, y / 17]);
    }
    return heartPts;
  }
  function heartPath(ctx, cx, cy, s) {
    var pts = heartPoints();
    ctx.beginPath();
    for (var i = 0; i < pts.length; i += 1) {
      var x = cx + pts[i][0] * s;
      var y = cy + pts[i][1] * s;
      if (i === 0) { ctx.moveTo(x, y); } else { ctx.lineTo(x, y); }
    }
    ctx.closePath();
  }

  // 预生成云团（每朵由若干柔球组成）
  var CLOUDS = (function () {
    var r = srand(2026);
    var out = [];
    for (var i = 0; i < 9; i += 1) {
      var puffs = [];
      var n = 7 + Math.floor(r() * 6);
      var cw = 160 + r() * 260;
      for (var k = 0; k < n; k += 1) {
        puffs.push({ dx: (r() - 0.5) * cw, dy: (r() - 0.5) * cw * 0.28 - k * 1.5, r: cw * (0.18 + r() * 0.2) });
      }
      out.push({ x: r() * (W + 600) - 300, y: 120 + r() * 1150, speed: 6 + r() * 14, puffs: puffs, scale: 0.7 + r() * 0.7 });
    }
    return out;
  }());

  function drawSoftBackground(R, t, px, py) {
    var pal = R.palette;
    var g = softCtx;
    var k = SOFT_K;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    var b = pal.bg;
    var ox = px * 24;
    var oy = py * 24;

    if (pal.kind === 'silk') {
      var base = g.createLinearGradient(0, 0, W, H);
      base.addColorStop(0, b[0]);
      base.addColorStop(0.55, b[1]);
      base.addColorStop(1, b[0]);
      g.fillStyle = base;
      g.fillRect(0, 0, W, H);
      // 丝绸褶皱：六条宽幅流动缎带，横截面明暗模拟高光折痕
      for (var s = 0; s < 6; s += 1) {
        var y0 = -100 + s * 300 + Math.sin(t * 0.18 + s) * 40 + oy;
        var amp = 120 + s * 18;
        var thick = 260 + (s % 3) * 70;
        var ph = t * (0.16 + s * 0.02) + s * 1.7;
        g.beginPath();
        for (var x = -60; x <= W + 60; x += 60) {
          var yy = y0 + Math.sin(x * 0.0042 + ph) * amp + Math.sin(x * 0.011 - ph * 0.7) * 26;
          if (x === -60) { g.moveTo(x + ox, yy); } else { g.lineTo(x + ox, yy); }
        }
        for (var x2 = W + 60; x2 >= -60; x2 -= 60) {
          var yb = y0 + thick + Math.sin(x2 * 0.0042 + ph + 0.6) * amp * 0.92 + Math.sin(x2 * 0.009 + ph) * 30;
          g.lineTo(x2 + ox, yb);
        }
        g.closePath();
        var lg = g.createLinearGradient(0, y0 - amp, 0, y0 + thick + amp);
        lg.addColorStop(0, rgba(b[0], 0));
        lg.addColorStop(0.42, rgba(b[2], 0.55));
        lg.addColorStop(0.52, rgba(b[3], 0.78));
        lg.addColorStop(0.62, rgba(b[2], 0.45));
        lg.addColorStop(1, rgba(b[0], 0));
        g.fillStyle = lg;
        g.globalAlpha = s % 2 ? 0.55 : 0.8;
        g.fill();
      }
      g.globalAlpha = 1;
    } else if (pal.kind === 'cloud') {
      var sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, b[0]);
      sky.addColorStop(0.5, b[1]);
      sky.addColorStop(0.85, b[2]);
      sky.addColorStop(1, b[3]);
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
      var sun = g.createRadialGradient(820 + ox, 180 + oy, 10, 820 + ox, 180 + oy, 620);
      sun.addColorStop(0, 'rgba(255,255,250,0.85)');
      sun.addColorStop(0.3, rgba(pal.accent2, 0.22));
      sun.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sun;
      g.fillRect(0, 0, W, H);
      for (var ci = 0; ci < CLOUDS.length; ci += 1) {
        var cl = CLOUDS[ci];
        var cxp = ((cl.x + t * cl.speed) % (W + 700)) - 350 + ox * 1.6;
        var cyp = cl.y + oy * 1.6;
        for (var pi = 0; pi < cl.puffs.length; pi += 1) {
          var pf = cl.puffs[pi];
          var r0 = pf.r * cl.scale;
          var shade = g.createRadialGradient(cxp + pf.dx, cyp + pf.dy + r0 * 0.35, 0, cxp + pf.dx, cyp + pf.dy + r0 * 0.35, r0);
          shade.addColorStop(0, rgba(pal.shade, 0.10));
          shade.addColorStop(1, rgba(pal.shade, 0));
          g.fillStyle = shade;
          g.fillRect(cxp + pf.dx - r0, cyp + pf.dy - r0 * 0.65, r0 * 2, r0 * 2);
        }
        for (var pj = 0; pj < cl.puffs.length; pj += 1) {
          var pf2 = cl.puffs[pj];
          var r1 = pf2.r * cl.scale;
          var puff = g.createRadialGradient(cxp + pf2.dx, cyp + pf2.dy, 0, cxp + pf2.dx, cyp + pf2.dy, r1);
          puff.addColorStop(0, 'rgba(255,255,255,0.95)');
          puff.addColorStop(0.55, 'rgba(255,255,255,0.55)');
          puff.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = puff;
          g.fillRect(cxp + pf2.dx - r1, cyp + pf2.dy - r1, r1 * 2, r1 * 2);
        }
      }
    } else if (pal.kind === 'mist') {
      g.fillStyle = b[1];
      g.fillRect(0, 0, W, H);
      var blobs = [
        [b[0], 0.25, 0.22, 640, 0.11, 0.0],
        [b[2], 0.82, 0.30, 600, 0.09, 1.3],
        [b[3], 0.70, 0.86, 700, 0.07, 2.4],
        [pal.tones[0], 0.15, 0.78, 560, 0.10, 3.6],
        [b[0], 0.55, 0.55, 420, 0.13, 4.2]
      ];
      for (var bi = 0; bi < blobs.length; bi += 1) {
        var bl = blobs[bi];
        var bx = bl[1] * W + Math.sin(t * bl[4] + bl[5]) * 140 + ox;
        var by = bl[2] * H + Math.cos(t * bl[4] * 1.3 + bl[5]) * 120 + oy;
        var rg = g.createRadialGradient(bx, by, 0, bx, by, bl[3]);
        rg.addColorStop(0, rgba(bl[0], 0.95));
        rg.addColorStop(1, rgba(bl[0], 0));
        g.fillStyle = rg;
        g.fillRect(0, 0, W, H);
      }
    } else if (pal.kind === 'pulse') {
      g.fillStyle = b[0];
      g.fillRect(0, 0, W, H);
      var bt = beat(t);
      var hg = g.createRadialGradient(540 + ox, 780 + oy, 40, 540 + ox, 780 + oy, 760);
      hg.addColorStop(0, rgba(b[2], 0.55 + bt * 0.25));
      hg.addColorStop(0.45, rgba(b[1], 0.65));
      hg.addColorStop(1, rgba(b[0], 0));
      g.fillStyle = hg;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 0.35 + bt * 0.45;
      g.fillStyle = rgba(b[3], 0.55);
      heartPath(g, 540 + ox, 800 + oy, 260 * (1 + bt * 0.05));
      g.fill();
      g.globalAlpha = 1;
    } else if (pal.kind === 'nebula') {
      g.fillStyle = b[0];
      g.fillRect(0, 0, W, H);
      var nb = [[b[2], 0.2, 0.25, 620], [b[1], 0.85, 0.5, 700], [b[2], 0.55, 0.92, 640], [pal.accent2, 0.9, 0.12, 300]];
      for (var ni = 0; ni < nb.length; ni += 1) {
        var n0 = nb[ni];
        var nx = n0[1] * W + Math.sin(t * 0.07 + ni * 2) * 90 + ox;
        var ny = n0[2] * H + Math.cos(t * 0.06 + ni) * 70 + oy;
        var ng = g.createRadialGradient(nx, ny, 0, nx, ny, n0[3]);
        ng.addColorStop(0, rgba(n0[0], ni === 3 ? 0.18 : 0.6));
        ng.addColorStop(1, rgba(n0[0], 0));
        g.fillStyle = ng;
        g.fillRect(0, 0, W, H);
      }
    } else if (pal.kind === 'archive') {
      g.fillStyle = b[0];
      g.fillRect(0, 0, W, H);
      var ag = g.createRadialGradient(80 + ox, 1380 + oy, 0, 80 + ox, 1380 + oy, 1200);
      ag.addColorStop(0, rgba(b[2], 0.95));
      ag.addColorStop(0.5, rgba(b[2], 0.35));
      ag.addColorStop(1, rgba(b[1], 0));
      g.fillStyle = ag;
      g.fillRect(0, 0, W, H);
      var ag2 = g.createRadialGradient(1000, 80, 0, 1000, 80, 520);
      ag2.addColorStop(0, rgba(b[3], 0.22));
      ag2.addColorStop(1, rgba(b[3], 0));
      g.fillStyle = ag2;
      g.fillRect(0, 0, W, H);
    } else if (pal.kind === 'gallery') {
      var gg = g.createLinearGradient(0, 0, 0, H);
      gg.addColorStop(0, b[0]);
      gg.addColorStop(1, b[1]);
      g.fillStyle = gg;
      g.fillRect(0, 0, W, H);
      var lg2 = g.createRadialGradient(540, 760, 100, 540, 760, 640);
      lg2.addColorStop(0, rgba(b[3], 0.35));
      lg2.addColorStop(1, rgba(b[3], 0));
      g.fillStyle = lg2;
      g.fillRect(0, 0, W, H);
    } else if (pal.kind === 'paper' || pal.kind === 'xuan') {
      g.fillStyle = b[0];
      g.fillRect(0, 0, W, H);
      var pv = g.createRadialGradient(540, 700, 300, 540, 720, 1050);
      pv.addColorStop(0, rgba(b[0], 0));
      pv.addColorStop(1, rgba(b[3], 0.55));
      g.fillStyle = pv;
      g.fillRect(0, 0, W, H);
      if (pal.kind === 'xuan') {
        // 远山水墨：三层山影，越远越淡
        for (var m = 0; m < 3; m += 1) {
          g.beginPath();
          var base2 = 1130 + m * 95;
          g.moveTo(0, H);
          for (var mx = 0; mx <= W; mx += 40) {
            var my = base2 - (Math.sin(mx * 0.006 + m * 2.1) * 90 + Math.sin(mx * 0.017 + m) * 36 + 60) * (1 - m * 0.18);
            g.lineTo(mx + ox * (0.4 + m * 0.3), my);
          }
          g.lineTo(W, H);
          g.closePath();
          var mg = g.createLinearGradient(0, base2 - 160, 0, H);
          mg.addColorStop(0, rgba(m === 2 ? b[3] : b[2], 0.55 - m * 0.06));
          mg.addColorStop(1, rgba(b[0], 0));
          g.fillStyle = mg;
          g.fill();
        }
      }
    }
  }

  // 清晰细节：稿纸横线、星点、网格、心跳图腾等（直接画在主画布）
  var STARS = (function () {
    var r = srand(9);
    var out = [];
    for (var i = 0; i < 90; i += 1) { out.push({ x: r() * W, y: r() * H, s: r() * 2.4 + 0.6, ph: r() * TAU, sp: 0.6 + r() * 2.2 }); }
    return out;
  }());
  var FIBERS = (function () {
    var r = srand(31);
    var out = [];
    for (var i = 0; i < 70; i += 1) { out.push({ x: r() * W, y: r() * H, a: r() * TAU, l: 14 + r() * 60, c: r() }); }
    return out;
  }());

  function drawCrispBackground(ctx, R, t, px, py) {
    var pal = R.palette;
    var ox = px * 12;
    var oy = py * 12;
    if (pal.kind === 'paper') {
      ctx.save();
      ctx.strokeStyle = rgba(pal.accent2, 0.16);
      ctx.lineWidth = 2;
      for (var y = 128; y < H; y += 54) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(W, y + 0.5);
        ctx.stroke();
      }
      ctx.strokeStyle = rgba(pal.accent, 0.35);
      ctx.beginPath();
      ctx.moveTo(62, 0);
      ctx.lineTo(62, H);
      ctx.moveTo(68, 0);
      ctx.lineTo(68, H);
      ctx.stroke();
      ctx.restore();
    }
    if (pal.kind === 'paper' || pal.kind === 'xuan') {
      ctx.save();
      ctx.strokeStyle = rgba(pal.shade, 0.08);
      ctx.lineWidth = 1.4;
      for (var f = 0; f < FIBERS.length; f += 1) {
        var fb = FIBERS[f];
        ctx.beginPath();
        ctx.moveTo(fb.x, fb.y);
        ctx.quadraticCurveTo(fb.x + Math.cos(fb.a) * fb.l * 0.5 + 6, fb.y + Math.sin(fb.a) * fb.l * 0.5 - 6, fb.x + Math.cos(fb.a) * fb.l, fb.y + Math.sin(fb.a) * fb.l);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (pal.kind === 'nebula' || pal.kind === 'silk' || pal.kind === 'pulse') {
      ctx.save();
      var count = pal.kind === 'nebula' ? STARS.length : 34;
      for (var i = 0; i < count; i += 1) {
        var st = STARS[i];
        var tw = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * st.sp + st.ph), 3);
        ctx.globalAlpha = tw * (pal.kind === 'nebula' ? 0.95 : 0.5);
        ctx.fillStyle = i % 9 === 0 ? pal.accent2 : '#ffffff';
        ctx.beginPath();
        ctx.arc(st.x + ox * st.s, st.y + oy * st.s, st.s, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    if (pal.kind === 'archive') {
      ctx.save();
      ctx.strokeStyle = rgba(pal.accent, 0.13);
      ctx.lineWidth = 1;
      for (var gx = 54; gx < W; gx += 54) {
        ctx.beginPath(); ctx.moveTo(gx + 0.5, 0); ctx.lineTo(gx + 0.5, H); ctx.stroke();
      }
      for (var gy = 54; gy < H; gy += 54) {
        ctx.beginPath(); ctx.moveTo(0, gy + 0.5); ctx.lineTo(W, gy + 0.5); ctx.stroke();
      }
      // 扫描光带
      var sy = ((t * 120) % (H + 400)) - 200;
      var sg = ctx.createLinearGradient(0, sy - 120, 0, sy + 120);
      sg.addColorStop(0, rgba(pal.accent, 0));
      sg.addColorStop(0.5, rgba(pal.accent, 0.10));
      sg.addColorStop(1, rgba(pal.accent, 0));
      ctx.fillStyle = sg;
      ctx.fillRect(0, sy - 120, W, 240);
      ctx.restore();
    }
    if (pal.kind === 'pulse') {
      // 克莱因蓝心跳图腾：同心心形等高线，随 65 BPM 由内向外传导
      var bt = beat(t);
      var cx = 540 + ox * 1.4;
      var cy = 800 + oy * 1.4;
      ctx.save();
      ctx.lineJoin = 'round';
      for (var k = 0; k < 11; k += 1) {
        var wave = Math.max(0, 1 - Math.abs(((t * 1.08) % 1) * 11 - k) / 2.2);
        var sc = 120 + k * 52 + bt * (14 - k) * 1.4;
        ctx.globalAlpha = (0.55 - k * 0.042) + wave * 0.35;
        ctx.strokeStyle = k === 0 ? pal.accent2 : pal.accent;
        ctx.lineWidth = k === 0 ? 5 : 2.2;
        heartPath(ctx, cx, cy, sc);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // --------------------------------------------------------------------------
  // 5. 拼图路径
  // --------------------------------------------------------------------------
  function jigsawEdge(ctx, x0, y0, x1, y1, s) {
    var dx = x1 - x0;
    var dy = y1 - y0;
    var len = Math.sqrt(dx * dx + dy * dy);
    var ux = dx / len;
    var uy = dy / len;
    var nx = uy;
    var ny = -ux;
    function p(t, k) { return [x0 + ux * len * t + nx * len * k * s, y0 + uy * len * t + ny * len * k * s]; }
    if (!s) { ctx.lineTo(x1, y1); return; }
    var a = p(0.36, 0); ctx.lineTo(a[0], a[1]);
    var q = [p(0.40, 0.00), p(0.44, 0.05), p(0.40, 0.11)];
    ctx.bezierCurveTo(q[0][0], q[0][1], q[1][0], q[1][1], q[2][0], q[2][1]);
    q = [p(0.33, 0.21), p(0.43, 0.29), p(0.50, 0.29)];
    ctx.bezierCurveTo(q[0][0], q[0][1], q[1][0], q[1][1], q[2][0], q[2][1]);
    q = [p(0.57, 0.29), p(0.67, 0.21), p(0.60, 0.11)];
    ctx.bezierCurveTo(q[0][0], q[0][1], q[1][0], q[1][1], q[2][0], q[2][1]);
    q = [p(0.56, 0.05), p(0.60, 0.00), p(0.64, 0.00)];
    ctx.bezierCurveTo(q[0][0], q[0][1], q[1][0], q[1][1], q[2][0], q[2][1]);
    ctx.lineTo(x1, y1);
  }
  function jigsawPath(ctx, x, y, w, h, row, col) {
    var T = G.JIGSAW_TABS;
    var top = row === 0 ? 0 : -T.h[row - 1][col];
    var bottom = row === 2 ? 0 : T.h[row][col];
    var right = col === 2 ? 0 : T.v[row][col];
    var left = col === 0 ? 0 : -T.v[row][col - 1];
    ctx.beginPath();
    ctx.moveTo(x, y);
    jigsawEdge(ctx, x, y, x + w, y, top);
    jigsawEdge(ctx, x + w, y, x + w, y + h, right);
    jigsawEdge(ctx, x + w, y + h, x, y + h, bottom);
    jigsawEdge(ctx, x, y + h, x, y, left);
    ctx.closePath();
  }

  // 手绘沸腾线：每 1/6 秒重新抖动一次（经典逐格动画的 6fps 沸腾感）
  function boilRect(ctx, x, y, w, h, seed, amp) {
    var r = srand(seed);
    function edge(ax, ay, bx, by) {
      var over = 6 + r() * 10;
      var dx = bx - ax;
      var dy = by - ay;
      var len = Math.sqrt(dx * dx + dy * dy);
      var ux = dx / len;
      var uy = dy / len;
      ctx.moveTo(ax - ux * over + (r() - 0.5) * amp, ay - uy * over + (r() - 0.5) * amp);
      var n = 5;
      for (var i = 1; i <= n; i += 1) {
        var tt = i / n;
        var ex = i === n ? ux * over : 0;
        var ey = i === n ? uy * over : 0;
        ctx.lineTo(ax + dx * tt + ex + (r() - 0.5) * amp, ay + dy * tt + ey + (r() - 0.5) * amp);
      }
    }
    ctx.beginPath();
    edge(x, y, x + w, y);
    edge(x + w, y, x + w, y + h);
    edge(x + w, y + h, x, y + h);
    edge(x, y + h, x, y);
  }

  function wobblyRect(ctx, x, y, w, h, seed, amp, seg) {
    var r = srand(seed);
    var n = seg || 10;
    ctx.beginPath();
    var pts = [];
    var i;
    for (i = 0; i < n; i += 1) { pts.push([x + w * i / n, y + (r() - 0.5) * amp]); }
    for (i = 0; i < n; i += 1) { pts.push([x + w + (r() - 0.5) * amp, y + h * i / n]); }
    for (i = 0; i < n; i += 1) { pts.push([x + w - w * i / n, y + h + (r() - 0.5) * amp]); }
    for (i = 0; i < n; i += 1) { pts.push([x + (r() - 0.5) * amp, y + h - h * i / n]); }
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (i = 1; i < pts.length; i += 1) { ctx.lineTo(pts[i][0], pts[i][1]); }
    ctx.closePath();
  }

  function drawTape(ctx, x, y, w, h, rot, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    var zz = 5;
    ctx.moveTo(-w / 2, -h / 2);
    ctx.lineTo(w / 2, -h / 2);
    for (var i = 0; i <= 6; i += 1) { ctx.lineTo(w / 2 + (i % 2 ? -zz : 0), -h / 2 + h * i / 6); }
    ctx.lineTo(-w / 2, h / 2);
    for (var j = 6; j >= 0; j -= 1) { ctx.lineTo(-w / 2 + (j % 2 ? zz : 0), -h / 2 + h * j / 6); }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha *= 0.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, -h / 2 + 5);
    ctx.lineTo(w / 2 - 6, -h / 2 + 5);
    ctx.stroke();
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // 6. 格子几何：入场飞散 → 呼吸漂浮 → 视差
  // --------------------------------------------------------------------------
  function cellPose(R, state, i, t, env) {
    var s = R.slots[i];
    var craft = R.craft;
    var cx = s.x + s.w / 2;
    var cy = s.y + s.h / 2;
    var z = s.z || 2;
    var seed = (state.seed || 1) * 31 + i * 7;
    var rot = 0;
    if (craft === 'polaroid' || craft === 'torn') {
      rot = (hash(seed) - 0.5) * (R.layout.id === 'scatter' ? 0.14 : 0.09);
    } else if (craft === 'boil') {
      rot = (hash(seed) - 0.5) * 0.035;
    }
    // 呼吸：每格不同相位的慢速漂浮
    var drift = env.still ? 0 : 1;
    var fx = Math.sin(t * 0.55 + i * 1.71) * 3.2 * drift;
    var fy = Math.cos(t * 0.47 + i * 1.29) * 4.2 * drift;
    if (craft === 'polaroid' || craft === 'torn') { rot += Math.sin(t * 0.4 + i) * 0.006 * drift; }
    if (craft === 'jigsaw') {
      var gap = (0.5 + 0.5 * Math.sin(t * 0.9)) * 7 * drift;
      var bx = cx - 540;
      var by = cy - 807;
      var bl = Math.sqrt(bx * bx + by * by) || 1;
      fx = bx / bl * gap;
      fy = by / bl * gap;
    }
    var par = (z - 1) * 4;
    var x = cx + fx + env.px * par;
    var y = cy + fy + env.py * par;
    var sc = 1;
    var alpha = 1;
    var p = 1;
    if (env.reveal < 1) {
      var ox = env.origin ? env.origin[0] : 540;
      var oy = env.origin ? env.origin[1] : 720;
      var dx = cx - ox;
      var dy = cy - oy;
      var d = Math.sqrt(dx * dx + dy * dy) / 900;
      p = clamp((env.reveal - d * 0.32 - (i % 3) * 0.03) / 0.5, 0, 1);
      var e = easeOutBack(p);
      x = lerp(ox, x, e);
      y = lerp(oy, y, e);
      sc = lerp(0.08, 1, clamp(e, 0, 1.2));
      rot += (1 - p) * (hash(seed + 3) - 0.5) * 1.6;
      alpha = clamp(p * 2.6, 0, 1);
    }
    return { x: x, y: y, w: s.w, h: s.h, rot: rot, sc: sc, alpha: alpha, p: p, slot: s };
  }

  // --------------------------------------------------------------------------
  // 7. 格子材质（Layer 2）
  // --------------------------------------------------------------------------
  function emptyFill(ctx, R, i, x, y, w, h, t) {
    var pal = R.palette;
    var tone = pal.tones[i % pal.tones.length];
    var g = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
    g.addColorStop(0, mix(tone, '#ffffff', pal.dark ? 0.12 : 0.28));
    g.addColorStop(1, tone);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    // 底片漏光：每格一束缓慢移动的微光，空格也是一幅画
    var lx = x + w * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.3 + i * 2.1)));
    var lg = ctx.createRadialGradient(lx, y + h * 0.15, 0, lx, y + h * 0.15, Math.max(w, h) * 0.9);
    lg.addColorStop(0, rgba(pal.dark ? pal.accent : '#ffffff', pal.dark ? 0.22 : 0.45));
    lg.addColorStop(1, rgba(pal.dark ? pal.accent : '#ffffff', 0));
    ctx.fillStyle = lg;
    ctx.fillRect(x, y, w, h);
  }

  function apertureContent(ctx, R, state, i, x, y, w, h, t, env) {
    var slotData = state.slots[i];
    var pal = R.palette;
    var photo = null;
    if (state.panoramic) {
      photo = firstPhoto(state);
    } else if (slotData && slotData.photo) {
      photo = slotData.photo;
    }
    if (photo) {
      var img = gradedPhoto(photo, pal, state.filter);
      if (img) {
        if (state.panoramic) {
          drawPanoramic(ctx, img, env.union, R.slots[i], x, y, w, h, photo);
        } else {
          drawCover(ctx, img, x, y, w, h, photo.panX, photo.panY, photo.zoom);
        }
        return true;
      }
    }
    emptyFill(ctx, R, i, x, y, w, h, t);
    return false;
  }

  function firstPhoto(state) {
    for (var i = 0; i < state.slots.length; i += 1) {
      if (state.slots[i] && state.slots[i].photo) { return state.slots[i].photo; }
    }
    return null;
  }

  function heroPhoto(state, R) {
    var center = R.layout.id === 'scatter' ? 8 : (R.layout.count === 9 ? 4 : 0);
    if (state.slots[center] && state.slots[center].photo) { return state.slots[center].photo; }
    return firstPhoto(state);
  }

  function indexMark(ctx, R, i, x, y, color, size) {
    ctx.font = font('latin', size || 26, 'italic 500');
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText((i + 1 < 10 ? '0' : '') + (i + 1), x, y);
    ctx.textBaseline = 'alphabetic';
  }

  function drawCraft(ctx, R, state, i, pose, t, env) {
    var pal = R.palette;
    var craft = R.craft;
    var w = pose.w;
    var h = pose.h;
    var x = -w / 2;
    var y = -h / 2;
    var slotData = state.slots[i] || {};
    var hasPhoto;
    var bt = pal.kind === 'pulse' ? beat(t) : 0;

    if (craft === 'glass') {
      drawSoftShadow(ctx, x, y, w, h, 46, pal.dark ? 0.55 : 0.28, 18);
      ctx.save();
      roundRect(ctx, x, y, w, h, 20);
      ctx.clip();
      if (slotData.photo || state.panoramic) {
        hasPhoto = apertureContent(ctx, R, state, i, x, y, w, h, t, env);
      }
      if (!hasPhoto) {
        // 磨砂玻璃：取背后柔焦层并轻微折射偏移，再罩一层冷霜
        var sx = (pose.slot.x + 14) * SOFT_K;
        var sy = (pose.slot.y + 22) * SOFT_K;
        ctx.drawImage(softLayer, sx, sy, w * SOFT_K * 0.92, h * SOFT_K * 0.92, x, y, w, h);
        ctx.fillStyle = rgba(pal.tones[i % 10], pal.dark ? 0.34 : 0.45);
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.38)';
        ctx.fillRect(x, y, w, h);
      }
      var sheen = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
      sheen.addColorStop(0, 'rgba(255,255,255,0.32)');
      sheen.addColorStop(0.35, 'rgba(255,255,255,0.04)');
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      roundRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, 20);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      return { ax: x, ay: y, aw: w, ah: h, photo: hasPhoto, labelInside: true };
    }

    if (craft === 'block') {
      if (R.layout.id === 'scatter') { drawSoftShadow(ctx, x, y, w, h, 40, pal.dark ? 0.5 : 0.22, 16); }
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      hasPhoto = apertureContent(ctx, R, state, i, x, y, w, h, t, env);
      if (!hasPhoto && R.layout.id === 'ratio6') {
        ctx.fillStyle = pal.tones[i % 10];
        ctx.fillRect(x, y, w, h);
        // 档案卡：细密斜纹 + 编号
        ctx.strokeStyle = rgba(pal.ink, 0.07);
        ctx.lineWidth = 2;
        for (var d = -h; d < w; d += 18) {
          ctx.beginPath(); ctx.moveTo(x + d, y + h); ctx.lineTo(x + d + h, y); ctx.stroke();
        }
      }
      ctx.restore();
      if (R.layout.id === 'ratio6') {
        ctx.strokeStyle = rgba(pal.ink, 0.5);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, w, h);
        indexMark(ctx, R, i, x + 14, y + 12, rgba(pal.ink, 0.7), 26);
      }
      return { ax: x, ay: y, aw: w, ah: h, photo: hasPhoto, labelInside: R.layout.id === 'scatter' };
    }

    if (craft === 'polaroid') {
      var below = R.layout.id === 'grid9' ? 66 : 0;
      var pw = w + 22;
      var ph = h + 22 + below;
      var px0 = -pw / 2;
      var py0 = y - 11;
      drawSoftShadow(ctx, px0, py0, pw, ph, 34, pal.dark ? 0.6 : 0.32, 14);
      var paper = ctx.createLinearGradient(px0, py0, px0 + pw, py0 + ph);
      paper.addColorStop(0, '#fdfcf8');
      paper.addColorStop(1, '#f1eee6');
      ctx.fillStyle = paper;
      ctx.fillRect(px0, py0, pw, ph);
      var inset = 16;
      var ax = px0 + inset;
      var ay = py0 + inset;
      var aw = pw - inset * 2;
      var ah = R.layout.id === 'grid9' ? h - 10 : ph - inset - 64;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ax, ay, aw, ah);
      ctx.clip();
      hasPhoto = apertureContent(ctx, R, state, i, ax, ay, aw, ah, t, env);
      // 相纸内阴影
      var ig = ctx.createLinearGradient(ax, ay, ax, ay + 18);
      ig.addColorStop(0, 'rgba(0,0,0,0.16)');
      ig.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ig;
      ctx.fillRect(ax, ay, aw, 18);
      ctx.restore();
      if (hash(state.seed * 13 + i * 5) < 0.42) {
        drawTape(ctx, (hash(i + 2) - 0.5) * pw * 0.3, py0 - 4, pw * 0.42, 34, (hash(i + 9) - 0.5) * 0.5, pal.dark ? pal.accent : pal.accent2, 0.5);
      }
      return { ax: ax, ay: ay, aw: aw, ah: ah, photo: hasPhoto, captionY: ay + ah + (ph - (ay + ah - py0)) / 2 + 2, captionW: aw };
    }

    if (craft === 'soft') {
      var glow = getDot(pal.light);
      ctx.save();
      ctx.globalAlpha *= 0.55 + 0.15 * Math.sin(t * 1.2 + i);
      ctx.drawImage(glow, x - 60, y - 60, w + 120, h + 120);
      ctx.restore();
      drawSoftShadow(ctx, x, y, w, h, 30, 0.16, 18);
      ctx.save();
      roundRect(ctx, x, y, w, h, 34);
      ctx.clip();
      hasPhoto = apertureContent(ctx, R, state, i, x, y, w, h, t, env);
      var rim = ctx.createLinearGradient(x, y, x, y + h);
      rim.addColorStop(0, 'rgba(255,255,255,0.45)');
      rim.addColorStop(0.3, 'rgba(255,255,255,0)');
      rim.addColorStop(1, rgba(pal.accent2, 0.12));
      ctx.fillStyle = rim;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 32);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 4;
      ctx.stroke();
      return { ax: x, ay: y, aw: w, ah: h, photo: hasPhoto };
    }

    if (craft === 'neon') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      hasPhoto = apertureContent(ctx, R, state, i, x, y, w, h, t, env);
      if (!hasPhoto) {
        ctx.fillStyle = rgba(pal.bg[0], 0.35);
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
      var lum = 0.55 + bt * 0.45;
      ctx.save();
      ctx.lineJoin = 'miter';
      ctx.strokeStyle = rgba(pal.line.charAt(0) === '#' ? pal.line : pal.accent, 0.12 * lum);
      ctx.lineWidth = 16;
      ctx.strokeRect(x, y, w, h);
      ctx.strokeStyle = rgba(pal.line.charAt(0) === '#' ? pal.line : pal.accent, 0.3 * lum);
      ctx.lineWidth = 7;
      ctx.strokeRect(x, y, w, h);
      ctx.strokeStyle = rgba('#ffffff', 0.55 + 0.4 * bt);
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);
      // 沿边框游走的光
      var per = (w + h) * 2;
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([per * 0.16, per * 0.84]);
        ctx.lineDashOffset = -((t * 140 + i * per * 0.11) % per);
        ctx.strokeStyle = pal.dark && pal.kind === 'pulse' && i % 4 === 0 ? pal.accent2 : '#ffffff';
        ctx.lineWidth = 4;
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);
      }
      // 裁切角标
      ctx.strokeStyle = rgba(pal.ink, 0.65);
      ctx.lineWidth = 2;
      var c = 16;
      var o = 10;
      ctx.beginPath();
      ctx.moveTo(x - o - c, y - o); ctx.lineTo(x - o, y - o); ctx.lineTo(x - o, y - o - c);
      ctx.moveTo(x + w + o + c, y + h + o); ctx.lineTo(x + w + o, y + h + o); ctx.lineTo(x + w + o, y + h + o + c);
      ctx.stroke();
      ctx.restore();
      return { ax: x, ay: y, aw: w, ah: h, photo: hasPhoto };
    }

    if (craft === 'jigsaw') {
      var s = pose.slot;
      ctx.save();
      var k = ctxScale(ctx);
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 22 * k;
      ctx.shadowOffsetY = 10 * k;
      jigsawPath(ctx, x, y, w, h, s.row, s.col);
      ctx.fillStyle = pal.tones[i % 10];
      ctx.fill();
      ctx.restore();
      ctx.save();
      jigsawPath(ctx, x, y, w, h, s.row, s.col);
      ctx.clip();
      var pad = w * 0.3;
      hasPhoto = apertureContent(ctx, R, state, i, x - pad, y - pad, w + pad * 2, h + pad * 2, t, env);
      // 斜面高光：左上亮、右下暗
      jigsawPath(ctx, x, y, w, h, s.row, s.col);
      var bev = ctx.createLinearGradient(x, y, x + w, y + h);
      bev.addColorStop(0, 'rgba(255,255,255,0.7)');
      bev.addColorStop(0.5, 'rgba(255,255,255,0.0)');
      bev.addColorStop(1, 'rgba(0,0,0,0.6)');
      ctx.strokeStyle = bev;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.restore();
      jigsawPath(ctx, x, y, w, h, s.row, s.col);
      ctx.strokeStyle = rgba(pal.ink, 0.28);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      return { ax: x, ay: y, aw: w, ah: h, photo: hasPhoto };
    }

    if (craft === 'boil') {
      var fr = Math.floor(t * 6);
      ctx.save();
      wobblyRect(ctx, x + 4, y + 4, w - 8, h - 8, i * 19 + 5, 9, 8);
      ctx.clip();
      hasPhoto = apertureContent(ctx, R, state, i, x, y, w, h, t, env);
      if (!hasPhoto) {
        // 水彩晕边
        wobblyRect(ctx, x + 4, y + 4, w - 8, h - 8, i * 19 + 5, 9, 8);
        ctx.strokeStyle = rgba(pal.shade, 0.10);
        ctx.lineWidth = 14;
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = rgba(pal.ink, 0.9);
      ctx.lineWidth = 2.6;
      boilRect(ctx, x, y, w, h, fr * 97 + i * 13, 5);
      ctx.stroke();
      ctx.strokeStyle = rgba(pal.ink, 0.45);
      ctx.lineWidth = 1.3;
      boilRect(ctx, x + 3, y - 2, w - 4, h + 3, fr * 53 + i * 29 + 7, 6);
      ctx.stroke();
      ctx.restore();
      return { ax: x, ay: y, aw: w, ah: h, photo: hasPhoto };
    }

    if (craft === 'specimen') {
      var dark = pal.dark;
      drawSoftShadow(ctx, x, y, w, h, 26, dark ? 0.5 : 0.12, 10);
      ctx.fillStyle = dark ? rgba(pal.bg[1], 0.9) : '#ffffff';
      ctx.fillRect(x, y, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 10, y + 10, w - 20, h - 20);
      ctx.clip();
      hasPhoto = apertureContent(ctx, R, state, i, x + 10, y + 10, w - 20, h - 20, t, env);
      ctx.restore();
      ctx.strokeStyle = rgba(pal.ink, 0.55);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x, y, w, h);
      return { ax: x + 10, ay: y + 10, aw: w - 20, ah: h - 20, photo: hasPhoto };
    }

    if (craft === 'torn') {
      drawSoftShadow(ctx, x, y, w, h, 30, pal.dark ? 0.55 : 0.25, 12);
      ctx.save();
      wobblyRect(ctx, x - 8, y - 8, w + 16, h + 16, i * 41 + 3, 12, 14);
      ctx.fillStyle = '#fbf9f3';
      ctx.fill();
      ctx.clip();
      wobblyRect(ctx, x + 6, y + 6, w - 12, h - 12, i * 23 + 1, 6, 12);
      ctx.clip();
      hasPhoto = apertureContent(ctx, R, state, i, x, y, w, h, t, env);
      ctx.restore();
      drawTape(ctx, 0, y - 6, Math.min(140, w * 0.5), 30, (hash(i * 3) - 0.5) * 0.4, pal.accent, 0.55);
      return { ax: x, ay: y, aw: w, ah: h, photo: hasPhoto, labelInside: R.layout.id === 'scatter' };
    }

    ctx.fillStyle = pal.tones[i % 10];
    ctx.fillRect(x, y, w, h);
    return { ax: x, ay: y, aw: w, ah: h, photo: false };
  }

  // --------------------------------------------------------------------------
  // 8. 格内文字
  // --------------------------------------------------------------------------
  function labelFont(R) {
    var typo = R.typo;
    if (typo === 'hand') { return 'hand'; }
    return 'song';
  }

  function drawPlate(ctx, R, text, cx, cy, maxW, size) {
    var pal = R.palette;
    ctx.font = font('song', size, '700');
    var lines = wrapText(ctx, text, maxW - 28, 2);
    var lw = 0;
    for (var i = 0; i < lines.length; i += 1) { lw = Math.max(lw, ctx.measureText(lines[i]).width); }
    var bw = lw + 28;
    var bh = lines.length * size * 1.3 + 16;
    ctx.fillStyle = rgba(pal.dark ? pal.bg[0] : '#ffffff', 0.82);
    ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
    ctx.fillStyle = pal.dark ? pal.ink : pal.cellInk;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var j = 0; j < lines.length; j += 1) {
      ctx.fillText(lines[j], cx, cy + (j - (lines.length - 1) / 2) * size * 1.3);
    }
    ctx.textBaseline = 'alphabetic';
  }

  function drawCellLabel(ctx, R, state, i, pose, info, t, env, textP) {
    var slot = state.slots[i];
    if (!slot) { return; }
    var pal = R.palette;
    var title = typed(slot.title || '', textP);
    var s = pose.slot;
    var mode = s.label;
    var fam = labelFont(R);

    if (R.craft === 'polaroid' && info.captionY) {
      ctx.font = font('hand', R.layout.id === 'grid9' ? 40 : 38);
      ctx.fillStyle = '#2b2a28';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var cap = wrapText(ctx, title, info.captionW - 10, 1);
      ctx.fillText(cap[0] || '', 0, info.captionY);
      ctx.textBaseline = 'alphabetic';
      return;
    }

    if (mode === 'inside') {
      if (info.photo) {
        drawPlate(ctx, R, title, 0, pose.h / 2 - 34, pose.w * 0.92, s.strip ? 26 : 30);
        return;
      }
      var size = s.strip ? 32 : (s.hero ? 50 : 38);
      ctx.font = font(fam, size, '700');
      var tc = R.craft === 'glass' ? (pal.dark ? '#ffffff' : pal.cellInk) : pal.cellInk;
      ctx.fillStyle = tc;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var lines = wrapText(ctx, title, pose.w - 40, s.strip ? 1 : 3);
      for (var li = 0; li < lines.length; li += 1) {
        ctx.fillText(lines[li], 0, (li - (lines.length - 1) / 2) * size * 1.32);
      }
      ctx.textBaseline = 'alphabetic';
      if (s.hero && !info.photo) {
        ctx.font = font('latin', 24, 'italic');
        ctx.fillStyle = rgba(tc.charAt(0) === '#' ? tc : '#ffffff', 0.55);
        ctx.fillText('— fragment ' + (i + 1) + ' —', 0, -pose.h / 2 + 44);
      }
      return;
    }

    if (mode === 'below') {
      var bs = fam === 'hand' ? 42 : 34;
      ctx.font = font(fam, bs, fam === 'song' ? '700' : '');
      ctx.textAlign = 'center';
      var lines2 = wrapText(ctx, title, pose.w + 20, 1);
      var by = pose.h / 2 + 50;
      if (R.typo === 'duo') {
        ctx.fillStyle = rgba(pal.accent, 0.75);
        ctx.fillText(lines2[0] || '', 2.5, by + 2);
      }
      if (R.typo === 'glitch' && pal.dark) {
        ctx.fillStyle = rgba(pal.accent2, 0.7);
        ctx.fillText(lines2[0] || '', -2, by);
      }
      ctx.fillStyle = pal.ink;
      ctx.fillText(lines2[0] || '', 0, by);
      return;
    }

    if (mode === 'above' || mode === 'below2') {
      ctx.font = font('song', 32, '700');
      ctx.fillStyle = pal.ink;
      ctx.textAlign = 'center';
      var l3 = wrapText(ctx, title, pose.w - 10, 1);
      ctx.fillText(l3[0] || '', 0, -pose.h / 2 - 34);
      return;
    }

    if (R.layout.id === 'jigsaw') {
      ctx.font = font('song', 32, '700');
      ctx.fillStyle = pal.ink;
      ctx.textAlign = 'center';
      if (mode === 'left' || mode === 'right') {
        var cs = chars(title).slice(0, 7);
        var step = 38;
        var vx = mode === 'left' ? -pose.w / 2 - 78 : pose.w / 2 + 78;
        var vy = -((cs.length - 1) * step) / 2 + 12;
        drawVertical(ctx, cs.join(''), vx, vy, step);
        return;
      }
      if (mode === 'inside') {
        if (info.photo) { drawPlate(ctx, R, title, 0, 0, pose.w * 0.8, 28); return; }
        ctx.font = font('brush', 54);
        ctx.fillStyle = pal.cellInk;
        ctx.textBaseline = 'middle';
        var l4 = wrapText(ctx, title, pose.w - 40, 2);
        for (var q = 0; q < l4.length; q += 1) { ctx.fillText(l4[q], 0, (q - (l4.length - 1) / 2) * 60); }
        ctx.textBaseline = 'alphabetic';
        return;
      }
      if (mode === 'below') {
        ctx.fillText(wrapText(ctx, title, pose.w - 10, 1)[0] || '', 0, pose.h / 2 + 62);
        return;
      }
    }

    if (mode === 'ratio') {
      var pct = slot.percent || 0;
      var shown = env.countUp < 1 ? Math.round(pct * easeOutCubic(env.countUp)) : pct;
      ctx.save();
      ctx.font = font('latin', 132, 'italic 600');
      ctx.textAlign = 'left';
      var px0 = -pose.w / 2 - 6;
      var py0 = pose.h / 2 + 52;
      var label = shown + '';
      ctx.fillStyle = pal.accent;
      ctx.fillText(label, px0, py0);
      var nw = ctx.measureText(label).width;
      ctx.font = font('latin', 54, 'italic 500');
      ctx.fillText('%', px0 + nw + 4, py0 - 2);
      ctx.restore();
      ctx.font = font('song', 31, '700');
      ctx.fillStyle = pal.ink;
      ctx.textAlign = 'left';
      var tl = wrapText(ctx, title, pose.w, 1);
      ctx.fillText(tl[0] || '', -pose.w / 2, pose.h / 2 + 104);
      ctx.font = font('song', 21);
      ctx.fillStyle = pal.muted;
      var nl = wrapText(ctx, typed(slot.note || '', textP), pose.w, 2);
      for (var n = 0; n < nl.length; n += 1) { ctx.fillText(nl[n], -pose.w / 2, pose.h / 2 + 142 + n * 31); }
      return;
    }

    if (mode === 'specimen') {
      var left = s.side === 'left';
      ctx.textAlign = left ? 'left' : 'left';
      var tx = -pose.w / 2;
      ctx.font = font('latin', 24, 'italic 500');
      ctx.fillStyle = pal.accent;
      ctx.fillText('Nº ' + (i + 1 < 10 ? '0' : '') + (i + 1), tx, -pose.h / 2 - 14);
      ctx.font = font('song', 30, '700');
      ctx.fillStyle = pal.ink;
      ctx.fillText(wrapText(ctx, title, pose.w, 1)[0] || '', tx, pose.h / 2 + 44);
      ctx.font = font('song', 20);
      ctx.fillStyle = pal.muted;
      var sl = wrapText(ctx, typed(slot.note || '', textP), pose.w, 2);
      for (var m = 0; m < sl.length; m += 1) { ctx.fillText(sl[m], tx, pose.h / 2 + 78 + m * 28); }
    }
  }

  // --------------------------------------------------------------------------
  // 9. 标题（多种气质）
  // --------------------------------------------------------------------------
  function titleParts(state) {
    var lex = C.lexicon;
    var fr = lex.getFrameById(state.frameId);
    return { pre: fr.pre, subject: state.subject || '我', post: fr.post };
  }

  // 主词落位坐标（开屏「我」飞入的目标）
  function subjectAnchor(state, R) {
    var m = measureTitle(state, R);
    return { x: m.subjectX, y: m.subjectY, size: m.subjectSize };
  }

  var measureCtx = makeCanvas(4, 4).getContext('2d');
  function measureTitle(state, R) {
    var parts = titleParts(state);
    var typo = R.typo;
    var g = measureCtx;
    var subjChars = chars(parts.subject).length;
    var subjSize = subjChars <= 1 ? 168 : (subjChars === 2 ? 138 : (subjChars === 3 ? 112 : 92));
    var affSize = 56;
    var subjFam = typo === 'brush' ? 'brush' : (typo === 'hand' ? 'hand' : 'song');
    var affFam = typo === 'hand' ? 'hand' : 'song';
    if (typo === 'brush') { subjSize *= 1.15; }
    if (typo === 'archive') { subjSize *= 0.82; affSize = 50; }
    g.font = font(affFam, affSize, '700');
    var preW = g.measureText(parts.pre).width;
    var postW = g.measureText(parts.post).width;
    g.font = font(subjFam, subjSize, subjFam === 'song' ? '900' : '');
    var subjW = g.measureText(parts.subject).width;
    var total = preW + subjW + postW + 24;
    var maxW = 940;
    var k = total > maxW ? maxW / total : 1;
    subjSize *= k; affSize *= k; preW *= k; postW *= k; subjW *= k; total *= k;
    var baseY = typo === 'ruby' ? 214 : 222;
    var x0 = typo === 'archive' ? 74 : 540 - total / 2;
    return {
      parts: parts,
      subjFam: subjFam,
      affFam: affFam,
      subjSize: subjSize,
      affSize: affSize,
      preX: x0,
      subjX: x0 + preW + 12 + subjW / 2,
      postX: x0 + preW + subjW + 24,
      baseY: baseY,
      subjectX: x0 + preW + 12 + subjW / 2,
      subjectY: baseY - subjSize * 0.36,
      subjectSize: subjSize,
      total: total,
      x0: x0
    };
  }

  function drawTitle(ctx, state, R, t, env) {
    var pal = R.palette;
    var typo = R.typo;
    var m = measureTitle(state, R);
    var parts = m.parts;
    var p = env.titleP;
    if (p <= 0) { return; }
    var meta = C.lexicon.getSubjectMeta(parts.subject);
    ctx.save();
    ctx.globalAlpha *= clamp(p * 1.4, 0, 1);

    // 背景英文幽灵字
    if (typo !== 'ruby' && typo !== 'archive') {
      ctx.save();
      ctx.font = font('latin', 230, 'italic 400');
      ctx.textAlign = 'center';
      ctx.fillStyle = rgba(pal.dark ? '#ffffff' : pal.ink, pal.dark ? 0.07 : 0.06);
      var drift = Math.sin(t * 0.12) * 26;
      drawSpaced(ctx, (meta.en || 'ESSENCE'), 540 + drift, 268, 8, 'center');
      ctx.restore();
    }

    var inkColor = pal.ink;
    var k = ctxScale(ctx);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    if (typo === 'ruby') {
      // 拼音注音标题：每字上方标注拼音，视觉上是一张解剖图鉴的扉页
      var full = parts.pre + parts.subject + parts.post;
      var tokens = C.lexicon.getPinyinTokens(full.replace(/[「」·\s？]/g, '') || full);
      var size = 74;
      ctx.font = font('song', size, '900');
      var step = size * 1.08;
      var tw = tokens.length * step;
      var sx = 540 - tw / 2 + step / 2;
      for (var ti = 0; ti < tokens.length; ti += 1) {
        var tp = clamp(p * tokens.length * 1.2 - ti, 0, 1);
        ctx.globalAlpha = tp;
        ctx.fillStyle = inkColor;
        ctx.textAlign = 'center';
        ctx.font = font('song', size, '900');
        ctx.fillText(tokens[ti].char, sx + ti * step, m.baseY);
        ctx.font = font('latin', 24, 'italic 500');
        ctx.fillStyle = pal.accent;
        ctx.fillText(tokens[ti].pinyin || '', sx + ti * step, m.baseY - size - 6);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = rgba(pal.ink, 0.5);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(540 - tw / 2 - 30, m.baseY + 30);
      ctx.lineTo(540 + tw / 2 + 30, m.baseY + 30);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 前后缀
    ctx.font = font(m.affFam, m.affSize, '700');
    ctx.fillStyle = inkColor;
    if (typo === 'song' && pal.dark) {
      ctx.shadowColor = rgba(pal.accent, 0.8);
      ctx.shadowBlur = 26 * k;
    }
    ctx.fillText(parts.pre, m.preX, m.baseY);
    ctx.fillText(parts.post, m.postX, m.baseY);
    ctx.shadowBlur = 0;

    // 主词
    if (!env.hideSubject) {
      ctx.font = font(m.subjFam, m.subjSize, m.subjFam === 'song' ? '900' : '');
      ctx.textAlign = 'center';
      var sxp = m.subjX;
      var syp = m.baseY + m.subjSize * 0.12;
      if (typo === 'hand') {
        ctx.save();
        ctx.translate(sxp, syp);
        ctx.rotate(-0.05);
        ctx.fillStyle = inkColor;
        ctx.fillText(parts.subject, 0, 0);
        // 手写下划线
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        var uw = ctx.measureText(parts.subject).width * 0.6;
        ctx.moveTo(-uw, 22);
        ctx.quadraticCurveTo(0, 34 + Math.sin(t * 2) * 2, uw + 14, 14);
        ctx.stroke();
        ctx.restore();
      } else if (typo === 'duo') {
        // 双色套印错版（Riso）——代替渐变字，靠错位叠印得到层次
        var off = 5 + Math.sin(t * 0.8) * 1.5;
        ctx.fillStyle = rgba(pal.accent, 0.9);
        ctx.fillText(parts.subject, sxp + off, syp + off * 0.6);
        ctx.globalCompositeOperation = pal.dark ? 'screen' : 'multiply';
        ctx.fillStyle = rgba(pal.accent2, 0.95);
        ctx.fillText(parts.subject, sxp, syp);
        ctx.globalCompositeOperation = 'source-over';
      } else if (typo === 'glitch') {
        var slice = (t % 2.6) < 0.16;
        var jx = slice ? (hash(Math.floor(t * 30)) - 0.5) * 30 : 0;
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = rgba(pal.accent2, 0.85);
        ctx.fillText(parts.subject, sxp - 5 + jx, syp);
        ctx.fillStyle = rgba(pal.accent, 0.95);
        ctx.fillText(parts.subject, sxp + 5 - jx * 0.5, syp + 1);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(parts.subject, sxp + jx * 0.3, syp);
        if (slice) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(sxp - 200, syp - m.subjSize * 0.55, 400, m.subjSize * 0.18);
          ctx.clip();
          ctx.fillStyle = pal.accent;
          ctx.fillText(parts.subject, sxp + 22, syp);
          ctx.restore();
        }
      } else if (typo === 'brush') {
        ctx.fillStyle = inkColor;
        ctx.fillText(parts.subject, sxp, syp + 8);
        // 飞白墨点
        var rr = srand(42);
        ctx.fillStyle = rgba(inkColor, 0.8);
        for (var d = 0; d < 7; d += 1) {
          ctx.beginPath();
          ctx.arc(sxp + (rr() - 0.3) * m.subjSize * 0.9, syp - m.subjSize * (0.1 + rr() * 0.8), rr() * 5 + 1.5, 0, TAU);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = inkColor;
        if (pal.dark) {
          ctx.shadowColor = rgba(pal.accent, 0.9);
          ctx.shadowBlur = 40 * k;
        }
        ctx.fillText(parts.subject, sxp, syp);
        ctx.shadowBlur = 0;
      }
    }

    if (typo === 'archive') {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(74, m.baseY + 34, 932, 6);
      ctx.font = font('latin', 24, 'italic 500');
      ctx.fillStyle = pal.muted;
      ctx.textAlign = 'right';
      ctx.fillText('composition sheet · Nº ' + ((state.seed % 97) + 3), 1006, m.baseY + 78);
      ctx.textAlign = 'left';
    }

    // 副标题
    if (state.subtitle) {
      ctx.font = font('song', 26);
      ctx.fillStyle = pal.muted;
      ctx.globalAlpha *= clamp((p - 0.4) / 0.6, 0, 1);
      var align = typo === 'archive' ? 'left' : 'center';
      drawSpaced(ctx, state.subtitle, typo === 'archive' ? 74 : 540, typo === 'archive' ? m.baseY + 80 : m.baseY + 64, 4, align);
    }
    ctx.restore();
  }

  function drawSignature(ctx, state, R, p) {
    if (!state.showSignature || !state.signature || p <= 0) { return; }
    var pal = R.palette;
    ctx.save();
    ctx.globalAlpha *= p;
    ctx.font = font('song', 24);
    ctx.fillStyle = pal.muted;
    var y = R.layout.id === 'ratio6' ? 1402 : 1404;
    var w = drawSpaced(ctx, state.signature, 540, y, 8, 'center');
    ctx.strokeStyle = rgba(pal.ink, 0.35);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(540 - w / 2 - 70, y - 8); ctx.lineTo(540 - w / 2 - 22, y - 8);
    ctx.moveTo(540 + w / 2 + 22, y - 8); ctx.lineTo(540 + w / 2 + 70, y - 8);
    ctx.stroke();
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // 10. 破格叠层（Layer 3）
  // --------------------------------------------------------------------------
  function star4(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + r * 0.12, y - r * 0.12, x + r, y);
    ctx.quadraticCurveTo(x + r * 0.12, y + r * 0.12, x, y + r);
    ctx.quadraticCurveTo(x - r * 0.12, y + r * 0.12, x - r, y);
    ctx.quadraticCurveTo(x - r * 0.12, y - r * 0.12, x, y - r);
    ctx.fill();
  }

  var SPARKS = (function () {
    var r = srand(5);
    var out = [];
    for (var i = 0; i < 18; i += 1) { out.push({ x: 60 + r() * 960, y: 300 + r() * 1080, r: 8 + r() * 22, ph: r() * TAU, sp: 0.8 + r() * 1.6 }); }
    return out;
  }());
  var DUST = (function () {
    var r = srand(15);
    var out = [];
    for (var i = 0; i < 46; i += 1) { out.push({ x: r() * W, y: r() * H, r: 3 + r() * 12, sp: 8 + r() * 26, ph: r() * TAU }); }
    return out;
  }());

  function drawKoi(ctx, x, y, ang, size, t, body, fin) {
    var seg = 14;
    var spine = [];
    for (var i = 0; i <= seg; i += 1) {
      var u = i / seg;
      var wave = Math.sin(t * 5 - u * 4.2) * size * 0.09 * u;
      spine.push([-u * size, wave]);
    }
    function widthAt(u) { return size * 0.2 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.08)) * (1 - u * 0.55); }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    // 辉光
    ctx.globalAlpha *= 0.9;
    var glow = getDot(fin);
    ctx.drawImage(glow, -size * 1.1, -size * 0.45, size * 1.4, size * 0.9);
    // 尾鳍
    var tail = spine[seg];
    var tw = Math.sin(t * 5 - 4.2) * 0.5;
    ctx.fillStyle = rgba(fin, 0.85);
    ctx.beginPath();
    ctx.moveTo(tail[0] + size * 0.06, tail[1]);
    ctx.quadraticCurveTo(tail[0] - size * 0.2, tail[1] - size * 0.24 + tw * 20, tail[0] - size * 0.34, tail[1] - size * 0.18 + tw * 30);
    ctx.quadraticCurveTo(tail[0] - size * 0.18, tail[1], tail[0] - size * 0.34, tail[1] + size * 0.18 + tw * 30);
    ctx.quadraticCurveTo(tail[0] - size * 0.2, tail[1] + size * 0.24 + tw * 20, tail[0] + size * 0.06, tail[1]);
    ctx.fill();
    // 胸鳍
    var fp = spine[3];
    ctx.beginPath();
    ctx.ellipse ? ctx.ellipse(fp[0], fp[1] - size * 0.17, size * 0.13, size * 0.05, -0.6 + Math.sin(t * 4) * 0.25, 0, TAU) : ctx.arc(fp[0], fp[1] - size * 0.17, size * 0.08, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse ? ctx.ellipse(fp[0], fp[1] + size * 0.17, size * 0.13, size * 0.05, 0.6 - Math.sin(t * 4) * 0.25, 0, TAU) : ctx.arc(fp[0], fp[1] + size * 0.17, size * 0.08, 0, TAU);
    ctx.fill();
    // 身体
    ctx.beginPath();
    for (var a = 0; a <= seg; a += 1) {
      var pa = spine[a];
      var wa = widthAt(a / seg);
      if (a === 0) { ctx.moveTo(pa[0] + size * 0.04, pa[1]); }
      ctx.lineTo(pa[0], pa[1] - wa);
    }
    for (var b = seg; b >= 0; b -= 1) {
      var pb = spine[b];
      ctx.lineTo(pb[0], pb[1] + widthAt(b / seg));
    }
    ctx.closePath();
    var bg = ctx.createLinearGradient(0, -size * 0.2, 0, size * 0.2);
    bg.addColorStop(0, rgba(body, 1));
    bg.addColorStop(1, rgba(fin, 1));
    ctx.fillStyle = bg;
    ctx.fill();
    // 锦鲤斑纹
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(spine[4][0], spine[4][1] - size * 0.03, size * 0.07, 0, TAU);
    ctx.arc(spine[8][0], spine[8][1] + size * 0.02, size * 0.05, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawBlossomBranch(ctx, pal, t) {
    ctx.save();
    var sway = Math.sin(t * 0.7) * 0.03;
    ctx.translate(W + 10, 300);
    ctx.rotate(sway);
    ctx.strokeStyle = rgba(pal.ink, 0.75);
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-90, -10, -150, 30, -240, 6);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-120, 12);
    ctx.quadraticCurveTo(-150, 60, -190, 80);
    ctx.moveTo(-200, 14);
    ctx.quadraticCurveTo(-230, -30, -280, -40);
    ctx.stroke();
    var flowers = [[-240, 6, 22], [-190, 80, 18], [-280, -40, 16], [-150, 30, 14], [-100, -6, 12]];
    for (var i = 0; i < flowers.length; i += 1) {
      var f = flowers[i];
      ctx.save();
      ctx.translate(f[0], f[1]);
      ctx.rotate(t * 0.2 + i);
      for (var pp = 0; pp < 5; pp += 1) {
        ctx.rotate(TAU / 5);
        ctx.fillStyle = i % 2 ? '#ffffff' : rgba(pal.accent, 0.95);
        ctx.beginPath();
        ctx.ellipse ? ctx.ellipse(0, -f[2] * 0.6, f[2] * 0.42, f[2] * 0.62, 0, 0, TAU) : ctx.arc(0, -f[2] * 0.6, f[2] * 0.45, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = pal.accent2;
      ctx.beginPath();
      ctx.arc(0, 0, f[2] * 0.22, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawSeal(ctx, text, x, y, size, color, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.fillStyle = color;
    wobblyRect(ctx, -size / 2, -size / 2, size, size, 77, 3, 6);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    var cs = chars(text).slice(0, 2);
    ctx.font = font('brush', cs.length > 1 ? size * 0.42 : size * 0.72);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (cs.length > 1) {
      ctx.fillText(cs[0], 0, -size * 0.2);
      ctx.fillText(cs[1], 0, size * 0.22);
    } else {
      ctx.fillText(cs[0] || '', 0, size * 0.04);
    }
    // 印泥斑驳
    var r = srand(11);
    for (var i = 0; i < 26; i += 1) {
      ctx.beginPath();
      ctx.arc((r() - 0.5) * size, (r() - 0.5) * size, r() * 2.6 + 0.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOverlay(ctx, R, state, t, env, poses) {
    var pal = R.palette;
    var ov = R.overlay;
    var p = env.overlayP;
    if (p <= 0 || ov === 'none') { return; }
    ctx.save();
    ctx.globalAlpha *= p;

    if (ov === 'dust') {
      for (var i = 0; i < DUST.length; i += 1) {
        var d = DUST[i];
        var y = ((d.y - t * d.sp) % (H + 60) + H + 60) % (H + 60) - 30;
        var x = d.x + Math.sin(t * 0.4 + d.ph) * 18 + env.px * d.r * 2;
        ctx.globalAlpha = p * (0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t + d.ph)));
        ctx.drawImage(getDot(i % 5 === 0 ? pal.accent2 : (pal.dark ? '#ffffff' : pal.accent)), x - d.r * 2, y - d.r * 2, d.r * 4, d.r * 4);
      }
    } else if (ov === 'sparkle') {
      for (var s = 0; s < SPARKS.length; s += 1) {
        var sp = SPARKS[s];
        var tw = Math.pow(0.5 + 0.5 * Math.sin(t * sp.sp + sp.ph), 4);
        ctx.globalAlpha = p * tw;
        ctx.drawImage(getDot(pal.accent), sp.x - sp.r * 2, sp.y - sp.r * 2, sp.r * 4, sp.r * 4);
        star4(ctx, sp.x, sp.y, sp.r * (0.6 + tw * 0.6), s % 4 === 0 ? pal.accent2 : '#ffffff');
      }
    } else if (ov === 'koi') {
      drawBlossomBranch(ctx, pal, t);
      var fish = [[0.13, 0, 150, pal.accent, pal.accent2], [0.09, 2.3, 120, '#ffffff', pal.accent], [0.11, 4.1, 100, pal.accent2, '#ffffff']];
      for (var k = 0; k < fish.length; k += 1) {
        var f = fish[k];
        var a = t * f[0] + f[1];
        var fx = 540 + Math.sin(a) * 470;
        var fy = 820 + Math.sin(a * 2) * 380;
        var dx = Math.cos(a) * 470;
        var dy = Math.cos(a * 2) * 2 * 380;
        drawKoi(ctx, fx, fy, Math.atan2(dy, dx), f[2], t + k, f[3], f[4]);
      }
    } else if (ov === 'burst') {
      var bt = beat(t);
      var cpose = poses[4] || poses[0];
      if (cpose) {
        ctx.save();
        ctx.translate(cpose.x, cpose.y);
        ctx.globalAlpha = p * (0.14 + bt * 0.4);
        ctx.fillStyle = '#ffffff';
        var rr = srand(Math.floor(t * 8));
        for (var b = 0; b < 46; b += 1) {
          var ang = b / 46 * TAU + rr() * 0.05;
          var r0 = 480 + rr() * 70;
          var r1 = r0 + 70 + rr() * 200 + bt * 70;
          var wd = 0.006 + rr() * 0.01;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang - wd) * r0, Math.sin(ang - wd) * r0);
          ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
          ctx.lineTo(Math.cos(ang + wd) * r0, Math.sin(ang + wd) * r0);
          ctx.fill();
        }
        ctx.globalAlpha = p * (0.4 + bt * 0.6);
        star4(ctx, -cpose.w / 2 - 10, -cpose.h / 2 - 10, 26 + bt * 22, pal.accent2);
        star4(ctx, cpose.w / 2 + 12, cpose.h / 2 + 8, 18 + bt * 18, '#ffffff');
        ctx.restore();
      }
    } else if (ov === 'dapple') {
      // 树影光斑：低清层画叶影，multiply 叠到画面上
      var g = fxCtx;
      g.setTransform(SOFT_K, 0, 0, SOFT_K, 0, 0);
      g.clearRect(0, 0, W, H);
      var rnd = srand(3);
      for (var l = 0; l < 26; l += 1) {
        var lx = rnd() * W + Math.sin(t * 0.35 + l) * 40;
        var ly = rnd() * H * 0.9 + Math.cos(t * 0.3 + l * 0.7) * 30;
        var lr = 60 + rnd() * 120;
        var lg = g.createRadialGradient(lx, ly, 0, lx, ly, lr);
        lg.addColorStop(0, rgba(pal.shade, 0.32));
        lg.addColorStop(1, rgba(pal.shade, 0));
        g.fillStyle = lg;
        g.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      }
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = p * 0.5;
      ctx.drawImage(fxLayer, 0, 0, W, H);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = p * 0.6;
      for (var q = 0; q < 12; q += 1) {
        var qx = hash(q * 3.1) * W + Math.sin(t * 0.5 + q) * 30;
        var qy = hash(q * 7.7) * H + Math.cos(t * 0.4 + q) * 24;
        var qr = 20 + hash(q) * 40;
        ctx.drawImage(getDot('#fff7df'), qx - qr, qy - qr, qr * 2, qr * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    } else if (ov === 'ribbon') {
      // 书签丝带 + 朱红印章
      ctx.save();
      var sw = Math.sin(t * 0.9) * 10;
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.moveTo(920, -10);
      ctx.lineTo(966, -10);
      ctx.bezierCurveTo(970 + sw * 0.3, 180, 960 + sw, 260, 968 + sw, 340);
      ctx.lineTo(944 + sw, 316);
      ctx.lineTo(920 + sw, 342);
      ctx.bezierCurveTo(914 + sw, 260, 924 + sw * 0.3, 180, 920, -10);
      ctx.fill();
      ctx.restore();
      var meta = C.lexicon.getSubjectMeta(state.subject);
      ctx.globalAlpha = p * 0.92;
      drawSeal(ctx, meta.seal || '我', 930, 1360, 96, pal.accent, -0.08);
    }
    ctx.restore();
  }

  // 生命图谱：人体脉络剪影 + 红线脉冲（构图专属，不依赖叠层基因）
  var BODY = {
    head: [540, 330, 88],
    bones: [
      [[540, 420], [540, 470]],
      [[540, 470], [430, 500], [400, 660], [380, 820], [370, 920]],
      [[540, 470], [650, 500], [680, 660], [700, 820], [712, 920]],
      [[540, 470], [540, 640], [540, 820], [540, 870]],
      [[540, 870], [480, 900], [470, 1080], [462, 1260], [456, 1340]],
      [[540, 870], [600, 900], [612, 1080], [620, 1260], [628, 1340]]
    ],
    width: [70, 46, 46, 120, 64, 64]
  };
  var VEINS = (function () {
    var r = srand(1234);
    var out = [];
    function grow(x, y, ang, len, depth) {
      if (depth <= 0 || len < 8) { return; }
      var x2 = x + Math.cos(ang) * len;
      var y2 = y + Math.sin(ang) * len;
      out.push([x, y, x2, y2, depth]);
      grow(x2, y2, ang + (r() - 0.5) * 0.7, len * 0.82, depth - 1);
      if (r() < 0.55) { grow(x2, y2, ang + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5), len * 0.6, depth - 2); }
    }
    for (var b = 0; b < BODY.bones.length; b += 1) {
      var bone = BODY.bones[b];
      for (var i = 0; i < bone.length - 1; i += 1) {
        var a = bone[i];
        var c = bone[i + 1];
        var ang = Math.atan2(c[1] - a[1], c[0] - a[0]);
        for (var k = 0; k < 3; k += 1) {
          var u = r();
          grow(lerp(a[0], c[0], u), lerp(a[1], c[1], u), ang + (r() - 0.5) * 1.6, 26 + r() * 22, 5);
        }
      }
    }
    for (var h = 0; h < 10; h += 1) {
      grow(540 + (r() - 0.5) * 60, 330 + (r() - 0.5) * 60, r() * TAU, 22, 4);
    }
    return out;
  }());

  // 人体外轮廓（右半身，x 为相对中线的偏移）；左半身镜像，二次曲线平滑连接
  var SILHOUETTE = [
    [26, 414], [30, 452], [84, 470], [132, 488], [156, 520], [166, 580], [176, 700], [192, 830],
    [204, 926], [214, 978], [198, 1000], [184, 962], [176, 926], [158, 806], [138, 690], [118, 600],
    [112, 660], [98, 760], [114, 868], [124, 1000], [110, 1140], [114, 1224], [92, 1330], [112, 1366],
    [62, 1372], [56, 1330], [44, 1150], [30, 960], [8, 904], [0, 900]
  ];
  function bodyPath(ctx, ox, oy) {
    var pts = [];
    var i;
    for (i = 0; i < SILHOUETTE.length; i += 1) { pts.push([540 + SILHOUETTE[i][0] + ox, SILHOUETTE[i][1] + oy]); }
    for (i = SILHOUETTE.length - 2; i >= 0; i -= 1) { pts.push([540 - SILHOUETTE[i][0] + ox, SILHOUETTE[i][1] + oy]); }
    ctx.beginPath();
    ctx.moveTo((pts[0][0] + pts[pts.length - 1][0]) / 2, (pts[0][1] + pts[pts.length - 1][1]) / 2);
    for (i = 0; i < pts.length; i += 1) {
      var q = pts[(i + 1) % pts.length];
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + q[0]) / 2, (pts[i][1] + q[1]) / 2);
    }
    ctx.closePath();
    ctx.moveTo(540 + 62 + ox, 342 + oy);
    if (ctx.ellipse) { ctx.ellipse(540 + ox, 342 + oy, 62, 76, 0, 0, TAU); } else { ctx.arc(540 + ox, 342 + oy, 68, 0, TAU); }
  }

  function drawAnatomy(ctx, R, t, env, poses, reveal) {
    var pal = R.palette;
    var body = pal.dark ? pal.accent : pal.accent2;
    var ox = env.px * 6;
    var oy = env.py * 6;
    var breath = 1 + Math.sin(t * 1.1) * 0.004;
    // 柔光人形：低清层填充后放大，边缘自然晕开
    var g = fxCtx;
    g.setTransform(SOFT_K, 0, 0, SOFT_K, 0, 0);
    g.clearRect(0, 0, W, H);
    var bg = g.createLinearGradient(0, 260, 0, 1380);
    bg.addColorStop(0, rgba(body, 0.30));
    bg.addColorStop(0.45, rgba(pal.accent, 0.16));
    bg.addColorStop(1, rgba(body, 0.06));
    g.fillStyle = bg;
    bodyPath(g, 0, 0);
    g.fill();
    ctx.save();
    // 自上而下的显影扫描
    var revealY = 250 + reveal * 1160;
    ctx.beginPath();
    ctx.rect(0, 0, W, revealY);
    ctx.clip();
    ctx.translate(540, 820);
    ctx.scale(breath, breath);
    ctx.translate(-540, -820);
    ctx.drawImage(fxLayer, ox - 10, oy - 10, W + 20, H + 20);
    // 发丝轮廓
    ctx.strokeStyle = rgba(pal.ink, 0.5);
    ctx.lineWidth = 1.6;
    bodyPath(ctx, ox, oy);
    ctx.stroke();
    // 脉络：裁切在身体内部
    bodyPath(ctx, ox, oy);
    ctx.clip();
    ctx.lineCap = 'round';
    var n = Math.floor(VEINS.length * reveal);
    for (var v = 0; v < n; v += 1) {
      var vn = VEINS[v];
      var flick = 0.5 + 0.5 * Math.sin(t * 1.6 - vn[1] * 0.01);
      ctx.strokeStyle = rgba(v % 7 === 0 ? pal.accent : body, (0.12 + vn[4] * 0.07) * (0.7 + flick * 0.3));
      ctx.lineWidth = vn[4] * 0.42;
      ctx.beginPath();
      ctx.moveTo(vn[0] + ox, vn[1] + oy);
      ctx.lineTo(vn[2] + ox, vn[3] + oy);
      ctx.stroke();
    }
    // 心脏位置：一颗跳动的红点
    var bt = beat(t);
    ctx.drawImage(getDot(pal.accent), 556 - 46 - bt * 16 + ox, 600 - 46 - bt * 16 + oy, 92 + bt * 32, 92 + bt * 32);
    ctx.restore();
    // 扫描线
    if (reveal < 1) {
      ctx.save();
      ctx.strokeStyle = rgba(pal.accent, 0.6);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(300, revealY); ctx.lineTo(780, revealY);
      ctx.stroke();
      ctx.restore();
    }

    // 红线 + 游走脉冲
    var slots = R.slots;
    ctx.save();
    for (var s = 0; s < poses.length; s += 1) {
      var pose = poses[s];
      if (!pose || pose.p < 0.6) { continue; }
      var sl = slots[s];
      var ex = sl.side === 'left' ? pose.x + pose.w / 2 : pose.x - pose.w / 2;
      var ey = pose.y;
      var ax = sl.ax + env.px * 6;
      var ay = sl.ay + env.py * 6;
      var mx = sl.side === 'left' ? ax - 70 : ax + 70;
      var lp = clamp((pose.p - 0.6) / 0.4, 0, 1);
      ctx.strokeStyle = rgba(pal.accent, 0.85);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(lerp(ex, mx, lp), lerp(ey, ay, lp));
      if (lp >= 1) { ctx.lineTo(ax, ay); }
      ctx.stroke();
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(ex, ey, 5, 0, TAU);
      ctx.fill();
      if (lp >= 1) {
        ctx.beginPath();
        ctx.arc(ax, ay, 7 + bt * 3, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = rgba(pal.accent, 0.4 * (1 - ((t * 0.8 + s * 0.17) % 1)));
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ax, ay, 8 + ((t * 0.8 + s * 0.17) % 1) * 34, 0, TAU);
        ctx.stroke();
        // 脉冲光点沿线游走
        var u = (t * 0.45 + s * 0.23) % 1;
        var seg1 = u < 0.7;
        var qx = seg1 ? lerp(ex, mx, u / 0.7) : lerp(mx, ax, (u - 0.7) / 0.3);
        var qy = seg1 ? lerp(ey, ay, u / 0.7) : ay;
        ctx.drawImage(getDot(pal.accent), qx - 16, qy - 16, 32, 32);
      }
    }
    ctx.restore();
  }

  function drawLightSweep(ctx, R, t) {
    var craft = R.craft;
    if (craft !== 'glass' && craft !== 'soft' && craft !== 'polaroid' && craft !== 'block') { return; }
    var cyc = (t % 7.5) / 7.5;
    if (cyc > 0.32) { return; }
    var u = cyc / 0.32;
    var x = lerp(-500, W + 500, easeInOutCubic(u));
    ctx.save();
    ctx.globalCompositeOperation = R.palette.dark ? 'screen' : 'soft-light';
    var g = ctx.createLinearGradient(x - 220, 0, x + 220, 300);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,' + (R.palette.dark ? 0.12 : 0.28) + ')');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.translate(0, 0);
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawGrain(ctx, R, t) {
    var tile = getGrain();
    ctx.save();
    ctx.globalAlpha = R.palette.grain;
    ctx.globalCompositeOperation = R.palette.dark ? 'screen' : 'multiply';
    var ox = Math.floor(hash(Math.floor(t * 12)) * 196);
    var oy = Math.floor(hash(Math.floor(t * 12) + 7) * 196);
    var pat = ctx.createPattern(tile, 'repeat');
    ctx.translate(-ox, -oy);
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, W + 196, H + 196);
    ctx.restore();
  }

  function drawDoubleExposure(ctx, R, state, env) {
    if (!state.doubleExp) { return; }
    var ph = heroPhoto(state, R);
    if (!ph) { return; }
    var img = gradedPhoto(ph, R.palette, Math.max(1, state.filter));
    ctx.save();
    ctx.globalAlpha = R.palette.dark ? 0.42 : 0.5;
    ctx.globalCompositeOperation = R.palette.dark ? 'screen' : 'multiply';
    drawCover(ctx, img, -20 + env.px * 10, -20 + env.py * 10, W + 40, H + 40, ph.panX, ph.panY, 1);
    ctx.globalCompositeOperation = 'source-over';
    // 羽化：边缘回到底色
    var vg = ctx.createRadialGradient(540, 760, 260, 540, 760, 900);
    vg.addColorStop(0, rgba(R.palette.bg[0], 0));
    vg.addColorStop(1, rgba(R.palette.bg[R.palette.dark ? 0 : 1], 0.85));
    ctx.globalAlpha = 1;
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // 11. 主入口
  // --------------------------------------------------------------------------
  /**
   * env: { reveal(0..1 入场), origin[x,y], px, py(-1..1 视差), selected(-1),
   *        hideSubject, still(导出静帧时关闭漂浮) }
   */
  function drawPoster(ctx, state, t, envIn) {
    var R = G.resolve(state.genes);
    var env = Object.assign({ reveal: 1, px: 0, py: 0, selected: -1, origin: null }, envIn || {});
    var rv = env.reveal;
    env.titleP = rv >= 1 ? 1 : clamp((rv - 0.45) / 0.4, 0, 1);
    env.overlayP = rv >= 1 ? 1 : clamp((rv - 0.7) / 0.3, 0, 1);
    env.countUp = rv >= 1 ? 1 : clamp((rv - 0.55) / 0.45, 0, 1);
    var n = R.layout.count;
    env.union = unionOf(R.slots, n);

    // Layer 1
    drawSoftBackground(R, t, env.px, env.py);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(softLayer, -16 - env.px * 10, -16 - env.py * 10, W + 32, H + 32);
    ctx.restore();
    drawCrispBackground(ctx, R, t, env.px, env.py);
    drawDoubleExposure(ctx, R, state, env);

    drawTitle(ctx, state, R, t, env);

    // Layer 2
    var poses = [];
    var order = [];
    for (var i = 0; i < n; i += 1) {
      poses.push(cellPose(R, state, i, t, env));
      order.push(i);
    }
    order.sort(function (a, b) { return (R.slots[a].z || 2) - (R.slots[b].z || 2); });

    if (R.layout.id === 'anatomy') {
      drawAnatomy(ctx, R, t, env, poses, rv >= 1 ? 1 : clamp(rv * 1.6, 0, 1));
    }

    for (var oi = 0; oi < order.length; oi += 1) {
      var idx = order[oi];
      var pose = poses[idx];
      if (pose.alpha <= 0) { continue; }
      ctx.save();
      ctx.globalAlpha *= pose.alpha;
      ctx.translate(pose.x, pose.y);
      if (pose.rot) { ctx.rotate(pose.rot); }
      if (pose.sc !== 1) { ctx.scale(pose.sc, pose.sc); }
      var info = drawCraft(ctx, R, state, idx, pose, t, env);
      var textP = rv >= 1 ? 1 : clamp((pose.p - 0.55) / 0.45, 0, 1);
      if (textP > 0) { drawCellLabel(ctx, R, state, idx, pose, info, t, env, textP); }
      if (env.selected >= 0 && env.selected !== idx) {
        ctx.fillStyle = rgba(R.palette.dark ? '#000000' : R.palette.bg[0], 0.5);
        ctx.fillRect(-pose.w / 2 - 14, -pose.h / 2 - 14, pose.w + 28, pose.h + 28 + (R.craft === 'polaroid' && R.layout.id === 'grid9' ? 66 : 0));
      }
      ctx.restore();
    }

    drawLightSweep(ctx, R, t);
    drawOverlay(ctx, R, state, t, env, poses);
    drawSignature(ctx, state, R, env.titleP);

    if (env.selected >= 0 && poses[env.selected]) {
      var sp = poses[env.selected];
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sp.rot);
      var extra = R.craft === 'polaroid' && R.layout.id === 'grid9' ? 66 : 0;
      var ex = -sp.w / 2 - 16;
      var ey = -sp.h / 2 - 16;
      var ew = sp.w + 32;
      var eh = sp.h + 32 + extra;
      ctx.strokeStyle = R.palette.dark ? '#ffffff' : R.palette.ink;
      ctx.lineWidth = 3;
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([14, 10]);
        ctx.lineDashOffset = -t * 40;
      }
      ctx.strokeRect(ex, ey, ew, eh);
      if (typeof ctx.setLineDash === 'function') { ctx.setLineDash([]); }
      ctx.lineWidth = 6;
      var c = 26;
      ctx.beginPath();
      ctx.moveTo(ex, ey + c); ctx.lineTo(ex, ey); ctx.lineTo(ex + c, ey);
      ctx.moveTo(ex + ew - c, ey); ctx.lineTo(ex + ew, ey); ctx.lineTo(ex + ew, ey + c);
      ctx.moveTo(ex + ew, ey + eh - c); ctx.lineTo(ex + ew, ey + eh); ctx.lineTo(ex + ew - c, ey + eh);
      ctx.moveTo(ex + c, ey + eh); ctx.lineTo(ex, ey + eh); ctx.lineTo(ex, ey + eh - c);
      ctx.stroke();
      ctx.restore();
    }

    drawGrain(ctx, R, t);
    return { R: R, poses: poses };
  }

  /** 命中测试：返回点 (x,y)（海报坐标）下最上层的格子序号 */
  function hitTest(state, x, y) {
    var R = G.resolve(state.genes);
    var best = -1;
    var bestZ = -1;
    var extra = R.craft === 'polaroid' && R.layout.id === 'grid9' ? 66 : 0;
    for (var i = 0; i < R.layout.count; i += 1) {
      var s = R.slots[i];
      var pad = 12;
      var labelPad = s.label === 'below' ? 70 : 0;
      if (x >= s.x - pad && x <= s.x + s.w + pad && y >= s.y - pad && y <= s.y + s.h + pad + Math.max(extra, labelPad)) {
        if ((s.z || 2) >= bestZ) { best = i; bestZ = s.z || 2; }
      }
    }
    return best;
  }

  function titleHit(state, x, y) {
    return y > 90 && y < 300;
  }

  C.render = {
    W: W,
    H: H,
    FONT: FONT,
    font: font,
    drawPoster: drawPoster,
    hitTest: hitTest,
    titleHit: titleHit,
    subjectAnchor: subjectAnchor,
    forgetPhoto: forgetPhoto,
    gradedPhoto: gradedPhoto,
    drawCover: drawCover,
    drawSeal: drawSeal,
    beat: beat,
    util: {
      clamp: clamp, lerp: lerp, easeOutCubic: easeOutCubic, easeOutExpo: easeOutExpo,
      easeInOutCubic: easeInOutCubic, easeOutBack: easeOutBack, hash: hash, srand: srand,
      rgba: rgba, mix: mix, chars: chars, makeCanvas: makeCanvas, fitFont: fitFont,
      drawSpaced: drawSpaced, getGrain: getGrain, getDot: getDot, heartPath: heartPath
    }
  };
}(window));

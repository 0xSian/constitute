/* ============================================================================
 * 05-splash.js — 开屏仪式：墨字「我」洇开 → 九帧快闪 → 光圈揭幕 + 主词归位
 * 同一套时间线复用于：实时开屏（全屏叠层）、Live 实况 MP4 录制、两图悬念封面。
 * 叠层只负责“遮罩与主词”，海报本体始终由 render.drawPoster 绘制（所见即所得）。
 * ============================================================================ */
(function (global) {
  'use strict';

  var C = global.Constitute;
  var Rn = C.render;
  var G = C.genes;
  var U = Rn.util;
  var clamp = U.clamp;
  var lerp = U.lerp;
  var rgba = U.rgba;
  var mix = U.mix;

  var T = {
    fadeIn: 180,
    inkStart: 160,
    inkEnd: 1050,
    cutStart: 1080,
    cutLen: 96,
    cuts: 9,
    revealStart: 1960,
    revealEnd: 2760,
    flyEnd: 2820,
    total: 3500
  };

  var PAPER = '#f3eee4';
  var BLOTS = [
    [0.02, -0.06, 0.00], [-0.22, -0.18, 0.10], [0.24, 0.12, 0.16],
    [-0.12, 0.26, 0.24], [0.18, -0.28, 0.30], [-0.3, 0.06, 0.36]
  ];

  // --------------------------------------------------------------------------
  // 字形缓存：白色毛笔字 + 低清晕影（用于失焦→合焦）
  // --------------------------------------------------------------------------
  var glyphCache = {};
  function glyph(text, fam, px) {
    var key = text + '|' + fam + '|' + px;
    if (glyphCache[key]) { return glyphCache[key]; }
    var size = Math.ceil(px * 1.5);
    var c = U.makeCanvas(size, size);
    var g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = Rn.font(fam, px, fam === 'song' ? '900' : '');
    g.fillText(text, size / 2, size / 2 + px * 0.04);
    var blur = U.makeCanvas(Math.max(8, Math.round(size / 10)), Math.max(8, Math.round(size / 10)));
    var bg = blur.getContext('2d');
    bg.imageSmoothingEnabled = true;
    bg.drawImage(c, 0, 0, blur.width, blur.height);
    var keys = Object.keys(glyphCache);
    if (keys.length > 10) { delete glyphCache[keys[0]]; }
    glyphCache[key] = { c: c, blur: blur, size: size };
    return glyphCache[key];
  }

  var work = null;
  function workCanvas(size) {
    if (!work || work.width < size) { work = U.makeCanvas(size, size); }
    return work;
  }

  var sealCanvas = null;
  function seal(color) {
    if (!sealCanvas || sealCanvas._c !== color) {
      sealCanvas = U.makeCanvas(160, 160);
      Rn.drawSeal(sealCanvas.getContext('2d'), '构成', 80, 80, 120, color, -0.06);
      sealCanvas._c = color;
    }
    return sealCanvas;
  }

  /** 墨洇：多个墨点以不同时差扩散成字，边缘羽化 */
  function drawInkGlyph(ctx, gl, cx, cy, drawSize, p, color, alpha) {
    if (p <= 0 || alpha <= 0) { return; }
    var s = gl.size;
    var wc = workCanvas(s);
    var w = wc.getContext('2d');
    w.setTransform(1, 0, 0, 1, 0, 0);
    w.globalCompositeOperation = 'source-over';
    w.clearRect(0, 0, wc.width, wc.height);
    if (p < 1) {
      for (var i = 0; i < BLOTS.length; i += 1) {
        var b = BLOTS[i];
        var q = clamp((p - b[2]) / (1 - b[2]) * 1.15, 0, 1);
        if (q <= 0) { continue; }
        var r = s * (0.06 + 0.62 * U.easeOutCubic(q));
        var bx = s / 2 + b[0] * s;
        var by = s / 2 + b[1] * s;
        var gr = w.createRadialGradient(bx, by, r * 0.55, bx, by, r);
        gr.addColorStop(0, 'rgba(0,0,0,1)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        w.fillStyle = gr;
        w.fillRect(bx - r, by - r, r * 2, r * 2);
      }
      w.globalCompositeOperation = 'source-in';
    }
    w.drawImage(gl.c, 0, 0);
    w.globalCompositeOperation = 'source-in';
    w.fillStyle = color;
    w.fillRect(0, 0, s, s);

    var k = drawSize / s;
    var focus = U.easeOutCubic(clamp(p * 1.25, 0, 1));
    ctx.save();
    ctx.globalAlpha = alpha * (1 - focus) * 0.9;
    ctx.imageSmoothingEnabled = true;
    // 失焦晕影：低清字形放大
    ctx.drawImage(gl.blur, cx - drawSize * 0.58, cy - drawSize * 0.58, drawSize * 1.16, drawSize * 1.16);
    ctx.globalAlpha = alpha * focus;
    var grow = 1 + (1 - focus) * 0.06;
    ctx.drawImage(wc, 0, 0, s, s, cx - s * k * grow / 2, cy - s * k * grow / 2, s * k * grow, s * k * grow);
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // 快闪：九帧色场 × 词 × 字体 × 「我」差值反色
  // --------------------------------------------------------------------------
  function cutPlan(state) {
    var R = G.resolve(state.genes);
    var pal = R.palette;
    var words = [];
    for (var i = 0; i < state.slots.length && words.length < 9; i += 1) {
      if (state.slots[i] && state.slots[i].title) { words.push(state.slots[i].title); }
    }
    while (words.length < 9) { words.push('光'); }
    var photos = [];
    for (var j = 0; j < state.slots.length; j += 1) {
      if (state.slots[j] && state.slots[j].photo) { photos.push(state.slots[j].photo); }
    }
    var fields = [pal.accent, pal.shade, pal.light, pal.bg[2], '#0b0b0e', pal.accent2, pal.bg[1], PAPER, pal.bg[0]];
    var faces = ['song', 'brush', 'latin', 'hand', 'grid', 'song', 'photo', 'brush', 'latin'];
    return { R: R, pal: pal, words: words, photos: photos, fields: fields, faces: faces };
  }

  function lum(hex) {
    var h = String(hex).replace('#', '');
    if (h.length !== 6) { return 0.5; }
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    return (r * 0.299 + g * 0.587 + b * 0.114) / 255;
  }

  function drawCut(ctx, w, h, plan, idx, local, state) {
    var field = plan.fields[idx % plan.fields.length];
    var face = plan.faces[idx % plan.faces.length];
    var word = plan.words[idx % plan.words.length];
    var dark = lum(field) < 0.5;
    var ink = dark ? PAPER : '#0b0b0e';
    var m = Math.min(w, h);
    var jitter = (U.hash(idx * 13 + 1) - 0.5);
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var zoom = 1 + local * 0.06;
    ctx.translate(w / 2 + jitter * w * 0.08, h / 2 + (U.hash(idx * 7 + 3) - 0.5) * h * 0.1);
    ctx.scale(zoom, zoom);
    if (face === 'grid') {
      ctx.strokeStyle = rgba(plan.pal.accent, 0.9);
      ctx.lineWidth = Math.max(1, m * 0.004);
      var gs = m * 0.82;
      for (var g = 0; g <= 3; g += 1) {
        ctx.beginPath();
        ctx.moveTo(-gs / 2 + gs * g / 3, -gs / 2); ctx.lineTo(-gs / 2 + gs * g / 3, gs / 2);
        ctx.moveTo(-gs / 2, -gs / 2 + gs * g / 3); ctx.lineTo(gs / 2, -gs / 2 + gs * g / 3);
        ctx.stroke();
      }
      var lit = Math.floor(U.hash(idx + Math.floor(local * 3)) * 9);
      ctx.fillStyle = plan.pal.accent;
      ctx.fillRect(-gs / 2 + (lit % 3) * gs / 3, -gs / 2 + Math.floor(lit / 3) * gs / 3, gs / 3, gs / 3);
    } else if (face === 'photo' && plan.photos.length) {
      var ph = plan.photos[idx % plan.photos.length];
      var img = Rn.gradedPhoto(ph, plan.pal, 2) || ph.img;
      ctx.restore();
      ctx.save();
      Rn.drawCover(ctx, img, 0, 0, w, h, ph.panX, ph.panY, (ph.zoom || 1) * (1.15 + local * 0.08));
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = rgba(plan.pal.shade, 0.35);
      ctx.fillRect(0, 0, w, h);
    } else if (face === 'latin') {
      ctx.fillStyle = ink;
      ctx.font = Rn.font('latin', m * 0.62, 'italic 500');
      ctx.fillText('N\u00ba' + (idx < 9 ? '0' : '') + (idx + 1), 0, -m * 0.02);
      ctx.font = Rn.font('song', m * 0.05, '900');
      ctx.fillText(word, 0, m * 0.36);
    } else {
      var fam = face === 'photo' ? 'brush' : face;
      var n = U.chars(word).length;
      var size = Math.min(m * 0.9 / Math.max(1, n) * 1.05, h * 0.5);
      ctx.font = Rn.font(fam, size, fam === 'song' ? '900' : '');
      if (idx % 3 === 0) {
        // 套色错版
        ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
        ctx.fillStyle = dark ? '#ff2b4e' : '#00a0e9';
        ctx.fillText(word, -m * 0.012, 0);
        ctx.fillStyle = dark ? '#2ad4ff' : '#e6007e';
        ctx.fillText(word, m * 0.012, m * 0.004);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = ink;
      ctx.fillText(word, 0, 0);
    }
    ctx.restore();
    // 扫描切片：两条水平错位条
    var sy = (U.hash(idx * 31) * 0.7 + 0.15) * h;
    var sh = h * 0.035;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.drawImage(ctx.canvas, 0, sy * (ctx.canvas.height / h), ctx.canvas.width, sh * (ctx.canvas.height / h), w * 0.03 * (jitter > 0 ? 1 : -1), sy, w, sh);
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // 海报入场参数：交给 drawPoster 的 env
  // --------------------------------------------------------------------------
  function posterEnv(ms) {
    var reveal = clamp((ms - T.revealStart) / (T.total - 300 - T.revealStart), 0, 1);
    return {
      reveal: reveal >= 1 ? 1 : reveal,
      origin: [540, 800],
      hideSubject: ms < T.flyEnd - 60
    };
  }

  /**
   * 叠层：ctx 已缩放到“舞台坐标”（w × h）；rect 为海报在舞台中的位置 {x,y,w,h}
   * 返回 false 表示仪式已结束、叠层不再需要。
   */
  function drawOverlay(ctx, w, h, rect, state, ms, opts) {
    if (ms >= T.total) { return false; }
    opts = opts || {};
    var plan = cutPlan(state);
    var pal = plan.pal;
    var m = Math.min(w, h);
    var cx = rect.x + rect.w / 2;
    var cy = rect.y + rect.h * 0.5;
    var gSize = Math.round(Math.min(m * 0.5, 420) * (opts.glyphScale || 1));
    var subject = state.subject || '我';
    var start = '我';
    var k = rect.w / G.W;
    var R = plan.R;

    ctx.save();
    if (ms < T.cutStart) {
      // 1. 暗场 + 墨字
      var dark = '#08080a';
      ctx.fillStyle = mix(dark, pal.shade, 0.35);
      ctx.fillRect(0, 0, w, h);
      var fog = ctx.createRadialGradient(cx, cy, 0, cx, cy, m * (0.3 + ms / 2400));
      fog.addColorStop(0, rgba(pal.accent, 0.18 * clamp(ms / 600, 0, 1)));
      fog.addColorStop(1, rgba(pal.accent, 0));
      ctx.fillStyle = fog;
      ctx.fillRect(0, 0, w, h);
      var p = clamp((ms - T.inkStart) / (T.inkEnd - T.inkStart - 250), 0, 1);
      var gl = glyph(start, 'brush', 360);
      drawInkGlyph(ctx, gl, cx, cy, gSize * 1.5, p, PAPER, 1);
      // 墨点飞溅
      var sp = clamp((ms - T.inkStart - 80) / 500, 0, 1);
      if (sp > 0) {
        var r = U.srand(9);
        ctx.fillStyle = rgba(PAPER, 0.85 * (1 - clamp((ms - 900) / 180, 0, 1)));
        for (var i = 0; i < 14; i += 1) {
          var a = r() * Math.PI * 2;
          var dist = gSize * (0.45 + r() * 0.5) * U.easeOutExpo(sp);
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, (r() * 3 + 0.6) * m / 400, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // 朱印落款
      var st = clamp((ms - 720) / 160, 0, 1);
      if (st > 0) {
        var sc = lerp(1.8, 1, U.easeOutCubic(st));
        var ss = gSize * 0.24 * sc;
        ctx.globalAlpha = st;
        ctx.drawImage(seal('#c8322b'), cx + gSize * 0.42 - ss / 2, cy + gSize * 0.46 - ss / 2, ss, ss);
        ctx.globalAlpha = 1;
      }
      // 细字幕
      var cap = clamp((ms - 600) / 300, 0, 1);
      if (cap > 0) {
        ctx.fillStyle = rgba(PAPER, 0.62 * cap);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = Rn.font('latin', m * 0.034, 'italic 500');
        U.drawSpaced(ctx, 'what am i made of', cx, cy + gSize * 0.92, m * 0.006, 'center');
      }
      if (ms < T.fadeIn) {
        ctx.fillStyle = 'rgba(0,0,0,' + (1 - ms / T.fadeIn) + ')';
        ctx.fillRect(0, 0, w, h);
      }
    } else if (ms < T.revealStart) {
      // 2. 快闪
      var ci = Math.min(T.cuts - 1, Math.floor((ms - T.cutStart) / T.cutLen));
      var local = ((ms - T.cutStart) % T.cutLen) / T.cutLen;
      drawCut(ctx, w, h, plan, ci, local, state);
      var label = ci >= T.cuts - 2 ? subject : start;
      var fam = ci % 2 ? R.typo === 'hand' ? 'hand' : 'song' : 'brush';
      var lg = glyph(label, fam, 300);
      var pulse = 1 + (ci % 2 ? 0.12 : -0.04) + local * 0.04;
      var n = U.chars(label).length;
      var ds = gSize * 1.5 * pulse / Math.max(1, n * 0.72);
      ctx.globalCompositeOperation = 'difference';
      ctx.drawImage(lg.c, cx - ds / 2, cy - ds / 2, ds, ds);
      ctx.globalCompositeOperation = 'source-over';
      if (ci === T.cuts - 1) {
        ctx.fillStyle = 'rgba(255,255,255,' + (local * 0.6) + ')';
        ctx.fillRect(0, 0, w, h);
      }
    } else {
      // 3. 光圈揭幕：外侧色场，内侧透出海报
      var rp = clamp((ms - T.revealStart) / (T.revealEnd - T.revealStart), 0, 1);
      var e = U.easeInOutCubic(rp);
      var maxR = Math.sqrt(w * w + h * h);
      var rad = e * maxR;
      var outA = 1 - clamp((ms - T.revealEnd) / 200, 0, 1);
      if (outA > 0) {
        ctx.globalAlpha = outA;
        ctx.fillStyle = mix('#08080a', pal.shade, 0.35);
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.arc(cx, cy, rad, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
        // 冲击环
        for (var ri = 0; ri < 2; ri += 1) {
          var rr = rad - ri * m * 0.05;
          if (rr <= 0) { continue; }
          ctx.strokeStyle = rgba(ri ? pal.accent2 : pal.accent, (1 - rp) * (ri ? 0.5 : 0.9));
          ctx.lineWidth = m * (0.018 - ri * 0.008) * (1 - rp * 0.6);
          ctx.beginPath();
          ctx.arc(cx, cy, rr, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      // 白闪余晖
      var flash = 1 - clamp((ms - T.revealStart) / 220, 0, 1);
      if (flash > 0) {
        ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.6) + ')';
        ctx.fillRect(0, 0, w, h);
      }
      // 主词飞向标题位
      var anc = Rn.subjectAnchor(state, R);
      var tx = rect.x + anc.x * k;
      var ty = rect.y + anc.y * k;
      var fp = U.easeInOutCubic(clamp((ms - T.revealStart) / (T.flyEnd - T.revealStart), 0, 1));
      var nn = U.chars(subject).length;
      var fromS = gSize * 1.5 / Math.max(1, nn * 0.72);
      var titleFam = R.typo === 'brush' ? 'brush' : (R.typo === 'hand' ? 'hand' : 'song');
      var toS = anc.size * k * 1.5;
      var ds2 = lerp(fromS, toS, fp);
      var arc = Math.sin(fp * Math.PI) * m * 0.08;
      var gx = lerp(cx, tx, fp) + arc * 0.4;
      var gy = lerp(cy, ty, fp) - arc;
      var land = clamp((ms - T.flyEnd + 60) / 260, 0, 1);
      var gA = 1 - land;
      if (gA > 0) {
        var col = R.palette.dark ? R.palette.ink : (fp > 0.5 ? R.palette.ink : PAPER);
        var g1 = glyph(subject, 'brush', 300);
        var g2 = glyph(subject, titleFam, 300);
        drawTinted(ctx, g1, gx, gy, ds2, col, gA * (1 - fp));
        drawTinted(ctx, g2, gx, gy, ds2, col, gA * fp);
      }
      if (land > 0 && land < 1) {
        // 落位涟漪
        ctx.strokeStyle = rgba(R.palette.accent, (1 - land) * 0.8);
        ctx.lineWidth = Math.max(1, m * 0.004);
        ctx.beginPath();
        ctx.arc(tx, ty, toS * (0.4 + land * 0.9), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
    return true;
  }

  function drawTinted(ctx, gl, x, y, size, color, alpha) {
    if (alpha <= 0.01) { return; }
    var s = gl.size;
    var wc = workCanvas(s);
    var w = wc.getContext('2d');
    w.setTransform(1, 0, 0, 1, 0, 0);
    w.globalCompositeOperation = 'source-over';
    w.clearRect(0, 0, wc.width, wc.height);
    w.drawImage(gl.c, 0, 0);
    w.globalCompositeOperation = 'source-in';
    w.fillStyle = color;
    w.fillRect(0, 0, s, s);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(wc, 0, 0, s, s, x - size / 2, y - size / 2, size, size);
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // 悬念封面（两图叙事第 1 张 / Live 封面）
  // --------------------------------------------------------------------------
  function renderCover(state, cw, chh) {
    var c = U.makeCanvas(cw, chh);
    var ctx = c.getContext('2d');
    var rect = { x: 0, y: 0, w: cw, h: chh };
    drawOverlay(ctx, cw, chh, rect, state, 1000, { glyphScale: 1.05 });
    var m = Math.min(cw, chh);
    ctx.fillStyle = rgba(PAPER, 0.9);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = Rn.font('song', m * 0.05, '900');
    U.drawSpaced(ctx, '由什么构成？', cw / 2, chh * 0.86, m * 0.012, 'center');
    ctx.fillStyle = rgba(PAPER, 0.5);
    ctx.font = Rn.font('song', m * 0.026, '900');
    U.drawSpaced(ctx, '答案在下一张', cw / 2, chh * 0.91, m * 0.01, 'center');
    return c;
  }

  // --------------------------------------------------------------------------
  // Live 实况：离屏 720 × 960 录制完整仪式 + 呼吸尾段
  // --------------------------------------------------------------------------
  function pickMime() {
    if (typeof global.MediaRecorder === 'undefined' || !global.MediaRecorder.isTypeSupported) { return ''; }
    var list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4;codecs=h264', 'video/mp4'];
    for (var i = 0; i < list.length; i += 1) {
      if (global.MediaRecorder.isTypeSupported(list[i])) { return list[i]; }
    }
    return '';
  }

  function canRecordLive() {
    var cv = document.createElement('canvas');
    return !!(pickMime() && typeof cv.captureStream === 'function');
  }

  function blobToDataUri(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }

  function recordLive(state, onProgress) {
    var mime = pickMime();
    if (!mime) { return Promise.resolve(null); }
    var w = 720;
    var h = 960;
    var cv = U.makeCanvas(w, h);
    if (typeof cv.captureStream !== 'function') { return Promise.resolve(null); }
    var ctx = cv.getContext('2d');
    var total = T.total + 1300;
    return new Promise(function (resolve) {
      var stream;
      var rec;
      var chunks = [];
      try {
        stream = cv.captureStream(30);
        rec = new global.MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
      } catch (e) {
        resolve(null);
        return;
      }
      rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) { chunks.push(ev.data); } };
      rec.onstop = function () {
        if (!chunks.length) { resolve(null); return; }
        blobToDataUri(new Blob(chunks, { type: 'video/mp4' })).then(resolve, function () { resolve(null); });
      };
      var t0 = 0;
      var rect = { x: 0, y: 0, w: w, h: h };
      function frame(now) {
        if (!t0) { t0 = now; }
        var ms = now - t0;
        ctx.setTransform(w / G.W, 0, 0, h / G.H, 0, 0);
        var env = posterEnv(ms);
        Rn.drawPoster(ctx, state, ms / 1000 + 2, env);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        drawOverlay(ctx, w, h, rect, state, ms, { glyphScale: 1 });
        if (onProgress) { onProgress(clamp(ms / total, 0, 1)); }
        if (ms < total) {
          global.requestAnimationFrame(frame);
        } else {
          try { rec.stop(); } catch (e) { resolve(null); }
        }
      }
      try { rec.start(250); } catch (e2) { resolve(null); return; }
      global.requestAnimationFrame(frame);
    });
  }

  C.splash = {
    T: T,
    posterEnv: posterEnv,
    drawOverlay: drawOverlay,
    renderCover: renderCover,
    recordLive: recordLive,
    canRecordLive: canRecordLive
  };
}(window));

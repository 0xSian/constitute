/* ============================================================================
 * 04-canvas-art.js — 三层活态艺术渲染器 + 高清海报/封面/Live 实况导出引擎（ES2017）
 * 统一驱动实时背景层、破格前景层与 1080x1440 高清离屏导出，保证所见即所得。
 * ============================================================================ */
(function (global) {
  'use strict';

  global.Constitute = global.Constitute || {};

  // --------------------------------------------------------------------------
  // 1. 预生成细腻胶片噪点纹理瓦片（一次生成，全程零分配复用）
  // --------------------------------------------------------------------------
  var grainCanvas = null;

  function getGrainTile() {
    if (grainCanvas) {
      return grainCanvas;
    }
    var c = document.createElement('canvas');
    c.width = 220;
    c.height = 220;
    var ctx = c.getContext('2d');
    if (ctx) {
      var img = ctx.createImageData(c.width, c.height);
      var data = img.data;
      var seed = 42193;
      for (var i = 0; i < data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) & 0xffffffff;
        var v = (seed >>> 24) & 255;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    }
    grainCanvas = c;
    return c;
  }

  function stampFilmGrain(ctx, w, h, alpha, t) {
    if (alpha <= 0) {
      return;
    }
    var tile = getGrainTile();
    var step = Math.floor(t * 8);
    var ox = -((step * 37) % 110);
    var oy = -((step * 53) % 110);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (ctx.globalCompositeOperation !== undefined) {
      ctx.globalCompositeOperation = 'overlay';
    }
    var pat = ctx.createPattern(tile, 'repeat');
    if (pat) {
      ctx.translate(ox, oy);
      ctx.fillStyle = pat;
      ctx.fillRect(-ox, -oy, w + 120, h + 120);
    }
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // 2. 拼图咬合路径生成器（SVG d 属性 + Canvas2D 路径双用）
  // --------------------------------------------------------------------------
  function getPieceTabEdges(row, col) {
    var tabs = global.Constitute.genes.JIGSAW_TABS;
    return {
      top: row === 0 ? 0 : -tabs.hTabs[row - 1][col],
      bottom: row === 2 ? 0 : tabs.hTabs[row][col],
      left: col === 0 ? 0 : -tabs.vTabs[row][col - 1],
      right: col === 2 ? 0 : tabs.vTabs[row][col]
    };
  }

  /**
   * 在 Canvas2D 上描绘一块带真实凹凸圆头的拼图路径
   */
  function traceJigsawCanvasPath(ctx, x, y, w, h, row, col) {
    var e = getPieceTabEdges(row, col);
    var kw = w * 0.20;
    var kh = h * 0.20;

    ctx.beginPath();
    ctx.moveTo(x, y);

    // Top edge (left -> right)
    if (e.top === 0) {
      ctx.lineTo(x + w, y);
    } else {
      var td = -e.top * kh;
      ctx.lineTo(x + w * 0.36, y);
      ctx.bezierCurveTo(x + w * 0.33, y + td * 0.2, x + w * 0.28, y + td, x + w * 0.50, y + td);
      ctx.bezierCurveTo(x + w * 0.72, y + td, x + w * 0.67, y + td * 0.2, x + w * 0.64, y);
      ctx.lineTo(x + w, y);
    }

    // Right edge (top -> bottom)
    if (e.right === 0) {
      ctx.lineTo(x + w, y + h);
    } else {
      var rd = e.right * kw;
      ctx.lineTo(x + w, y + h * 0.36);
      ctx.bezierCurveTo(x + w + rd * 0.2, y + h * 0.33, x + w + rd, y + h * 0.28, x + w + rd, y + h * 0.50);
      ctx.bezierCurveTo(x + w + rd, y + h * 0.72, x + w + rd * 0.2, y + h * 0.67, x + w, y + h * 0.64);
      ctx.lineTo(x + w, y + h);
    }

    // Bottom edge (right -> left)
    if (e.bottom === 0) {
      ctx.lineTo(x, y + h);
    } else {
      var bd = e.bottom * kh;
      ctx.lineTo(x + w * 0.64, y + h);
      ctx.bezierCurveTo(x + w * 0.67, y + h + bd * 0.2, x + w * 0.72, y + h + bd, x + w * 0.50, y + h + bd);
      ctx.bezierCurveTo(x + w * 0.28, y + h + bd, x + w * 0.33, y + h + bd * 0.2, x + w * 0.36, y + h);
      ctx.lineTo(x, y + h);
    }

    // Left edge (bottom -> top)
    if (e.left === 0) {
      ctx.lineTo(x, y);
    } else {
      var ld = -e.left * kw;
      ctx.lineTo(x, y + h * 0.64);
      ctx.bezierCurveTo(x + ld * 0.2, y + h * 0.67, x + ld, y + h * 0.72, x + ld, y + h * 0.50);
      ctx.bezierCurveTo(x + ld, y + h * 0.28, x + ld * 0.2, y + h * 0.33, x, y + h * 0.36);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  /**
   * 生成归一化的 SVG clipPath d 字符串（坐标空间：0..1 宽，0..1 高，外扩凸头占 ±0.22）
   */
  function buildJigsawSvgPath(row, col) {
    var e = getPieceTabEdges(row, col);
    // 为了在 objectBoundingBox 之外显示凸头，使用偏移后的局部坐标（实际矩形位于 [0.22..1.22]）
    var ox = 0.22;
    var oy = 0.22;
    var s = 1.0;
    var k = 0.20;
    var d = ['M', ox, oy];

    if (e.top === 0) {
      d.push('L', ox + s, oy);
    } else {
      var td = -e.top * k;
      d.push('L', ox + 0.36, oy);
      d.push('C', ox + 0.33, oy + td * 0.2, ox + 0.28, oy + td, ox + 0.50, oy + td);
      d.push('C', ox + 0.72, oy + td, ox + 0.67, oy + td * 0.2, ox + 0.64, oy);
      d.push('L', ox + s, oy);
    }

    if (e.right === 0) {
      d.push('L', ox + s, oy + s);
    } else {
      var rd = e.right * k;
      d.push('L', ox + s, oy + 0.36);
      d.push('C', ox + s + rd * 0.2, oy + 0.33, ox + s + rd, oy + 0.28, ox + s + rd, oy + 0.50);
      d.push('C', ox + s + rd, oy + 0.72, ox + s + rd * 0.2, oy + 0.67, ox + s, oy + 0.64);
      d.push('L', ox + s, oy + s);
    }

    if (e.bottom === 0) {
      d.push('L', ox, oy + s);
    } else {
      var bd = e.bottom * k;
      d.push('L', ox + 0.64, oy + s);
      d.push('C', ox + 0.67, oy + s + bd * 0.2, ox + 0.72, oy + s + bd, ox + 0.50, oy + s + bd);
      d.push('C', ox + 0.28, oy + s + bd, ox + 0.33, oy + s + bd * 0.2, ox + 0.36, oy + s);
      d.push('L', ox, oy + s);
    }

    if (e.left === 0) {
      d.push('L', ox, oy);
    } else {
      var ld = -e.left * k;
      d.push('L', ox, oy + 0.64);
      d.push('C', ox + ld * 0.2, oy + 0.67, ox + ld, oy + 0.72, ox + ld, oy + 0.50);
      d.push('C', ox + ld, oy + 0.28, ox + ld * 0.2, oy + 0.33, ox, oy + 0.36);
      d.push('L', ox, oy);
    }
    d.push('Z');
    return d.join(' ');
  }

  // --------------------------------------------------------------------------
  // 3. 底景氛围与图腾渲染层（Layer 1）
  // --------------------------------------------------------------------------
  function drawSilkAtmosphere(ctx, w, h, atm, t, px, py) {
    var c = atm.silkColors;
    var baseGrad = ctx.createLinearGradient(0, 0, w, h);
    baseGrad.addColorStop(0, c[0]);
    baseGrad.addColorStop(0.45, c[1]);
    baseGrad.addColorStop(1, c[4]);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // 流动丝绸斜向柔光带
    ctx.save();
    ctx.translate(px * w * 0.025, py * h * 0.025);
    for (var i = 0; i < 4; i += 1) {
      var phase = t * (0.42 + i * 0.13) + i * 1.65;
      var cx = w * (0.18 + i * 0.24) + Math.sin(phase) * w * 0.14;
      var cy = h * (0.16 + i * 0.22) + Math.cos(phase * 0.85) * h * 0.12;
      var rad = Math.max(w, h) * (0.42 + (i % 2) * 0.14);
      var g = ctx.createRadialGradient(cx, cy, rad * 0.04, cx, cy, rad);
      g.addColorStop(0, i % 2 === 0 ? c[3] : c[2]);
      g.addColorStop(0.42, c[2]);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = i % 2 === 0 ? 0.56 : 0.44;
      ctx.fillStyle = g;
      ctx.fillRect(-w * 0.1, -h * 0.1, w * 1.2, h * 1.2);
    }

    // 丝绸折痕斜向柔焦波纹（柔和连续丝绸质感，无生硬硬边）
    ctx.save();
    ctx.shadowBlur = w * 0.14;
    for (var k = 0; k < 3; k += 1) {
      var p2 = t * 0.35 + k * 2.1;
      ctx.globalAlpha = k === 1 ? 0.28 : 0.22;
      ctx.shadowColor = k === 1 ? c[3] : c[0];
      ctx.beginPath();
      ctx.moveTo(-w * 0.15, h * (0.28 + k * 0.28) + Math.sin(p2) * h * 0.05);
      ctx.bezierCurveTo(
        w * 0.32, h * (0.14 + k * 0.25) + Math.cos(p2) * h * 0.07,
        w * 0.68, h * (0.46 + k * 0.24) - Math.sin(p2) * h * 0.06,
        w * 1.15, h * (0.20 + k * 0.28)
      );
      ctx.lineWidth = w * 0.19;
      ctx.strokeStyle = k === 1 ? c[3] : c[0];
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  function drawCloudAtmosphere(ctx, w, h, atm, t, px, py, state) {
    var c = atm.silkColors;
    var bg = ctx.createLinearGradient(0, 0, w * 0.2, h);
    bg.addColorStop(0, c[0]);
    bg.addColorStop(0.55, c[1]);
    bg.addColorStop(1, c[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 飘移云海光晕
    ctx.save();
    ctx.translate(px * w * 0.02, py * h * 0.02);
    for (var i = 0; i < 6; i += 1) {
      var phase = t * 0.22 + i * 1.15;
      var cx = w * ((i * 0.23) % 1.0) + Math.sin(phase) * w * 0.08;
      var cy = h * (0.12 + i * 0.16) + Math.cos(phase * 0.7) * h * 0.03;
      var rx = w * (0.36 + (i % 3) * 0.12);
      var g = ctx.createRadialGradient(cx, cy, rx * 0.08, cx, cy, rx);
      g.addColorStop(0, c[3]);
      g.addColorStop(0.6, c[4]);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.62;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    // 杀手级细节：双重曝光背景叠影（把中心照或首张实拍柔焦羽化融进云海，如 image.png）
    if (state && state.doubleExposure) {
      var heroPhoto = getHeroPhotoImage(state);
      if (heroPhoto) {
        drawDoubleExposurePhoto(ctx, w, h, heroPhoto, atm, px, py);
      } else {
        // 未传图时呈现极淡的梦境水平面微光呼吸
        ctx.save();
        var hz = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.04, w * 0.5, h * 0.42, w * 0.48);
        hz.addColorStop(0, 'rgba(255,255,255,0.45)');
        hz.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = hz;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    }
  }

  function getHeroPhotoImage(state) {
    if (!state || !state.photos) {
      return null;
    }
    if (state.panoramicPhoto && state.panoramicPhoto.img) {
      return state.panoramicPhoto.img;
    }
    var preferred = [4, 8, 0, 1, 2, 3, 5, 6, 7, 9];
    for (var i = 0; i < preferred.length; i += 1) {
      var p = state.photos[preferred[i]];
      if (p && p.img) {
        return p.img;
      }
    }
    return null;
  }

  function drawDoubleExposurePhoto(ctx, w, h, img, atm, px, py) {
    ctx.save();
    ctx.translate(px * w * 0.015, py * h * 0.015);
    var scale = Math.max(w / img.width, h / img.height) * 1.06;
    var dw = img.width * scale;
    var dh = img.height * scale;
    var dx = (w - dw) * 0.5;
    var dy = (h - dh) * 0.44;
    ctx.globalAlpha = atm.isDark ? 0.24 : 0.22;
    ctx.drawImage(img, dx, dy, dw, dh);

    // 边缘柔焦云雾融合罩
    var mask = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.16, w * 0.5, h * 0.48, w * 0.65);
    mask.addColorStop(0, 'rgba(255,255,255,0)');
    mask.addColorStop(1, atm.bgBase);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function drawDreamAtmosphere(ctx, w, h, atm, t, px, py) {
    var c = atm.silkColors;
    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, c[0]);
    bg.addColorStop(0.5, c[1]);
    bg.addColorStop(1, c[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 中心巨大的奶油薄荷光晕剪影（呼应 IMG_7583）
    ctx.save();
    ctx.translate(px * w * 0.02, py * h * 0.02);
    var pulse = 1 + Math.sin(t * 1.1) * 0.03;
    var gx = w * 0.49;
    var gy = h * 0.43;
    var r = w * 0.36 * pulse;
    var aura = ctx.createRadialGradient(gx, gy, r * 0.15, gx, gy, r);
    aura.addColorStop(0, 'rgba(92, 244, 152, 0.52)');
    aura.addColorStop(0.62, 'rgba(130, 240, 178, 0.36)');
    aura.addColorStop(1, 'rgba(130, 240, 178, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fill();

    // 淡青蓝云雾漫射
    var g2 = ctx.createRadialGradient(w * 0.85, h * 0.68, w * 0.04, w * 0.85, h * 0.68, w * 0.42);
    g2.addColorStop(0, 'rgba(195, 245, 255, 0.65)');
    g2.addColorStop(1, 'rgba(195, 245, 255, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function drawHeartAtmosphere(ctx, w, h, atm, t, px, py) {
    ctx.fillStyle = atm.bgBase;
    ctx.fillRect(0, 0, w, h);

    // 65 BPM 拟真心跳双峰脉动 (lub-dub)
    var beatCycle = (t * 1.08) % 1.0;
    var beat = 0;
    if (beatCycle < 0.16) {
      beat = Math.sin((beatCycle / 0.16) * Math.PI);
    } else if (beatCycle > 0.22 && beatCycle < 0.36) {
      beat = Math.sin(((beatCycle - 0.22) / 0.14) * Math.PI) * 0.65;
    }
    var scale = 1 + beat * 0.045;

    ctx.save();
    ctx.translate(w * 0.50 + px * w * 0.02, h * 0.55 + py * h * 0.02);
    ctx.scale(scale, scale);

    // 外围电光克莱因蓝心脏柔光
    var glow = ctx.createRadialGradient(0, 0, w * 0.05, 0, 0, w * 0.52);
    glow.addColorStop(0, 'rgba(22, 46, 245, ' + (0.48 + beat * 0.20) + ')');
    glow.addColorStop(0.55, 'rgba(12, 24, 150, 0.24)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // 风格化解剖心脏与动脉剪影（呼应 IMG_7590）
    ctx.fillStyle = 'rgba(18, 36, 205, 0.58)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.06, -h * 0.28);
    ctx.bezierCurveTo(-w * 0.28, -h * 0.22, -w * 0.36, -h * 0.02, -w * 0.22, h * 0.18);
    ctx.bezierCurveTo(-w * 0.10, h * 0.30, w * 0.14, h * 0.34, w * 0.28, h * 0.22);
    ctx.bezierCurveTo(w * 0.38, h * 0.08, w * 0.32, -h * 0.14, w * 0.16, -h * 0.22);
    ctx.bezierCurveTo(w * 0.12, -h * 0.34, -w * 0.02, -h * 0.36, -w * 0.06, -h * 0.28);
    ctx.closePath();
    ctx.fill();

    // 主动脉弓剪影
    ctx.strokeStyle = 'rgba(32, 62, 255, 0.45)';
    ctx.lineWidth = w * 0.036;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.04, -h * 0.26);
    ctx.bezierCurveTo(-w * 0.08, -h * 0.38, w * 0.10, -h * 0.40, w * 0.12, -h * 0.24);
    ctx.stroke();

    // 细微血管纹路
    ctx.strokeStyle = 'rgba(84, 122, 255, 0.28)';
    ctx.lineWidth = Math.max(1.5, w * 0.004);
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.15);
    ctx.quadraticCurveTo(w * 0.08, 0, w * 0.16, h * 0.14);
    ctx.moveTo(-w * 0.03, -h * 0.04);
    ctx.quadraticCurveTo(-w * 0.12, h * 0.06, -w * 0.18, h * 0.14);
    ctx.stroke();
    ctx.restore();
  }

  function drawGalleryAnatomySilhouette(ctx, w, h, atm, t, px, py) {
    ctx.save();
    ctx.translate(px * w * 0.015, py * h * 0.015);

    var cx = w * 0.50;
    var pulse = 0.96 + Math.sin(t * 2.1) * 0.04;

    // 蓝紫 X 光质感透明人体剪影（呼应 IMG_7593）
    ctx.save();
    var bodyGrad = ctx.createLinearGradient(cx - w * 0.28, h * 0.10, cx + w * 0.28, h * 0.92);
    bodyGrad.addColorStop(0, atm.isDark ? 'rgba(92, 118, 255, 0.30)' : 'rgba(130, 144, 212, 0.42)');
    bodyGrad.addColorStop(0.45, atm.isDark ? 'rgba(42, 68, 235, 0.44)' : 'rgba(98, 108, 198, 0.50)');
    bodyGrad.addColorStop(1, atm.isDark ? 'rgba(72, 92, 210, 0.24)' : 'rgba(138, 146, 206, 0.38)');
    ctx.fillStyle = bodyGrad;

    // 头部
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.195, w * 0.095, h * 0.092, 0, 0, Math.PI * 2);
    ctx.fill();

    // 颈部与双肩躯干
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.056, h * 0.275);
    ctx.lineTo(cx + w * 0.056, h * 0.275);
    ctx.quadraticCurveTo(cx + w * 0.07, h * 0.34, cx + w * 0.18, h * 0.385);
    ctx.quadraticCurveTo(cx + w * 0.29, h * 0.425, cx + w * 0.285, h * 0.56);
    ctx.lineTo(cx + w * 0.295, h * 0.94);
    ctx.lineTo(cx - w * 0.295, h * 0.94);
    ctx.lineTo(cx - w * 0.285, h * 0.56);
    ctx.quadraticCurveTo(cx - w * 0.29, h * 0.425, cx - w * 0.18, h * 0.385);
    ctx.quadraticCurveTo(cx - w * 0.07, h * 0.34, cx - w * 0.056, h * 0.275);
    ctx.closePath();
    ctx.fill();

    // 胸腔深克莱因蓝蝶翼阴影
    ctx.fillStyle = atm.isDark ? 'rgba(34, 72, 255, 0.55)' : 'rgba(16, 32, 196, 0.72)';
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.02, h * 0.34);
    ctx.quadraticCurveTo(cx + w * 0.18, h * 0.44, cx + w * 0.18, h * 0.68);
    ctx.lineTo(cx - w * 0.18, h * 0.74);
    ctx.quadraticCurveTo(cx - w * 0.06, h * 0.52, cx + w * 0.02, h * 0.34);
    ctx.closePath();
    ctx.fill();

    // 神经树枝/根系脉络（递归简枝，确定性无闪烁）
    ctx.strokeStyle = atm.isDark ? 'rgba(182, 204, 255, 0.45)' : 'rgba(18, 22, 62, 0.62)';
    ctx.lineCap = 'round';
    var coreX = cx;
    var coreY = h * 0.575;
    drawBranch(ctx, coreX, coreY, -Math.PI * 0.76, w * 0.12, 4, w * 0.0048);
    drawBranch(ctx, coreX, coreY, -Math.PI * 0.24, w * 0.12, 4, w * 0.0048);
    drawBranch(ctx, coreX, coreY + h * 0.04, Math.PI * 0.68, w * 0.11, 4, w * 0.0045);
    drawBranch(ctx, coreX, coreY + h * 0.04, Math.PI * 0.32, w * 0.11, 4, w * 0.0045);
    drawBranch(ctx, coreX, coreY + h * 0.06, Math.PI * 0.50, w * 0.12, 4, w * 0.0045);

    // 胸口纯白微光小人核心（呼吸微光）
    var glowR = w * 0.095 * pulse;
    var coreGlow = ctx.createRadialGradient(coreX, coreY, w * 0.01, coreX, coreY, glowR);
    coreGlow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    coreGlow.addColorStop(0.55, 'rgba(220, 232, 255, 0.35)');
    coreGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(coreX, coreY, glowR, 0, Math.PI * 2);
    ctx.fill();

    // 发光白色小人轮廓
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(coreX, coreY - h * 0.052, w * 0.018, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(coreX - w * 0.022, coreY - h * 0.028);
    ctx.lineTo(coreX + w * 0.022, coreY - h * 0.028);
    ctx.lineTo(coreX + w * 0.056, coreY + h * 0.008);
    ctx.lineTo(coreX + w * 0.042, coreY + h * 0.020);
    ctx.lineTo(coreX + w * 0.020, coreY - h * 0.002);
    ctx.lineTo(coreX + w * 0.022, coreY + h * 0.072);
    ctx.lineTo(coreX + w * 0.006, coreY + h * 0.072);
    ctx.lineTo(coreX, coreY + h * 0.032);
    ctx.lineTo(coreX - w * 0.006, coreY + h * 0.072);
    ctx.lineTo(coreX - w * 0.022, coreY + h * 0.072);
    ctx.lineTo(coreX - w * 0.020, coreY - h * 0.002);
    ctx.lineTo(coreX - w * 0.042, coreY + h * 0.020);
    ctx.lineTo(coreX - w * 0.056, coreY + h * 0.008);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }

  function drawBranch(ctx, x, y, angle, len, depth, lw) {
    if (depth <= 0 || len < 4) {
      return;
    }
    var nx = x + Math.cos(angle) * len;
    var ny = y + Math.sin(angle) * len;
    ctx.lineWidth = Math.max(0.8, lw);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(nx, ny);
    ctx.stroke();
    drawBranch(ctx, nx, ny, angle - 0.34, len * 0.72, depth - 1, lw * 0.72);
    drawBranch(ctx, nx, ny, angle + 0.30, len * 0.68, depth - 1, lw * 0.72);
  }

  function drawPaperAtmosphere(ctx, w, h, atm) {
    ctx.fillStyle = atm.bgBase;
    ctx.fillRect(0, 0, w, h);

    // 横线稿纸 + 左侧淡竖线
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 34, 30, 0.11)';
    ctx.lineWidth = Math.max(1, w * 0.0016);
    var stepY = h * 0.033;
    for (var y = h * 0.06; y < h * 0.95; y += stepY) {
      ctx.beginPath();
      ctx.moveTo(w * 0.04, y);
      ctx.lineTo(w * 0.96, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(182, 72, 64, 0.16)';
    ctx.beginPath();
    ctx.moveTo(w * 0.175, h * 0.04);
    ctx.lineTo(w * 0.175, h * 0.96);
    ctx.stroke();

    // 外围手绘炭笔粗糙黑框（呼应 IMG_7589）
    var pad = w * 0.038;
    ctx.strokeStyle = '#121210';
    ctx.lineWidth = w * 0.042;
    ctx.strokeRect(pad * 0.5, pad * 0.5, w - pad, h - pad);
    ctx.restore();
  }

  function drawRicePaperAtmosphere(ctx, w, h, atm, t, px, py) {
    ctx.fillStyle = atm.bgBase;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(px * w * 0.015, py * h * 0.015);
    var g1 = ctx.createRadialGradient(w * 0.25, h * 0.28, w * 0.04, w * 0.25, h * 0.28, w * 0.52);
    g1.addColorStop(0, 'rgba(32, 152, 92, 0.14)');
    g1.addColorStop(1, 'rgba(32, 152, 92, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    var g2 = ctx.createRadialGradient(w * 0.78, h * 0.74, w * 0.04, w * 0.78, h * 0.74, w * 0.48);
    g2.addColorStop(0, 'rgba(22, 118, 72, 0.16)');
    g2.addColorStop(1, 'rgba(22, 118, 72, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    // 极淡随风轻摆的竹叶墨影
    ctx.fillStyle = 'rgba(26, 110, 68, 0.07)';
    var sway = Math.sin(t * 0.8) * 0.06;
    for (var i = 0; i < 5; i += 1) {
      ctx.save();
      ctx.translate(w * (0.14 + i * 0.19), h * (0.12 + (i % 2) * 0.72));
      ctx.rotate(-0.4 + sway + i * 0.25);
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.09, w * 0.012, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawAtmosphere(ctx, w, h, state, t, px, py) {
    var atm = global.Constitute.genes.getAtmosphere(state.genes.atmosphere);
    ctx.clearRect(0, 0, w, h);

    if (atm.kind === 'silk') {
      drawSilkAtmosphere(ctx, w, h, atm, t, px, py);
    } else if (atm.kind === 'cloud') {
      drawCloudAtmosphere(ctx, w, h, atm, t, px, py, state);
    } else if (atm.kind === 'dream') {
      drawDreamAtmosphere(ctx, w, h, atm, t, px, py);
    } else if (atm.kind === 'heart') {
      drawHeartAtmosphere(ctx, w, h, atm, t, px, py);
    } else if (atm.kind === 'paper') {
      drawPaperAtmosphere(ctx, w, h, atm);
    } else if (atm.kind === 'ricepaper') {
      drawRicePaperAtmosphere(ctx, w, h, atm, t, px, py);
    } else if (atm.kind === 'gallery') {
      ctx.fillStyle = atm.bgBase;
      ctx.fillRect(0, 0, w, h);
    } else {
      // void / archive
      ctx.fillStyle = atm.bgBase;
      ctx.fillRect(0, 0, w, h);
      var aura = ctx.createRadialGradient(w * 0.5, h * 0.35, w * 0.04, w * 0.5, h * 0.35, w * 0.65);
      aura.addColorStop(0, atm.kind === 'archive' ? 'rgba(30, 74, 232, 0.22)' : 'rgba(130, 120, 215, 0.12)');
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);
    }

    // 若用户开启了全局背景双重曝光（且当前非 cloud 已经画过），叠加柔和羽化影层
    if (state.doubleExposure && atm.kind !== 'cloud') {
      var heroPhoto = getHeroPhotoImage(state);
      if (heroPhoto) {
        drawDoubleExposurePhoto(ctx, w, h, heroPhoto, atm, px, py);
      }
    }

    // 当构图为生命图谱时，在底景之上绘制 X 光人体剪影与脉络（支持跨底色自由混搭！）
    if (state.genes.layout === 'anatomy') {
      drawGalleryAnatomySilhouette(ctx, w, h, atm, t, px, py);
    }

    // 全局动态细腻胶片噪点
    stampFilmGrain(ctx, w, h, atm.grainAlpha, t);
  }

  // --------------------------------------------------------------------------
  // 4. 破格前景叠层与活态框线渲染（Layer 3）
  // --------------------------------------------------------------------------
  function drawBoilFrames(ctx, w, h, state, t) {
    var layout = global.Constitute.genes.getLayout(state.genes.layout);
    var atm = global.Constitute.genes.getAtmosphere(state.genes.atmosphere);
    var step = Math.floor(t * 6); // 真实 6 FPS 手绘沸腾线定格频率！

    ctx.save();
    ctx.strokeStyle = atm.isDark ? 'rgba(246, 245, 240, 0.84)' : '#1b1b18';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (var i = 0; i < layout.slots.length; i += 1) {
      var s = layout.slots[i];
      var x = s.x * w;
      var y = s.y * h;
      var sw = s.w * w;
      var sh = s.h * h;
      var jitter = Math.max(1.2, w * 0.0045);

      for (var pass = 0; pass < 2; pass += 1) {
        var seed = (step + 1) * 97 + i * 31 + pass * 17;
        ctx.lineWidth = pass === 0 ? Math.max(1.6, w * 0.0042) : Math.max(1.0, w * 0.0024);
        ctx.globalAlpha = pass === 0 ? 0.90 : 0.55;
        ctx.beginPath();
        var j1 = pseudoNoise(seed + 1) * jitter;
        var j2 = pseudoNoise(seed + 2) * jitter;
        var j3 = pseudoNoise(seed + 3) * jitter;
        var j4 = pseudoNoise(seed + 4) * jitter;
        var j5 = pseudoNoise(seed + 5) * jitter;
        var j6 = pseudoNoise(seed + 6) * jitter;
        var j7 = pseudoNoise(seed + 7) * jitter;
        var j8 = pseudoNoise(seed + 8) * jitter;
        ctx.moveTo(x - j1, y + j2);
        ctx.lineTo(x + sw + j3, y - j4);
        ctx.lineTo(x + sw - j5, y + sh + j6);
        ctx.lineTo(x + j7, y + sh - j8);
        ctx.closePath();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function pseudoNoise(n) {
    var x = Math.sin(n * 12.9898) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  }

  function drawAnatomyRays(ctx, w, h, state, t, px, py) {
    var layout = global.Constitute.genes.getLayout('anatomy');
    var atm = global.Constitute.genes.getAtmosphere(state.genes.atmosphere);
    var coreX = w * 0.50 + px * w * 0.015;
    var coreY = h * 0.565 + py * h * 0.015;

    ctx.save();
    var lineColor = atm.isDark ? atm.accent : '#bf1e28';
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = Math.max(1.2, w * 0.0028);

    for (var i = 0; i < layout.slots.length; i += 1) {
      var s = layout.slots[i];
      var tx = s.anchorX * w + px * w * 0.02 * s.parallax;
      var ty = s.anchorY * h + py * h * 0.02 * s.parallax;

      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(coreX, coreY);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      // 沿红线游走的脉冲光点
      var prog = (t * 0.55 + i * 0.17) % 1.0;
      var dotX = coreX + (tx - coreX) * prog;
      var dotY = coreY + (ty - coreY) * prog;
      var r = Math.max(2.6, w * 0.007);
      var glow = ctx.createRadialGradient(dotX, dotY, 0, dotX, dotY, r * 2.4);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.45, lineColor);
      glow.addColorStop(1, 'rgba(191, 30, 40, 0)');
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(dotX, dotY, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawJigsawZipper(ctx, w, h, atm) {
    var layout = global.Constitute.genes.getLayout('jigsaw');
    var topMid = layout.slots[1];
    var cx = (topMid.x + topMid.w * 0.5) * w;
    var y0 = topMid.y * h;
    var y1 = (topMid.y + topMid.h * 0.88) * h;

    ctx.save();
    // 拉链暗缝
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = Math.max(3, w * 0.012);
    ctx.beginPath();
    ctx.moveTo(cx, y0);
    ctx.lineTo(cx, y1);
    ctx.stroke();

    // 交错金属拉链齿
    ctx.fillStyle = atm.isDark ? '#eef2ff' : '#26262a';
    var toothH = Math.max(2.5, h * 0.0055);
    var toothW = Math.max(5, w * 0.014);
    var idx = 0;
    for (var y = y0 + toothH; y < y1 - toothH; y += toothH * 1.85) {
      var off = (idx % 2 === 0) ? -toothW * 0.72 : toothW * 0.08;
      ctx.fillRect(cx + off, y, toothW * 0.68, toothH);
      idx += 1;
    }
    ctx.restore();
  }

  function drawKoiOverlay(ctx, w, h, atm, t, px, py) {
    ctx.save();
    ctx.translate(px * w * 0.04, py * h * 0.04);

    // 破格生长的柔和鸢尾花与金黄花瓣（左下格冲出边框，呼应 IMG_7583）
    ctx.save();
    var bx = w * 0.22;
    var by = h * 0.88;
    var sway = Math.sin(t * 1.2) * 0.05;
    ctx.translate(bx, by);
    ctx.rotate(sway);
    var petals = [
      { ang: -0.95, len: h * 0.16, col: '#f2c94c', r: w * 0.026 },
      { ang: -0.58, len: h * 0.21, col: '#4a74e8', r: w * 0.032 },
      { ang: -0.22, len: h * 0.18, col: '#5c8af5', r: w * 0.028 },
      { ang: -1.18, len: h * 0.11, col: '#f7a6c4', r: w * 0.022 }
    ];
    for (var p = 0; p < petals.length; p += 1) {
      var pt = petals[p];
      var ex = Math.cos(pt.ang) * pt.len;
      var ey = Math.sin(pt.ang) * pt.len;
      ctx.strokeStyle = 'rgba(130, 198, 134, 0.78)';
      ctx.lineWidth = Math.max(1.8, w * 0.005);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(ex * 0.4, ey * 0.65, ex, ey);
      ctx.stroke();

      ctx.fillStyle = pt.col;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.ellipse(ex, ey, pt.r, pt.r * 0.58, pt.ang, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(ex + pt.r * 0.35, ey - pt.r * 0.2, pt.r * 0.72, pt.r * 0.42, pt.ang + 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 两条缓缓摆尾游出格缝的荧光青鱼（呼应 IMG_7583）
    drawGlowingKoi(ctx, w * 0.46 + Math.sin(t * 0.7) * w * 0.022, h * 0.74 + Math.cos(t * 0.8) * h * 0.012, w * 0.095, -2.25 + Math.sin(t * 1.4) * 0.08, t, 'rgba(176, 252, 250, 0.84)');
    drawGlowingKoi(ctx, w * 0.64 + Math.cos(t * 0.65) * w * 0.025, h * 0.85 + Math.sin(t * 0.75) * h * 0.012, w * 0.11, -2.75 + Math.cos(t * 1.3) * 0.08, t + 1.4, 'rgba(188, 250, 255, 0.88)');

    // 右侧微光雨燕剪影
    ctx.save();
    ctx.translate(w * 0.84 + Math.sin(t * 0.9) * w * 0.01, h * 0.60 + Math.cos(t * 0.9) * h * 0.01);
    ctx.rotate(-0.35);
    ctx.fillStyle = atm.isDark ? 'rgba(255, 224, 210, 0.42)' : 'rgba(232, 162, 152, 0.64)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-w * 0.05, -h * 0.04, -w * 0.08, -h * 0.01);
    ctx.quadraticCurveTo(-w * 0.03, h * 0.01, 0, h * 0.025);
    ctx.quadraticCurveTo(w * 0.04, -h * 0.02, w * 0.075, -h * 0.045);
    ctx.quadraticCurveTo(w * 0.03, -h * 0.01, 0, 0);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function drawGlowingKoi(ctx, x, y, size, angle, t, fill) {
    var wag = Math.sin(t * 3.2) * 0.22;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = fill;
    ctx.shadowColor = 'rgba(142, 250, 255, 0.55)';
    ctx.shadowBlur = size * 0.35;

    // 鱼身
    ctx.beginPath();
    ctx.moveTo(size * 0.55, 0);
    ctx.bezierCurveTo(size * 0.28, -size * 0.26, -size * 0.18, -size * 0.22, -size * 0.45, 0);
    ctx.bezierCurveTo(-size * 0.18, size * 0.22, size * 0.28, size * 0.26, size * 0.55, 0);
    ctx.closePath();
    ctx.fill();

    // 摆动飘逸鱼尾
    ctx.save();
    ctx.translate(-size * 0.42, 0);
    ctx.rotate(wag);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-size * 0.36, -size * 0.38, -size * 0.58, -size * 0.26);
    ctx.quadraticCurveTo(-size * 0.32, 0, -size * 0.54, size * 0.30);
    ctx.quadraticCurveTo(-size * 0.26, size * 0.28, 0, 0);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function drawBurstOverlay(ctx, w, h, atm, t, px, py) {
    ctx.save();
    ctx.translate(px * w * 0.04, py * h * 0.04);
    var pulse = 1 + Math.sin(t * 3.6) * 0.035;

    // 左上破框漫画炸裂尖刺（呼应 IMG_7590）
    ctx.save();
    ctx.translate(w * 0.12, h * 0.21);
    ctx.scale(pulse, pulse);
    ctx.beginPath();
    var spikes = 9;
    for (var i = 0; i < spikes * 2; i += 1) {
      var a = -Math.PI * 0.92 + (i / (spikes * 2)) * Math.PI * 1.15;
      var r = (i % 2 === 0) ? w * 0.14 : w * 0.072;
      var sx = Math.cos(a) * r;
      var sy = Math.sin(a) * r;
      if (i === 0) {
        ctx.moveTo(sx, sy);
      } else {
        ctx.lineTo(sx, sy);
      }
    }
    ctx.closePath();
    ctx.strokeStyle = atm.accent2 || '#ff244c';
    ctx.lineWidth = Math.max(2.2, w * 0.0075);
    ctx.stroke();
    ctx.restore();

    // 中下方放射暖芒 + 蓝色多面晶体（呼应 IMG_7585）
    ctx.save();
    ctx.translate(w * 0.50, h * 0.81);
    ctx.rotate(t * 0.08);
    ctx.strokeStyle = atm.isDark ? 'rgba(255, 76, 108, 0.52)' : 'rgba(246, 128, 92, 0.62)';
    ctx.lineWidth = Math.max(1.5, w * 0.0038);
    for (var ray = 0; ray < 18; ray += 1) {
      var ra = (ray / 18) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ra) * w * 0.055, Math.sin(ra) * w * 0.055);
      ctx.lineTo(Math.cos(ra) * w * 0.135, Math.sin(ra) * w * 0.135);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }

  function drawRibbonOverlay(ctx, w, h, atm, t, px, py) {
    ctx.save();
    ctx.translate(px * w * 0.035, py * h * 0.035);

    // 跨格轻盈彩线（呼应 IMG_7591）
    var colors = atm.isDark
      ? [atm.accent, atm.accent2, '#ffffff']
      : ['#4d9de0', '#e15554', '#58b368'];
    for (var i = 0; i < 3; i += 1) {
      var sway = Math.sin(t * 1.1 + i * 1.3) * h * 0.012;
      ctx.strokeStyle = colors[i];
      ctx.globalAlpha = 0.62;
      ctx.lineWidth = Math.max(1.6, w * 0.0042);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * (0.34 + i * 0.03), h * (0.58 + i * 0.025));
      ctx.bezierCurveTo(
        w * 0.52, h * (0.51 + i * 0.028) + sway,
        w * 0.68, h * (0.64 + i * 0.022) - sway,
        w * 0.90, h * (0.52 + i * 0.03)
      );
      ctx.stroke();
    }

    // 四角星芒涂鸦
    drawFourPointStar(ctx, w * 0.37, h * 0.55, w * 0.034, atm.accent2 || '#a855f7', t);
    drawFourPointStar(ctx, w * 0.89, h * 0.54, w * 0.028, atm.accent || '#3b82f6', t + 1.2);

    ctx.restore();
  }

  function drawDappleOverlay(ctx, w, h, atm, t, px, py) {
    ctx.save();
    ctx.translate(px * w * 0.03, py * h * 0.03);
    // 午后温柔摇曳的光斑（呼应 image.png）
    for (var i = 0; i < 5; i += 1) {
      var phase = t * (0.38 + i * 0.08) + i * 1.5;
      var cx = w * (0.15 + i * 0.18) + Math.sin(phase) * w * 0.06;
      var cy = h * (0.20 + (i % 3) * 0.28) + Math.cos(phase * 0.9) * h * 0.04;
      var rad = w * (0.14 + (i % 2) * 0.06);
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, atm.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 252, 232, 0.34)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawContourOverlay(ctx, w, h, atm, t, px, py) {
    ctx.save();
    ctx.translate(px * w * 0.03, py * h * 0.03);
    var wave = Math.sin(t * 0.9) * h * 0.01;
    ctx.strokeStyle = atm.isDark ? 'rgba(255, 255, 255, 0.58)' : 'rgba(22, 24, 30, 0.65)';
    ctx.lineWidth = Math.max(1.5, w * 0.0034);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.24, h * 0.61);
    ctx.bezierCurveTo(w * 0.44, h * 0.34 + wave, w * 0.64, h * 0.42 - wave, w * 0.68, h * 0.68);
    ctx.bezierCurveTo(w * 0.72, h * 0.86 + wave, w * 0.38, h * 0.88 - wave, w * 0.34, h * 0.74);
    ctx.stroke();
    ctx.restore();
  }

  function drawSparkleOverlay(ctx, w, h, atm, t, px, py) {
    ctx.save();
    ctx.translate(px * w * 0.04, py * h * 0.04);
    drawFourPointStar(ctx, w * 0.86, h * 0.82, w * 0.042, atm.accent || '#7ec8ff', t);
    drawFourPointStar(ctx, w * 0.14, h * 0.22, w * 0.024, atm.accent2 || '#f4cf72', t + 1.5);
    drawFourPointStar(ctx, w * 0.84, h * 0.19, w * 0.020, '#ffffff', t + 2.6);
    ctx.restore();
  }

  function drawFourPointStar(ctx, cx, cy, r, color, t) {
    var s = 0.86 + Math.sin(t * 2.4) * 0.14;
    var sr = r * s;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(0, -sr);
    ctx.quadraticCurveTo(sr * 0.16, -sr * 0.16, sr, 0);
    ctx.quadraticCurveTo(sr * 0.16, sr * 0.16, 0, sr);
    ctx.quadraticCurveTo(-sr * 0.16, sr * 0.16, -sr, 0);
    ctx.quadraticCurveTo(-sr * 0.16, -sr * 0.16, 0, -sr);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawForeground(ctx, w, h, state, t, px, py) {
    ctx.clearRect(0, 0, w, h);
    var genes = state.genes;
    var atm = global.Constitute.genes.getAtmosphere(genes.atmosphere);

    if (genes.layout === 'anatomy') {
      drawAnatomyRays(ctx, w, h, state, t, px, py);
    }
    if (genes.layout === 'jigsaw') {
      drawJigsawZipper(ctx, w, h, atm);
    }
    if (genes.frame === 'boil') {
      drawBoilFrames(ctx, w, h, state, t);
    }

    if (genes.overlay === 'koi') {
      drawKoiOverlay(ctx, w, h, atm, t, px, py);
    } else if (genes.overlay === 'burst') {
      drawBurstOverlay(ctx, w, h, atm, t, px, py);
    } else if (genes.overlay === 'ribbon') {
      drawRibbonOverlay(ctx, w, h, atm, t, px, py);
    } else if (genes.overlay === 'dapple') {
      drawDappleOverlay(ctx, w, h, atm, t, px, py);
    } else if (genes.overlay === 'contour') {
      drawContourOverlay(ctx, w, h, atm, t, px, py);
    } else if (genes.overlay === 'sparkle') {
      drawSparkleOverlay(ctx, w, h, atm, t, px, py);
    }
  }

  // --------------------------------------------------------------------------
  // 5. 实拍照片融色与高清导出合成引擎（1080 × 1440 所见即所得）
  // --------------------------------------------------------------------------
  function drawCroppedPhoto(ctx, img, dx, dy, dw, dh, panX, panY, panoramicSlot, totalBounds) {
    if (!img || !img.width || !img.height) {
      return;
    }
    if (panoramicSlot && totalBounds) {
      // 一图穿全格：将整张图覆盖到整个九宫区域，再映射到当前格子的精确窗口
      var bw = totalBounds.w;
      var bh = totalBounds.h;
      var scaleP = Math.max(bw / img.width, bh / img.height);
      var drawW = img.width * scaleP;
      var drawH = img.height * scaleP;
      var ox = totalBounds.x + (bw - drawW) * 0.5;
      var oy = totalBounds.y + (bh - drawH) * 0.5;
      ctx.drawImage(img, ox, oy, drawW, drawH);
      return;
    }
    var scale = Math.max(dw / img.width, dh / img.height);
    var rw = img.width * scale;
    var rh = img.height * scale;
    var maxShiftX = Math.max(0, (rw - dw) * 0.5);
    var maxShiftY = Math.max(0, (rh - dh) * 0.5);
    var px = Math.max(-1, Math.min(1, panX || 0));
    var py = Math.max(-1, Math.min(1, panY || 0));
    var ox2 = dx + (dw - rw) * 0.5 + px * maxShiftX;
    var oy2 = dy + (dh - rh) * 0.5 + py * maxShiftY;
    ctx.drawImage(img, ox2, oy2, rw, rh);
  }

  function applyPhotoArtGrade(ctx, dx, dy, dw, dh, atm, filterLevel) {
    if (!filterLevel || filterLevel <= 0) {
      return;
    }
    var tint = atm.filterTint;
    ctx.save();
    if (filterLevel === 1) {
      // 柔和融色：让生活实拍无缝融入当前氛围色盘
      ctx.fillStyle = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ', 0.24)';
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillRect(dx, dy, dw, dh);
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ', 0.26)';
      ctx.fillRect(dx, dy, dw, dh);
    } else {
      // 艺术版画套色（复刻克莱因蓝 / 青绿宣纸 / 绯红丝绸单色套印感）
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = '#000000';
      ctx.fillRect(dx, dy, dw, dh);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgba(' + tint.lightR + ',' + tint.lightG + ',' + tint.lightB + ', 0.92)';
      ctx.fillRect(dx, dy, dw, dh);
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = 'rgba(' + tint.shadowR + ',' + tint.shadowG + ',' + tint.shadowB + ', 0.78)';
      ctx.fillRect(dx, dy, dw, dh);
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ', 0.68)';
      ctx.fillRect(dx, dy, dw, dh);
    }
    ctx.restore();
  }

  function getFontFamilyForTypo(typo) {
    if (typo === 'handwritten') {
      return '"Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "Noto Serif CJK SC", serif';
    }
    if (typo === 'glitch_serif' || typo === 'gothic_serif') {
      return '"Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif';
    }
    return '"Songti SC", "STSong", "Noto Serif CJK SC", "PingFang SC", serif';
  }

  function computePanoramicBounds(layout, w, h) {
    var minX = 1;
    var minY = 1;
    var maxX = 0;
    var maxY = 0;
    for (var i = 0; i < layout.slots.length; i += 1) {
      var s = layout.slots[i];
      if (s.x < minX) minX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.x + s.w > maxX) maxX = s.x + s.w;
      if (s.y + s.h > maxY) maxY = s.y + s.h;
    }
    return {
      x: minX * w,
      y: minY * h,
      w: (maxX - minX) * w,
      h: (maxY - minY) * h
    };
  }

  function drawWrappedText(ctx, text, cx, cy, maxW, lineH, maxLines) {
    var str = String(text || '');
    var chars = Array.from ? Array.from(str) : str.split('');
    var lines = [];
    var current = '';
    for (var i = 0; i < chars.length; i += 1) {
      var test = current + chars[i];
      if (ctx.measureText(test).width > maxW && current.length > 0) {
        lines.push(current);
        current = chars[i];
        if (lines.length >= maxLines - 1) {
          break;
        }
      } else {
        current = test;
      }
    }
    if (current) {
      lines.push(current);
    }
    var totalH = lines.length * lineH;
    var startY = cy - totalH * 0.5 + lineH * 0.5;
    for (var l = 0; l < lines.length; l += 1) {
      ctx.fillText(lines[l], cx, startY + l * lineH);
    }
  }

  function drawVerticalText(ctx, text, x, y, step) {
    var chars = Array.from ? Array.from(String(text || '')) : String(text || '').split('');
    var startY = y - ((chars.length - 1) * step) * 0.5;
    for (var i = 0; i < chars.length; i += 1) {
      ctx.fillText(chars[i], x, startY + i * step);
    }
  }

  function drawExportTitle(ctx, w, h, state, revealProgress) {
    var genes = state.genes;
    var atm = global.Constitute.genes.getAtmosphere(genes.atmosphere);
    var layout = global.Constitute.genes.getLayout(genes.layout);
    var frameObj = global.Constitute.lexicon.getFrameById(state.titleFrameId);
    var subject = String(state.heroSubject || '我');
    var fontFam = getFontFamilyForTypo(genes.typo);
    var subjChars = Array.from ? Array.from(subject) : subject.split('');
    var multiFactor = subjChars.length > 3 ? 0.72 : (subjChars.length > 1 ? 0.86 : 1.0);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 生命图谱：纵排带拼音红字标题（呼应 IMG_7593）
    if (genes.typo === 'pinyin_vertical' && genes.layout === 'anatomy') {
      var displayStr = subjChars.length <= 2 ? subject : subjChars.slice(0, 4).join('');
      var tokens = global.Constitute.lexicon.getPinyinTokens(displayStr);
      var baseSize = w * 0.072 * (tokens.length > 2 ? 0.82 : 1.0);
      var startY = h * 0.095;
      var stepY = baseSize * 1.48;
      ctx.fillStyle = atm.isDark ? atm.accent : '#cc1c26';
      for (var i = 0; i < tokens.length; i += 1) {
        var tx = w * (0.48 + (i % 2 === 0 ? -0.02 : 0.03));
        var ty = startY + i * stepY;
        if (tokens[i].pinyin) {
          ctx.font = '500 ' + Math.round(baseSize * 0.34) + 'px ' + fontFam;
          ctx.fillText(tokens[i].pinyin, tx, ty - baseSize * 0.68);
        }
        ctx.font = '700 ' + Math.round(baseSize) + 'px ' + fontFam;
        ctx.fillText(tokens[i].char, tx, ty);
      }
      ctx.restore();
      return;
    }

    var titleY = layout.titleY * h;
    var baseFont = Math.round(w * 0.068 * multiFactor);
    var heroFont = Math.round(w * (genes.typo === 'glow_serif' ? 0.112 : 0.092) * multiFactor);

    // 叠影英文背景字（呼应 IMG_7590 心跳风）
    if (genes.typo === 'glitch_serif') {
      var meta = global.Constitute.lexicon.getSubjectMeta(subject);
      ctx.save();
      ctx.font = '700 ' + Math.round(w * 0.084) + 'px Georgia, serif';
      ctx.fillStyle = atm.isDark ? 'rgba(62, 102, 255, 0.24)' : 'rgba(66, 98, 218, 0.16)';
      ctx.fillText(meta.en, w * 0.50, titleY - baseFont * 0.16);
      ctx.restore();
    }

    var pre = frameObj.pre;
    var post = frameObj.post;

    ctx.font = '600 ' + baseFont + 'px ' + fontFam;
    var preW = pre ? ctx.measureText(pre).width : 0;
    var postW = post ? ctx.measureText(post).width : 0;
    ctx.font = '700 ' + heroFont + 'px ' + fontFam;
    var heroW = ctx.measureText(subject).width;
    var totalW = preW + heroW + postW;
    var maxAllowed = w * 0.88;
    var shrink = totalW > maxAllowed ? (maxAllowed / totalW) : 1.0;

    baseFont = Math.round(baseFont * shrink);
    heroFont = Math.round(heroFont * shrink);
    ctx.font = '600 ' + baseFont + 'px ' + fontFam;
    preW = pre ? ctx.measureText(pre).width : 0;
    postW = post ? ctx.measureText(post).width : 0;
    ctx.font = '700 ' + heroFont + 'px ' + fontFam;
    heroW = ctx.measureText(subject).width;
    totalW = preW + heroW + postW;

    var curX = (w - totalW) * 0.5;
    ctx.textAlign = 'left';

    if (genes.typo === 'glow_serif') {
      ctx.shadowColor = atm.isDark ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.9)';
      ctx.shadowBlur = w * 0.025;
    }

    // 前文
    if (pre) {
      ctx.font = '600 ' + baseFont + 'px ' + fontFam;
      ctx.fillStyle = atm.ink;
      ctx.fillText(pre, curX, titleY);
      curX += preW;
    }

    // 主词（支持单字/多字，附带流派专属高亮色/渐变/微故障）
    ctx.font = '700 ' + heroFont + 'px ' + fontFam;
    if (genes.typo === 'glitch_serif') {
      ctx.fillStyle = atm.accent2 || '#ff244c';
      ctx.fillText(subject, curX + w * 0.004, titleY);
      ctx.fillStyle = atm.accent || '#2848ff';
      ctx.fillText(subject, curX - w * 0.003, titleY);
    } else if (genes.typo === 'gradient_serif') {
      var tg = ctx.createLinearGradient(curX, titleY - heroFont * 0.5, curX + heroW, titleY + heroFont * 0.5);
      tg.addColorStop(0, atm.accent || '#f08a4b');
      tg.addColorStop(1, atm.accent2 || '#3278f0');
      ctx.fillStyle = tg;
      ctx.fillText(subject, curX, titleY);
    } else {
      ctx.fillStyle = genes.typo === 'glow_serif' ? atm.ink : (atm.accent || atm.ink);
      ctx.fillText(subject, curX, titleY);
    }
    curX += heroW;

    // 后文
    if (post) {
      ctx.font = '600 ' + baseFont + 'px ' + fontFam;
      ctx.fillStyle = atm.ink;
      ctx.fillText(post, curX, titleY);
    }

    // 淡雅副标题（仅 3x3 柔光梦境类且空间充裕时显示）
    if (genes.layout === 'grid9' && genes.overlay === 'koi' && state.subtitle && revealProgress > 0.7) {
      ctx.shadowBlur = 0;
      ctx.textAlign = 'center';
      ctx.font = '500 ' + Math.round(w * 0.032) + 'px ' + fontFam;
      ctx.fillStyle = atm.mutedInk;
      ctx.fillText(state.subtitle, w * 0.5, titleY + heroFont * 0.74);
    }

    ctx.restore();
  }

  /**
   * 将当前完整海报（底景 + 实拍/色块 + 框体 + 文案/占比 + 标题 + 落款 + 破格层）
   * 像素级合成到目标 Canvas（用于高清静图导出与 Live MP4 逐帧录制）
   */
  function renderFullPosterToCanvas(canvas, state, t, revealProgress) {
    var w = canvas.width;
    var h = canvas.height;
    var ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    var prog = typeof revealProgress === 'number' ? revealProgress : 1.0;
    var genes = state.genes;
    var atm = global.Constitute.genes.getAtmosphere(genes.atmosphere);
    var layout = global.Constitute.genes.getLayout(genes.layout);
    var fontFam = getFontFamilyForTypo(genes.typo);
    var panBounds = state.panoramicMode ? computePanoramicBounds(layout, w, h) : null;

    // 1. 底景层
    drawAtmosphere(ctx, w, h, state, t, 0, 0);

    // 2. 按 Z 轴顺序绘制所有格子（确保错层叠压完全保真）
    var indices = [];
    for (var idx = 0; idx < layout.slots.length; idx += 1) {
      indices.push(idx);
    }
    indices.sort(function (a, b) {
      return (layout.slots[a].z || 1) - (layout.slots[b].z || 1);
    });

    for (var k = 0; k < indices.length; k += 1) {
      var i = indices[k];
      var s = layout.slots[i];
      var slotData = state.slots[i] || { title: '', note: '', percent: 16 };
      var slotReveal = Math.max(0, Math.min(1, (prog - k * 0.045) / 0.45));
      if (slotReveal <= 0.01) {
        continue;
      }

      var x = s.x * w;
      var y = s.y * h;
      var sw = s.w * w;
      var sh = s.h * h;

      ctx.save();
      ctx.globalAlpha = slotReveal;
      if (slotReveal < 1) {
        var sc = 0.92 + 0.08 * slotReveal;
        ctx.translate(x + sw * 0.5, y + sh * 0.5);
        ctx.scale(sc, sc);
        ctx.translate(-(x + sw * 0.5), -(y + sh * 0.5));
      }

      // 2a. 拍立得白框外衬
      var imgX = x;
      var imgY = y;
      var imgW = sw;
      var imgH = sh;
      if (genes.frame === 'polaroid') {
        var pad = sw * 0.055;
        ctx.fillStyle = atm.isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(255, 255, 255, 0.72)';
        ctx.shadowColor = 'rgba(20, 38, 66, 0.14)';
        ctx.shadowBlur = w * 0.016;
        ctx.shadowOffsetY = h * 0.005;
        ctx.fillRect(x, y, sw, sh);
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        imgX = x + pad;
        imgY = y + pad;
        imgW = sw - pad * 2;
        imgH = sh - pad * 2.4;
      } else if (genes.frame === 'torn') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - sw * 0.03, y - sh * 0.03, sw * 1.06, sh * 1.06);
      }

      // 2b. 裁剪区域（拼图模式使用真实凹凸路径）
      ctx.save();
      if (genes.layout === 'jigsaw') {
        traceJigsawCanvasPath(ctx, x, y, sw, sh, s.row, s.col);
        ctx.clip();
      } else {
        var rad = (genes.frame === 'soft') ? Math.min(sw, sh) * 0.035 : 0;
        if (rad > 0) {
          roundRectPath(ctx, imgX, imgY, imgW, imgH, rad);
          ctx.clip();
        } else {
          ctx.beginPath();
          ctx.rect(imgX, imgY, imgW, imgH);
          ctx.clip();
        }
      }

      // 2c. 填充底色块
      var tone = atm.cardTones[i % atm.cardTones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(x - sw * 0.25, y - sh * 0.25, sw * 1.5, sh * 1.5);

      // 2d. 绘制用户实拍照片（单格图 或 一图穿全格）
      var photoEntry = state.panoramicMode ? state.panoramicPhoto : state.photos[i];
      if (photoEntry && photoEntry.img) {
        drawCroppedPhoto(
          ctx,
          photoEntry.img,
          imgX,
          imgY,
          imgW,
          imgH,
          photoEntry.panX,
          photoEntry.panY,
          state.panoramicMode,
          panBounds
        );
        applyPhotoArtGrade(ctx, x - sw * 0.25, y - sh * 0.25, sw * 1.5, sh * 1.5, atm, state.filterLevel);
      } else if (genes.layout === 'scatter') {
        // 错层梦境色块加微弱柔光层次
        var sg = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
        sg.addColorStop(0, 'rgba(255,255,255,0.16)');
        sg.addColorStop(1, 'rgba(0,0,0,0.04)');
        ctx.fillStyle = sg;
        ctx.fillRect(imgX, imgY, imgW, imgH);
      }
      ctx.restore();

      // 2e. 边框描线
      if (genes.layout === 'jigsaw') {
        ctx.save();
        traceJigsawCanvasPath(ctx, x, y, sw, sh, s.row, s.col);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
        ctx.lineWidth = Math.max(1.5, w * 0.0032);
        ctx.stroke();
        ctx.restore();
      } else if (genes.frame === 'ink' || genes.frame === 'specimen') {
        ctx.strokeStyle = atm.borderColor;
        ctx.lineWidth = Math.max(1.2, w * 0.0022);
        ctx.strokeRect(imgX, imgY, imgW, imgH);
      }

      // 2f. 格子文字渲染（依拓扑位置自适应：格内 / 格下 / 拼图四周 / 占比双行）
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (s.textMode === 'inside') {
        var hasPhotoInside = !!(photoEntry && photoEntry.img);
        var fSize = Math.round(w * 0.036 * (s.labelSize || 1.0));
        ctx.font = '700 ' + fSize + 'px ' + fontFam;
        if (hasPhotoInside) {
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = 'rgba(0,0,0,0.68)';
          ctx.shadowBlur = w * 0.015;
        } else {
          ctx.fillStyle = atm.cardInk;
        }
        drawWrappedText(ctx, slotData.title, x + sw * 0.5, y + sh * 0.5, sw * 0.86, fSize * 1.32, 2);
      } else if (s.textMode === 'below') {
        var capSize = Math.round(w * (genes.layout === 'anatomy' ? 0.029 : 0.034));
        ctx.font = '600 ' + capSize + 'px ' + fontFam;
        var isCenterHighlight = (genes.layout === 'grid9' && i === 4);
        if (isCenterHighlight && genes.typo === 'glitch_serif') {
          ctx.fillStyle = atm.accent2 || '#ff244c';
          ctx.fillText(slotData.title, x + sw * 0.5 + w * 0.003, y + sh + capSize * 0.92);
          ctx.fillStyle = atm.accent || '#2848ff';
          ctx.fillText(slotData.title, x + sw * 0.5 - w * 0.002, y + sh + capSize * 0.92);
        } else {
          ctx.fillStyle = isCenterHighlight ? (atm.accent || atm.ink) : atm.ink;
          drawWrappedText(ctx, slotData.title, x + sw * 0.5, y + sh + capSize * 0.96, sw * 1.12, capSize * 1.25, 2);
        }
      } else if (s.textMode === 'ratio') {
        // 顶部跨框大号百分比（呼应 IMG_7587）
        var pctSize = Math.round(w * 0.070);
        ctx.font = '700 ' + pctSize + 'px Georgia, "Songti SC", serif';
        ctx.fillStyle = atm.accent || '#3d6eff';
        ctx.shadowColor = atm.isDark ? 'rgba(61, 110, 255, 0.55)' : 'rgba(0,0,0,0.12)';
        ctx.shadowBlur = w * 0.014;
        ctx.fillText(String(slotData.percent || 16) + '%', x + sw * 0.5, y - pctSize * 0.08);
        ctx.shadowBlur = 0;

        // 诗意标题
        var rTitleSize = Math.round(w * 0.042);
        ctx.font = '700 ' + rTitleSize + 'px ' + fontFam;
        ctx.fillStyle = atm.accent2 || atm.accent;
        ctx.fillText(slotData.title, x + sw * 0.5, y + sh + rTitleSize * 0.92);

        // 两行诗意注脚
        var rNoteSize = Math.round(w * 0.023);
        ctx.font = '400 ' + rNoteSize + 'px ' + fontFam;
        ctx.fillStyle = atm.mutedInk;
        drawWrappedText(ctx, slotData.note || '', x + sw * 0.5, y + sh + rTitleSize * 2.15, sw * 1.06, rNoteSize * 1.45, 2);
      } else if (genes.layout === 'jigsaw') {
        var jSize = Math.round(w * 0.036);
        ctx.font = '700 ' + jSize + 'px ' + fontFam;
        ctx.fillStyle = i === 1 ? (atm.accent2 || '#e65b65') : (i === 2 ? (atm.accent || '#7ec8ff') : atm.ink);
        if (s.textMode === 'above') {
          ctx.fillText(slotData.title, x + sw * 0.5, y - jSize * 1.05);
        } else if (s.textMode === 'below') {
          ctx.fillText(slotData.title, x + sw * 0.5, y + sh + jSize * 1.15);
        } else if (s.textMode === 'left') {
          drawVerticalText(ctx, slotData.title, x - jSize * 1.15, y + sh * 0.5, jSize * 1.18);
        } else if (s.textMode === 'right') {
          drawVerticalText(ctx, slotData.title, x + sw + jSize * 1.15, y + sh * 0.5, jSize * 1.18);
        } else if (s.textMode === 'center') {
          ctx.shadowColor = 'rgba(0,0,0,0.8)';
          ctx.shadowBlur = w * 0.015;
          ctx.fillStyle = '#ffffff';
          ctx.fillText(slotData.title, x + sw * 0.5, y + sh * 0.52);
        }
      }

      ctx.restore();
    }

    // 错层梦境底部呼吸装饰空白条（还原 35150426 / 0AFE8BC3 右下收束韵律）
    if (genes.layout === 'scatter' && prog > 0.7) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (prog - 0.7) / 0.3);
      ctx.fillStyle = atm.cardTones[9];
      ctx.fillRect(w * 0.662, h * 0.882, w * 0.236, h * 0.042);
      ctx.restore();
    }

    // 3. 标题
    if (prog > 0.25) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (prog - 0.25) / 0.45);
      drawExportTitle(ctx, w, h, state, prog);
      ctx.restore();
    }

    // 4. 淡雅落款 / 朱红印章（若用户未隐藏）
    if (!state.hideSignature && state.signature && prog > 0.75) {
      drawExportSignature(ctx, w, h, state, atm, fontFam);
    }

    // 5. 破格前景叠层
    if (prog > 0.6) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (prog - 0.6) / 0.4);
      var fgTemp = document.createElement('canvas');
      fgTemp.width = w;
      fgTemp.height = h;
      drawForeground(fgTemp.getContext('2d'), w, h, state, t, 0, 0);
      ctx.drawImage(fgTemp, 0, 0);
      ctx.restore();
    }
  }

  function drawExportSignature(ctx, w, h, state, atm, fontFam) {
    var genes = state.genes;
    ctx.save();
    if (genes.layout === 'anatomy') {
      var meta = global.Constitute.lexicon.getSubjectMeta(state.heroSubject);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(w * 0.056) + 'px "Songti SC", "Noto Serif CJK SC", serif';
      ctx.fillStyle = atm.isDark ? atm.accent : '#c41e28';
      ctx.fillText(meta.seal || '壹', w * 0.50, h * 0.875);
    } else if (genes.frame === 'boil' || genes.overlay === 'ribbon') {
      // 朱红小印章（右上或左下）
      var sealText = String(state.signature).slice(0, 4);
      var sx = w * 0.84;
      var sy = h * 0.088;
      var sw = w * 0.072;
      var sh = h * 0.054;
      ctx.fillStyle = '#b9443e';
      ctx.globalAlpha = 0.88;
      ctx.fillRect(sx - sw * 0.5, sy - sh * 0.5, sw, sh);
      ctx.fillStyle = '#fffaf4';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 ' + Math.round(w * 0.022) + 'px ' + fontFam;
      ctx.fillText(sealText.slice(0, 2), sx, sy);
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '400 ' + Math.round(w * 0.024) + 'px ' + fontFam;
      ctx.fillStyle = atm.mutedInk;
      var label = '——  ' + state.signature + '  ——';
      ctx.fillText(label, w * 0.50, h * 0.960);
    }
    ctx.restore();
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /**
   * 渲染两图悬念组图的「第 1 张：主词极简艺术封面」（1080 × 1440）
   */
  function renderCoverSlideToCanvas(canvas, state, t) {
    var w = canvas.width;
    var h = canvas.height;
    var ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    var genes = state.genes;
    var atm = global.Constitute.genes.getAtmosphere(genes.atmosphere);
    var fontFam = getFontFamilyForTypo(genes.typo);
    var subject = String(state.heroSubject || '我');
    var chars = Array.from ? Array.from(subject) : subject.split('');

    drawAtmosphere(ctx, w, h, state, t, 0, 0);

    // 柔光主词居中凝视
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var bigSize = Math.round(w * (chars.length === 1 ? 0.30 : (chars.length === 2 ? 0.21 : 0.145)));
    ctx.font = '700 ' + bigSize + 'px ' + fontFam;
    ctx.shadowColor = atm.isDark ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.9)';
    ctx.shadowBlur = w * 0.045;
    ctx.fillStyle = atm.ink;
    ctx.fillText(subject, w * 0.50, h * 0.46);

    // 极轻引导副文
    ctx.shadowBlur = 0;
    ctx.font = '400 ' + Math.round(w * 0.032) + 'px ' + fontFam;
    ctx.fillStyle = atm.mutedInk;
    ctx.fillText('由什么构成 · 滑动展开', w * 0.50, h * 0.62);
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // 6. 动态 Live 实况 MP4 探测与离屏录制（优先探测 video/mp4，不兼容端安全降级）
  // --------------------------------------------------------------------------
  function getSupportedMp4MimeType() {
    if (typeof global.MediaRecorder !== 'function') {
      return null;
    }
    var probe = document.createElement('canvas');
    if (typeof probe.captureStream !== 'function') {
      return null;
    }
    var candidates = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4;codecs=h264',
      'video/mp4'
    ];
    for (var i = 0; i < candidates.length; i += 1) {
      if (typeof global.MediaRecorder.isTypeSupported === 'function' &&
          global.MediaRecorder.isTypeSupported(candidates[i])) {
        return candidates[i];
      }
    }
    return null;
  }

  function blobToDataUri(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('blob_read_failed')); };
      reader.readAsDataURL(blob);
    });
  }

  /**
   * 离屏录制 2.4 秒电影感开屏快闪 + 展开呼吸 MP4（用于 postNote live_photo_resources）
   */
  function recordLivePhotoMp4(state, onProgress) {
    var mime = getSupportedMp4MimeType();
    if (!mime) {
      return Promise.reject(new Error('mp4_unsupported'));
    }
    return new Promise(function (resolve, reject) {
      var canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 960;
      var ctx = canvas.getContext('2d');
      var stream;
      var recorder;
      try {
        stream = canvas.captureStream(24);
        recorder = new global.MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: 2600000
        });
      } catch (e) {
        reject(e);
        return;
      }

      var chunks = [];
      recorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };
      recorder.onerror = function () {
        reject(new Error('recorder_error'));
      };
      recorder.onstop = function () {
        var blob = new Blob(chunks, { type: 'video/mp4' });
        blobToDataUri(blob).then(resolve, reject);
      };

      var duration = 2.4;
      var startAt = Date.now();
      recorder.start();

      function tick() {
        var elapsed = (Date.now() - startAt) / 1000;
        if (typeof onProgress === 'function') {
          onProgress(Math.min(1, elapsed / duration));
        }
        if (elapsed < 0.55) {
          // 0.0 - 0.55s: 主词居中凝视
          renderCoverSlideToCanvas(canvas, state, elapsed);
        } else if (elapsed < 1.15) {
          // 0.55 - 1.15s: 意识快闪切片
          renderFlashFrame(ctx, canvas.width, canvas.height, state, elapsed);
        } else {
          // 1.15 - 2.40s: 丝滑展开 + 呼吸定格
          var reveal = Math.min(1, (elapsed - 1.15) / 0.65);
          renderFullPosterToCanvas(canvas, state, elapsed, reveal);
        }
        if (elapsed < duration) {
          global.requestAnimationFrame(tick);
        } else {
          try {
            recorder.stop();
          } catch (err) {
            reject(err);
          }
        }
      }
      tick();
    });
  }

  function renderFlashFrame(ctx, w, h, state, t) {
    var atm = global.Constitute.genes.getAtmosphere(state.genes.atmosphere);
    var fontFam = getFontFamilyForTypo(state.genes.typo);
    var step = Math.floor((t - 0.55) / 0.11);
    var slot = state.slots[step % state.slots.length] || { title: state.heroSubject };

    drawAtmosphere(ctx, w, h, state, t, 0, 0);

    // 几何色切片闪现
    ctx.save();
    ctx.fillStyle = atm.cardTones[step % atm.cardTones.length];
    ctx.globalAlpha = 0.85;
    var bx = w * (0.14 + (step % 3) * 0.18);
    var by = h * (0.24 + (step % 2) * 0.24);
    ctx.fillRect(bx, by, w * 0.44, h * 0.24);
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 ' + Math.round(w * 0.088) + 'px ' + fontFam;
    ctx.fillStyle = atm.ink;
    ctx.fillText(slot.title, w * 0.5, h * 0.48);
    ctx.restore();
  }

  global.Constitute.art = {
    drawAtmosphere: drawAtmosphere,
    drawForeground: drawForeground,
    buildJigsawSvgPath: buildJigsawSvgPath,
    renderFullPosterToCanvas: renderFullPosterToCanvas,
    renderCoverSlideToCanvas: renderCoverSlideToCanvas,
    getSupportedMp4MimeType: getSupportedMp4MimeType,
    recordLivePhotoMp4: recordLivePhotoMp4
  };
}(window));

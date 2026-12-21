/*!
 * 인생 영수증 · Life Receipt — receipt-canvas.js
 * Renders the receipt to a 2× high-DPI PNG canvas using only Canvas 2D
 * and the self-hosted Nanum Gothic Coding font. No DOM rasterisation.
 */
(function (global) {
  'use strict';

  var LR = global.LifeReceipt || (typeof require === 'function' ? require('./core.js') : null);

  var W = 420;            /* CSS px width of the paper */
  var PAD = 30;
  var TEETH_W = 14;
  var TEETH_D = 9;
  var FONT_FAMILY = '"Nanum Gothic Coding", "D2Coding", ui-monospace, "Courier New", monospace';

  function font(weight, size) { return weight + ' ' + size + 'px ' + FONT_FAMILY; }

  function fitText(mc, str, f, maxW) {
    mc.font = f;
    var s = String(str == null ? '' : str);
    if (mc.measureText(s).width <= maxW) return s;
    var chars = Array.from(s);
    while (chars.length > 1 && mc.measureText(chars.join('') + '…').width > maxW) chars.pop();
    return chars.join('') + '…';
  }

  function wrapTokens(mc, str, f, maxW) {
    mc.font = f;
    var out = [];
    var paras = String(str == null ? '' : str).split('\n');
    var wordChar = /[A-Za-z0-9₩$%.,'’\-\/+:]/;
    for (var pi = 0; pi < paras.length; pi++) {
      var para = paras[pi];
      if (!para) { out.push(''); continue; }
      var tokens = [];
      var cur = '';
      var chars = Array.from(para);
      for (var ci = 0; ci < chars.length; ci++) {
        var ch = chars[ci];
        if (wordChar.test(ch)) cur += ch;
        else {
          if (cur) { tokens.push(cur); cur = ''; }
          tokens.push(ch);
        }
      }
      if (cur) tokens.push(cur);
      var line = '';
      for (var i = 0; i < tokens.length; i++) {
        var tok = tokens[i];
        if (tok === ' ') {
          if (line !== '') {
            if (mc.measureText(line + ' ').width <= maxW) line += ' ';
            else { out.push(line); line = ''; }
          }
          continue;
        }
        if (line === '' || mc.measureText(line + tok).width <= maxW) {
          line += tok;
        } else {
          out.push(line);
          line = tok;
        }
        while (mc.measureText(line).width > maxW && Array.from(line).length > 1) {
          var arr = Array.from(line);
          var cut = arr.length - 1;
          while (cut > 1 && mc.measureText(arr.slice(0, cut).join('')).width > maxW) cut--;
          out.push(arr.slice(0, cut).join(''));
          line = arr.slice(cut).join('');
        }
      }
      out.push(line);
    }
    return out;
  }

  function prepare(R, pal) {
    var mc = document.createElement('canvas').getContext('2d');
    var left = PAD, right = W - PAD, cw = right - left;
    var AMT_COL = 78;
    var TIME_COL = 56;
    var timeRight = right - AMT_COL;
    var nameMaxW = timeRight - TIME_COL - left - 10;

    var fItems = font(400, 12.5);
    var fMetaV = font(700, 11.5);
    var fStore = font(700, 21);

    var data = {
      palette: pal,
      storeName: fitText(mc, R.storeName, fStore, cw),
      metas: [
        [R.T.metaNo, fitText(mc, R.receiptNo, fMetaV, cw - 86)],
        [R.T.metaDate, fitText(mc, R.dateText, fMetaV, cw - 86)],
        [R.T.metaTitle, fitText(mc, R.title, fMetaV, cw - 86)]
      ],
      items: R.items.map(function (it) {
        return {
          name: fitText(mc, it.name, fItems, nameMaxW),
          timeText: fitText(mc, it.timeText, fItems, TIME_COL),
          amtText: fitText(mc, it.amtText, fItems, AMT_COL)
        };
      }),
      empty: R.empty,
      empty1: fitText(mc, R.T.emptyReceipt1, font(400, 12), cw),
      empty2: fitText(mc, R.T.emptyReceipt2, font(400, 11), cw),
      unaccountedLabel: fitText(mc, R.unaccounted.label, font(400, 11.5), cw - 70),
      unaccountedTime: R.unaccounted.timeText,
      over: R.unaccounted.over,
      overLabel: R.T.over24Label,
      overTime: R.unaccounted.over ? '+' + R.unaccounted.overTimeText : '',
      summary: [
        [R.T.totalTimeLabel, R.summary.totalTime],
        [R.T.totalAmtLabel, R.summary.totalAmount],
        [R.T.valueLabel, R.summary.valuePerHour],
        [R.T.balanceLabel, R.summary.balance]
      ],
      noteLines: wrapTokens(mc, R.summary.valueNote, font(400, 9.3), cw),
      shares: R.ratio.shares,
      totalMinutes: R.metrics.totalMinutes,
      legendLines: wrapTokens(
        mc,
        R.ratio.legend.map(function (l) { return l.label + ' ' + l.timeText; }).join('  ·  '),
        font(400, 10),
        cw
      ),
      verdictLabel: R.T.verdictLabel,
      verdictLines: wrapTokens(mc, R.oneLiner.quoted, font(700, 14.5), cw - 26),
      barcode: R.barcode,
      barcodeCode: R.barcodeCode,
      thanks1: fitText(mc, R.T.thanks1, font(700, 12), cw),
      thanks2: fitText(mc, R.T.thanks2, font(400, 11.5), cw),
      taglineLines: wrapTokens(mc, R.T.tagline, font(400, 9.3), cw - 8),
      privacyLines: wrapTokens(mc, R.T.privacy1, font(400, 9.3), cw - 8).concat(wrapTokens(mc, R.T.privacy2, font(400, 9.3), cw - 8)),
      colItem: R.T.itemCol,
      colTime: R.T.timeCol,
      colAmt: R.T.amtCol,
      timeRight: timeRight,
      nameMaxW: nameMaxW
    };
    return data;
  }

  function paperPath(ctx, H) {
    var tw = W / Math.round(W / TEETH_W);
    ctx.beginPath();
    ctx.moveTo(0, TEETH_D);
    for (var x = 0; x < W; x += tw) {
      ctx.lineTo(x + tw / 2, 0);
      ctx.lineTo(x + tw, TEETH_D);
    }
    ctx.lineTo(W, H - TEETH_D);
    for (var x2 = W; x2 > 0; x2 -= tw) {
      ctx.lineTo(x2 - tw / 2, H);
      ctx.lineTo(x2 - tw, H - TEETH_D);
    }
    ctx.closePath();
  }

  function paint(ctx, phase, D) {
    var pal = D.palette;
    var ink = pal.ink, soft = pal.soft, line = pal.line;
    var left = PAD, right = W - PAD, cx = W / 2, cw = right - left;
    var y = TEETH_D + 30;
    var draw = phase === 'draw';

    function T(str, x, yPos, f, color, align, spacing) {
      if (!draw) return;
      ctx.font = f;
      ctx.fillStyle = color || ink;
      ctx.textAlign = align || 'left';
      ctx.textBaseline = 'alphabetic';
      if (spacing != null && 'letterSpacing' in ctx) ctx.letterSpacing = spacing + 'px';
      ctx.fillText(str, x, yPos);
      if (spacing != null && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
    }
    function rule(yPos, opts) {
      if (!draw) return;
      opts = opts || {};
      ctx.save();
      ctx.strokeStyle = opts.color || line;
      ctx.lineWidth = opts.width || 1;
      ctx.beginPath();
      if (opts.double) {
        ctx.setLineDash([]);
        ctx.lineWidth = 1.4;
        ctx.moveTo(left, yPos);
        ctx.lineTo(right, yPos);
        ctx.moveTo(left, yPos + 3.2);
        ctx.lineTo(right, yPos + 3.2);
      } else {
        ctx.setLineDash(opts.dash || []);
        ctx.moveTo(left, yPos);
        ctx.lineTo(right, yPos);
      }
      ctx.stroke();
      ctx.restore();
    }
    function rect(x, yPos, w, h, fillStyle, radius) {
      if (!draw) return;
      ctx.fillStyle = fillStyle;
      if (radius && ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(x, yPos, w, h, radius);
        ctx.fill();
      } else {
        ctx.fillRect(x, yPos, w, h);
      }
    }
    var dash = [3, 3.4];

    /* ---------- store header ---------- */
    y += 6;
    T(D.storeName, cx, y, font(700, 21), ink, 'center', 1.5);
    y += 16;
    T(D.storeSub || '', cx, y, font(400, 9.5), soft, 'center', 2.4);
    y += 15;
    T(D.storeHours || '', cx, y, font(400, 10), soft, 'center', 0.4);
    y += 17;
    rule(y, { dash: dash });
    y += 16;

    /* ---------- meta ---------- */
    var fL = font(400, 11.5), fV = font(700, 11.5);
    for (var mi = 0; mi < D.metas.length; mi++) {
      T(D.metas[mi][0], left, y, fL, soft);
      T(D.metas[mi][1], right, y, fV, ink, 'right');
      y += 19;
    }
    y -= 3;
    rule(y, { dash: dash });
    y += 18;

    /* ---------- column headers ---------- */
    var fCol = font(400, 10);
    T(D.colItem, left, y, fCol, soft, 'left', 0.8);
    T(D.colTime, D.timeRight, y, fCol, soft, 'right', 0.8);
    T(D.colAmt, right, y, fCol, soft, 'right', 0.8);
    y += 10;
    rule(y, { dash: dash });
    y += 21;

    /* ---------- items ---------- */
    var fItem = font(400, 12.5);
    if (D.empty) {
      T(D.empty1, cx, y, font(400, 12), soft, 'center');
      y += 21;
      T(D.empty2, cx, y, font(400, 11), soft, 'center');
      y += 14;
    } else {
      for (var ii = 0; ii < D.items.length; ii++) {
        var it = D.items[ii];
        T(it.name, left, y, fItem, ink);
        if (draw) {
          ctx.font = fItem;
          var nameW = ctx.measureText(it.name).width;
          var dotStart = left + nameW + 7;
          var dotEnd = D.timeRight - 52;
          if (dotEnd - dotStart > 8) {
            ctx.save();
            ctx.strokeStyle = line;
            ctx.lineWidth = 1.3;
            ctx.lineCap = 'round';
            ctx.setLineDash([0.1, 4]);
            ctx.beginPath();
            ctx.moveTo(dotStart, y - 3.4);
            ctx.lineTo(dotEnd, y - 3.4);
            ctx.stroke();
            ctx.restore();
          }
        }
        T(it.timeText, D.timeRight, y, fItem, ink, 'right');
        T(it.amtText, right, y, fItem, ink, 'right');
        y += 23;
      }
      y -= 4;
    }
    y += 11;
    rule(y, { dash: dash });
    y += 19;

    /* ---------- unaccounted / over 24h ---------- */
    T(D.unaccountedLabel, left, y, font(400, 11.5), soft);
    T(D.unaccountedTime, right, y, font(400, 11.5), ink, 'right');
    y += 19;
    if (D.over) {
      T(D.overLabel, left, y, font(700, 12), ink);
      T(D.overTime, right, y, font(700, 12), ink, 'right');
      y += 19;
    }
    y -= 4;
    rule(y, { double: true, color: ink });
    y += 22;

    /* ---------- summary ---------- */
    var SUM_ORDER = [0, 1, 2, 3];
    for (var si = 0; si < SUM_ORDER.length; si++) {
      var row = D.summary[SUM_ORDER[si]];
      T(row[0], left, y, font(400, 12), ink);
      T(row[1], right, y, font(700, 13), ink, 'right');
      y += 23;
    }
    for (var ni = 0; ni < D.noteLines.length; ni++) {
      y += 12;
      T(D.noteLines[ni], right, y, font(400, 9.3), soft, 'right');
    }
    y += 12;

    /* ---------- ratio bar ---------- */
    var barH = 11;
    var barY = y;
    var segs = [];
    if (D.totalMinutes > 0) {
      if (D.shares.recover > 0) segs.push({ kind: 'recover', frac: D.shares.recover });
      if (D.shares.consume > 0) segs.push({ kind: 'consume', frac: D.shares.consume });
      if (D.shares.neutral > 0) segs.push({ kind: 'neutral', frac: D.shares.neutral });
    }
    if (draw) {
      if (!segs.length) {
        rect(left, barY, cw, barH, pal.line, 2);
      } else {
        var gap = segs.length > 1 ? 2.5 : 0;
        var avail = cw - gap * (segs.length - 1);
        var x = left;
        for (var sg = 0; sg < segs.length; sg++) {
          var seg = segs[sg];
          var segW = Math.max(2, avail * seg.frac);
          if (seg.kind === 'recover') {
            rect(x, barY, segW, barH, ink, 1.5);
          } else if (seg.kind === 'consume') {
            rect(x, barY, segW, barH, pal.shade, 1.5);
            ctx.save();
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(x, barY, segW, barH, 1.5); else ctx.rect(x, barY, segW, barH);
            ctx.clip();
            ctx.strokeStyle = ink;
            ctx.globalAlpha = 0.8;
            ctx.lineWidth = 1.4;
            for (var d = -barH; d < segW + barH; d += 4.2) {
              ctx.beginPath();
              ctx.moveTo(x + d, barY + barH);
              ctx.lineTo(x + d + barH, barY);
              ctx.stroke();
            }
            ctx.restore();
          } else {
            rect(x, barY, segW, barH, line, 1.5);
          }
          x += segW + gap;
        }
      }
    }
    y += barH + 17;
    for (var li = 0; li < D.legendLines.length; li++) {
      T(D.legendLines[li], cx, y, font(400, 10), soft, 'center', 0.2);
      y += li < D.legendLines.length - 1 ? 14 : 0;
    }
    y += 14;
    rule(y, { dash: dash });
    y += 22;

    /* ---------- verdict ---------- */
    T(D.verdictLabel, cx, y, font(400, 9.6), soft, 'center', 2);
    y += 22;
    var fQuote = font(700, 14.5);
    for (var vi = 0; vi < D.verdictLines.length; vi++) {
      T(D.verdictLines[vi], cx, y, fQuote, ink, 'center');
      y += 23;
    }
    y -= 5;
    y += 12;
    rule(y, { dash: dash });
    y += 20;

    /* ---------- barcode ---------- */
    if (D.barcode) {
      var totalW = Math.min(300, cw);
      var modW = totalW / D.barcode.totalWidth;
      var bx = cx - totalW / 2;
      var barTop = y - 12;
      var barH2 = 36;
      if (draw) {
        ctx.fillStyle = ink;
        var bxCur = bx;
        for (var b = 0; b < D.barcode.modules.length; b++) {
          var mod = D.barcode.modules[b];
          var wPx = mod.w * modW;
          if (mod.bar) {
            var bw = Math.max(0.8, wPx);
            ctx.fillRect(bxCur, barTop, bw, barH2);
          }
          bxCur += wPx;
        }
      }
      y = barTop + barH2 + 14;
      T(D.barcodeCode, cx, y, font(400, 9.4), soft, 'center', 2.2);
      y += 16;
    }

    /* ---------- footer ---------- */
    y += 4;
    T(D.thanks1, cx, y, font(700, 12), ink, 'center');
    y += 18;
    T(D.thanks2, cx, y, font(400, 11.5), ink, 'center');
    y += 18;
    for (var ti = 0; ti < D.taglineLines.length; ti++) {
      T(D.taglineLines[ti], cx, y, font(400, 9.3), soft, 'center');
      y += 13;
    }
    y += 1;
    for (var pi = 0; pi < D.privacyLines.length; pi++) {
      T(D.privacyLines[pi], cx, y, font(400, 9.3), soft, 'center');
      y += 13;
    }
    y += 18 + TEETH_D;
    return y;
  }

  /**
   * drawReceipt(canvas, state, lang, {scale:2, offset:0})
   * Returns {width, height} in device pixels.
   */
  function drawReceipt(canvas, state, lang, opts) {
    opts = opts || {};
    var scale = Math.max(1, Math.min(4, Number(opts.scale) || 2));
    var theme = (state && LR.THEME_IDS.indexOf(state.theme) >= 0) ? state.theme : 'classic';
    var pal = LR.PALETTES[theme];
    var R = LR.buildReceipt(state, lang, { offset: opts.offset || 0 });
    var D = prepare(R, pal);
    D.storeSub = R.storeSub;
    D.storeHours = R.storeHours;

    var mctx = document.createElement('canvas').getContext('2d');
    var H = Math.ceil(paint(mctx, 'measure', D));
    H = Math.max(H, 640);

    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    var ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(scale, scale);

    /* paper cut with serrated top & bottom */
    paperPath(ctx, H);
    ctx.fillStyle = pal.paper;
    ctx.fill();

    ctx.save();
    paperPath(ctx, H);
    ctx.clip();
    /* soft depth at the slot and bottom curl */
    var gTop = ctx.createLinearGradient(0, 0, 0, 90);
    gTop.addColorStop(0, 'rgba(0,0,0,0.05)');
    gTop.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, W, 90);
    var gBot = ctx.createLinearGradient(0, H - 110, 0, H);
    gBot.addColorStop(0, 'rgba(0,0,0,0)');
    gBot.addColorStop(1, 'rgba(0,0,0,0.035)');
    ctx.fillStyle = gBot;
    ctx.fillRect(0, H - 110, W, 110);

    paint(ctx, 'draw', D);
    ctx.restore();
    ctx.restore();

    return { width: canvas.width, height: canvas.height };
  }

  global.LifeReceiptCanvas = { drawReceipt: drawReceipt, WIDTH: W };
})(typeof window !== 'undefined' ? window : this);

/*!
 * 인생 영수증 · Life Receipt — app.js
 * DOM binding, live receipt rendering, PNG save, text/link copy.
 * Everything stays in memory: no browser storage, no cookies, no network requests.
 */
(function () {
  'use strict';

  var LR = window.LifeReceipt;
  var LC = window.LifeReceiptCanvas;
  var byId = function (id) { return document.getElementById(id); };

  var META_DESC = {
    ko: '오늘 쓴 시간과 돈을 편의점 영수증처럼 한 장에 정산해 주는 무료 웹앱. 프리셋으로 시작하고 항목을 고치면 영수증이 실시간으로 찍힙니다. 로그인·저장·전송 없이 브라우저에서만 동작합니다.',
    en: 'Turn the hours and money you spent today into a crisp thermal receipt. Pick a preset, tweak the lines, and watch it print live. No login, no storage, no tracking — everything stays in your browser.'
  };
  var THEME_COLORS = { classic: '#e7e1d3', cream: '#e2d6bd', night: '#141311' };

  var state = { title: '', date: '', theme: 'classic', lang: 'ko', items: [] };
  var lang = 'ko';
  var activePreset = null;
  var lineOffset = 0;
  var idSeq = 0;
  var toastTimer = null;
  var toastAction = null;
  var lastPng = null;

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */
  function t(key) { return LR.t(lang, key); }
  function tf(key, vars) { return LR.tf(lang, key, vars); }
  function nextId() {
    var id;
    do { idSeq += 1; id = 'n' + idSeq; } while (state.items.some(function (it) { return it.id === id; }));
    return id;
  }
  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }
  function snapshotState() {
    return {
      title: state.title,
      date: state.date,
      theme: state.theme,
      lang: lang,
      items: state.items.map(function (it) {
        return { id: it.id, cat: it.cat, labelKey: it.labelKey, label: it.label, minutes: it.minutes, amount: it.amount };
      })
    };
  }
  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function scrollIntoViewSoft(el) {
    if (!el || !el.scrollIntoView) return;
    try { el.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); }
    catch (err) { el.scrollIntoView(); }
  }

  /* ------------------------------------------------------------------ *
   * i18n
   * ------------------------------------------------------------------ */
  function applyTexts() {
    document.documentElement.lang = lang;
    state.lang = lang;
    document.title = t('docTitle');
    var meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', META_DESC[lang]);
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = t(nodes[i].getAttribute('data-i18n'));
    }
    var ariaNodes = document.querySelectorAll('[data-i18n-aria-label]');
    for (var j = 0; j < ariaNodes.length; j++) {
      ariaNodes[j].setAttribute('aria-label', t(ariaNodes[j].getAttribute('data-i18n-aria-label')));
    }
    var phNodes = document.querySelectorAll('[data-i18n-placeholder]');
    for (var k = 0; k < phNodes.length; k++) {
      phNodes[k].setAttribute('placeholder', t(phNodes[k].getAttribute('data-i18n-placeholder')));
    }
    var langBtns = document.querySelectorAll('.lang-toggle [data-lang]');
    for (var b = 0; b < langBtns.length; b++) {
      langBtns[b].setAttribute('aria-pressed', langBtns[b].getAttribute('data-lang') === lang ? 'true' : 'false');
    }
  }

  /* ------------------------------------------------------------------ *
   * Render: presets
   * ------------------------------------------------------------------ */
  function renderPresets() {
    var wrap = byId('preset-list');
    wrap.textContent = '';
    LR.PRESETS.forEach(function (p, idx) {
      var meta = LR.presetMeta(p);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-card';
      btn.dataset.preset = p.id;
      btn.setAttribute('aria-pressed', activePreset === p.id ? 'true' : 'false');

      var no = document.createElement('span');
      no.className = 'preset-no';
      no.setAttribute('aria-hidden', 'true');
      no.textContent = '0' + (idx + 1);

      var name = document.createElement('span');
      name.className = 'preset-name';
      name.textContent = lang === 'en' ? p.en : p.ko;

      var tag = document.createElement('span');
      tag.className = 'preset-tag';
      tag.textContent = lang === 'en' ? p.tagEn : p.tagKo;

      var stats = document.createElement('span');
      stats.className = 'preset-stats';
      stats.textContent = LR.fmtHM(meta.totalMinutes) + ' · ' + LR.fmtWon(meta.totalAmount);

      btn.appendChild(no);
      btn.appendChild(name);
      btn.appendChild(tag);
      btn.appendChild(stats);
      wrap.appendChild(btn);
    });
  }

  /* ------------------------------------------------------------------ *
   * Render: quick add + item rows
   * ------------------------------------------------------------------ */
  function renderQuickAdd() {
    var wrap = byId('quick-add');
    wrap.textContent = '';
    LR.QUICK_ADD_IDS.forEach(function (catId) {
      var cat = LR.CATEGORY_MAP[catId];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.add = cat.id;

      var dot = document.createElement('span');
      dot.className = 'chip-dot chip-dot--' + cat.kind;
      dot.setAttribute('aria-hidden', 'true');

      var label = document.createElement('span');
      label.className = 'chip-label';
      label.textContent = lang === 'en' ? cat.en : cat.ko;

      var plus = document.createElement('span');
      plus.className = 'chip-plus';
      plus.setAttribute('aria-hidden', 'true');
      plus.textContent = '＋';

      btn.appendChild(dot);
      btn.appendChild(label);
      btn.appendChild(plus);
      wrap.appendChild(btn);
    });
  }

  function srLabel(forId, text) {
    var lab = document.createElement('label');
    lab.className = 'sr-only';
    lab.setAttribute('for', forId);
    lab.textContent = text;
    return lab;
  }

  function buildItemRow(item) {
    var name = LR.displayName(item, lang);
    var li = document.createElement('li');
    li.className = 'item';
    li.dataset.id = item.id;
    li.dataset.kind = LR.getCategory(item.cat).kind;

    var dot = document.createElement('span');
    dot.className = 'item-dot';
    dot.setAttribute('aria-hidden', 'true');

    var nameId = 'name-' + item.id;
    var hId = 'h-' + item.id;
    var mId = 'm-' + item.id;
    var aId = 'amt-' + item.id;

    li.appendChild(dot);
    li.appendChild(srLabel(nameId, t('labelName')));
    var nameInput = document.createElement('input');
    nameInput.className = 'item-name';
    nameInput.id = nameId;
    nameInput.type = 'text';
    nameInput.maxLength = LR.MAX_LABEL;
    nameInput.autocomplete = 'off';
    nameInput.spellcheck = false;
    nameInput.value = name;
    li.appendChild(nameInput);

    var time = document.createElement('div');
    time.className = 'item-time';

    var minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'step';
    minus.dataset.step = '-15';
    minus.setAttribute('aria-label', tf('ariaMinus', { name: name }));
    minus.textContent = '−';

    var hLab = srLabel(hId, tf('labelHours', { name: name }));
    var hInput = document.createElement('input');
    hInput.className = 'num num-h';
    hInput.id = hId;
    hInput.type = 'text';
    hInput.inputMode = 'numeric';
    hInput.pattern = '[0-9]*';
    hInput.maxLength = 2;
    hInput.autocomplete = 'off';
    hInput.value = String(Math.floor(item.minutes / 60));

    var hUnit = document.createElement('span');
    hUnit.className = 'unit';
    hUnit.setAttribute('aria-hidden', 'true');
    hUnit.textContent = 'h';

    var mLab = srLabel(mId, tf('labelMinutes', { name: name }));
    var mInput = document.createElement('input');
    mInput.className = 'num num-m';
    mInput.id = mId;
    mInput.type = 'text';
    mInput.inputMode = 'numeric';
    mInput.pattern = '[0-9]*';
    mInput.maxLength = 2;
    mInput.autocomplete = 'off';
    mInput.value = String(item.minutes % 60);

    var mUnit = document.createElement('span');
    mUnit.className = 'unit';
    mUnit.setAttribute('aria-hidden', 'true');
    mUnit.textContent = 'm';

    var plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'step';
    plus.dataset.step = '15';
    plus.setAttribute('aria-label', tf('ariaPlus', { name: name }));
    plus.textContent = '+';

    time.appendChild(minus);
    time.appendChild(hLab);
    time.appendChild(hInput);
    time.appendChild(hUnit);
    time.appendChild(mLab);
    time.appendChild(mInput);
    time.appendChild(mUnit);
    time.appendChild(plus);
    li.appendChild(time);

    var amtWrap = document.createElement('div');
    amtWrap.className = 'item-amt';
    var won = document.createElement('span');
    won.className = 'won';
    won.setAttribute('aria-hidden', 'true');
    won.textContent = '₩';
    var aLab = srLabel(aId, tf('labelAmount', { name: name }));
    var aInput = document.createElement('input');
    aInput.className = 'num num-amt';
    aInput.id = aId;
    aInput.type = 'text';
    aInput.inputMode = 'numeric';
    aInput.pattern = '[0-9]*';
    aInput.maxLength = 10;
    aInput.autocomplete = 'off';
    aInput.value = LR.fmtNum(item.amount);
    amtWrap.appendChild(won);
    amtWrap.appendChild(aLab);
    amtWrap.appendChild(aInput);
    li.appendChild(amtWrap);

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'del';
    del.dataset.del = '1';
    del.setAttribute('aria-label', tf('ariaDelete', { name: name }));
    del.textContent = '×';
    li.appendChild(del);

    return li;
  }

  function renderItemList() {
    var list = byId('item-list');
    list.textContent = '';
    state.items.forEach(function (item) { list.appendChild(buildItemRow(item)); });
  }

  function refreshRowAria(li, item) {
    var name = LR.displayName(item, lang);
    var minus = li.querySelector('[data-step="-15"]');
    var plus = li.querySelector('[data-step="15"]');
    var del = li.querySelector('[data-del]');
    var hLab = li.querySelector('label[for^="h-"]');
    var mLab = li.querySelector('label[for^="m-"]');
    var aLab = li.querySelector('label[for^="amt-"]');
    if (minus) minus.setAttribute('aria-label', tf('ariaMinus', { name: name }));
    if (plus) plus.setAttribute('aria-label', tf('ariaPlus', { name: name }));
    if (del) del.setAttribute('aria-label', tf('ariaDelete', { name: name }));
    if (hLab) hLab.textContent = tf('labelHours', { name: name });
    if (mLab) mLab.textContent = tf('labelMinutes', { name: name });
    if (aLab) aLab.textContent = tf('labelAmount', { name: name });
  }

  function syncRowTime(li, item) {
    var hInput = li.querySelector('.num-h');
    var mInput = li.querySelector('.num-m');
    var h = Math.floor(item.minutes / 60);
    var m = item.minutes % 60;
    if (hInput) hInput.value = String(h);
    if (mInput) mInput.value = String(m);
  }

  /* ------------------------------------------------------------------ *
   * Render: settings / theme
   * ------------------------------------------------------------------ */
  function renderSettings() {
    var titleInput = byId('title-input');
    if (document.activeElement !== titleInput) titleInput.value = state.title;
    titleInput.setAttribute('placeholder', t('titlePlaceholder'));
    byId('date-input').value = state.date;
  }

  function renderTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    var radios = document.querySelectorAll('input[name="theme"]');
    for (var i = 0; i < radios.length; i++) radios[i].checked = radios[i].value === state.theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[state.theme] || THEME_COLORS.classic);
  }

  /* ------------------------------------------------------------------ *
   * Render: receipt paper
   * ------------------------------------------------------------------ */
  function renderReceipt() {
    var R = LR.buildReceipt(state, lang, { offset: lineOffset });
    var T = R.T;

    byId('r-store').textContent = R.storeName;
    byId('r-sub').textContent = R.storeSub;
    byId('r-hours').textContent = R.storeHours;
    byId('r-no').textContent = R.receiptNo;
    byId('r-date').textContent = R.dateText;
    byId('r-title').textContent = R.title;

    var ul = byId('r-items');
    ul.textContent = '';
    R.items.forEach(function (it) {
      var li = document.createElement('li');
      li.className = 'r-item';
      var name = document.createElement('span');
      name.className = 'r-name';
      name.textContent = it.name;
      name.title = it.name;
      var dots = document.createElement('span');
      dots.className = 'r-dots';
      dots.setAttribute('aria-hidden', 'true');
      var time = document.createElement('span');
      time.className = 'r-time';
      time.textContent = it.timeText;
      var amt = document.createElement('span');
      amt.className = 'r-amt';
      amt.textContent = it.amtText;
      li.appendChild(name);
      li.appendChild(dots);
      li.appendChild(time);
      li.appendChild(amt);
      ul.appendChild(li);
    });
    byId('r-empty').hidden = !R.empty;
    ul.hidden = R.empty;

    byId('r-unaccounted').textContent = R.unaccounted.timeText;
    byId('r-over').hidden = !R.unaccounted.over;
    if (R.unaccounted.over) byId('r-over-time').textContent = '+' + R.unaccounted.overTimeText;

    byId('r-total-time').textContent = R.summary.totalTime;
    byId('r-total-amt').textContent = R.summary.totalAmount;
    byId('r-value').textContent = R.summary.valuePerHour;
    byId('r-balance').textContent = R.summary.balance;
    byId('r-value-note').textContent = R.summary.valueNote;

    var m = R.metrics;
    var bar = byId('r-ratio-bar');
    bar.textContent = '';
    var segs = [
      ['recover', m.recoverMinutes],
      ['consume', m.consumeMinutes],
      ['neutral', m.neutralMinutes]
    ].filter(function (s) { return s[1] > 0; });
    if (m.totalMinutes > 0) {
      segs.forEach(function (seg) {
        var el = document.createElement('span');
        el.className = 'r-seg r-seg--' + seg[0];
        el.style.flexGrow = String(seg[1]);
        bar.appendChild(el);
      });
      var pctR = Math.round(R.ratio.shares.recover * 100);
      var pctC = Math.round(R.ratio.shares.consume * 100);
      var pctN = Math.max(0, 100 - pctR - pctC);
      bar.setAttribute('aria-label', T.legendRecover + ' ' + pctR + '% · ' + T.legendConsume + ' ' + pctC + '% · ' + T.legendNeutral + ' ' + pctN + '%');
    } else {
      var blank = document.createElement('span');
      blank.className = 'r-seg r-seg--blank';
      bar.appendChild(blank);
      bar.setAttribute('aria-label', T.balanceLabel + ' ' + T.receiptNoDash);
    }

    var legend = byId('r-ratio-legend');
    legend.textContent = '';
    R.ratio.legend.forEach(function (lg) {
      var s = document.createElement('span');
      s.className = 'r-legend r-legend--' + lg.kind;
      s.textContent = lg.label + ' ' + lg.timeText;
      legend.appendChild(s);
    });

    byId('r-oneliner').textContent = R.oneLiner.quoted;
    var more = byId('btn-another');
    more.disabled = R.oneLiner.count < 2;

    var svg = byId('r-barcode');
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (R.barcode) {
      svg.setAttribute('viewBox', '0 0 ' + R.barcode.totalWidth + ' 36');
      var x = 0;
      R.barcode.modules.forEach(function (mod) {
        if (mod.bar) {
          var rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          rect.setAttribute('x', String(x));
          rect.setAttribute('y', '0');
          rect.setAttribute('width', String(mod.w));
          rect.setAttribute('height', '36');
          rect.setAttribute('fill', 'currentColor');
          svg.appendChild(rect);
        }
        x += mod.w;
      });
    }
    byId('r-barcode-code').textContent = R.barcodeCode;
    byId('r-privacy').textContent = T.privacy1 + ' ' + T.privacy2;
  }

  /* ------------------------------------------------------------------ *
   * Actions
   * ------------------------------------------------------------------ */
  function playPrint() {
    if (prefersReducedMotion()) return;
    var paper = byId('receipt-paper');
    paper.classList.remove('printing');
    void paper.offsetWidth;
    paper.classList.add('printing');
    setTimeout(function () { paper.classList.remove('printing'); }, 560);
  }

  function markPresetDirty() {
    if (activePreset !== null) {
      activePreset = null;
      renderPresets();
    }
  }

  function applyPreset(id, opts) {
    opts = opts || {};
    var preset = LR.getPreset(id);
    if (!preset) return;
    var built = LR.stateFromPreset(preset, { title: state.title, date: state.date, theme: state.theme, lang: lang });
    state.items = built.items;
    activePreset = id;
    lineOffset = 0;
    renderItemList();
    renderPresets();
    renderReceipt();
    if (!opts.silent) playPrint();
  }

  function addItem(catId, opts) {
    opts = opts || {};
    if (state.items.length >= LR.MAX_ITEMS) {
      showToast(tf('toastLimit', { max: LR.MAX_ITEMS }));
      return;
    }
    var item = LR.makeItem(catId, nextId());
    state.items.push(item);
    activePreset = null;
    lineOffset = 0;
    renderItemList();
    renderPresets();
    renderReceipt();
    var input = byId('name-' + item.id);
    if (!input) return;
    var row = input.closest('.item');
    if (opts.focusName) {
      input.focus();
      try { input.select(); } catch (err) {}
    } else if (row) {
      row.classList.add('item--new');
      setTimeout(function () { if (row) row.classList.remove('item--new'); }, 800);
    }
    scrollIntoViewSoft(row || input);
  }

  function deleteItem(id) {
    var idx = -1;
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) { idx = i; break; }
    if (idx < 0) return;
    var snapshot = {
      items: state.items.map(function (it) { return { id: it.id, cat: it.cat, labelKey: it.labelKey, label: it.label, minutes: it.minutes, amount: it.amount }; }),
      activePreset: activePreset
    };
    state.items.splice(idx, 1);
    activePreset = null;
    lineOffset = 0;
    renderItemList();
    renderPresets();
    renderReceipt();
    showToast(t('toastDeleted'), {
      actionLabel: t('toastUndo'),
      duration: 5200,
      onAction: function () {
        state.items = snapshot.items;
        activePreset = snapshot.activePreset;
        lineOffset = 0;
        renderItemList();
        renderPresets();
        renderReceipt();
        showToast(t('toastRestored'), { duration: 1800 });
      }
    });
  }

  function clearAll() {
    var snapshot = {
      items: state.items.map(function (it) { return { id: it.id, cat: it.cat, labelKey: it.labelKey, label: it.label, minutes: it.minutes, amount: it.amount }; }),
      activePreset: activePreset
    };
    state.items = [];
    activePreset = null;
    lineOffset = 0;
    renderItemList();
    renderPresets();
    renderReceipt();
    showToast(t('toastCleared'), {
      actionLabel: t('toastUndo'),
      duration: 5200,
      onAction: function () {
        state.items = snapshot.items;
        activePreset = snapshot.activePreset;
        lineOffset = 0;
        renderItemList();
        renderPresets();
        renderReceipt();
        showToast(t('toastRestored'), { duration: 1800 });
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Toast
   * ------------------------------------------------------------------ */
  function hideToast() {
    var toast = byId('toast');
    toast.hidden = true;
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    toastAction = null;
  }
  function showToast(msg, opts) {
    opts = opts || {};
    var toast = byId('toast');
    var msgEl = byId('toast-msg');
    var act = byId('toast-action');
    if (toastTimer) clearTimeout(toastTimer);
    msgEl.textContent = msg;
    toastAction = typeof opts.onAction === 'function' ? opts.onAction : null;
    if (opts.actionLabel && toastAction) {
      act.hidden = false;
      act.textContent = opts.actionLabel;
    } else {
      act.hidden = true;
      act.textContent = '';
    }
    toast.hidden = false;
    toastTimer = setTimeout(hideToast, opts.duration || 4200);
  }

  /* ------------------------------------------------------------------ *
   * Clipboard
   * ------------------------------------------------------------------ */
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, ta.value.length); } catch (err) {}
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (err) {
      return false;
    }
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  function shareUrl() {
    var code = LR.encodeShare(snapshotState());
    var u = new URL(window.location.href);
    u.hash = 'r=' + code;
    u.search = '';
    return u.href;
  }

  /* ------------------------------------------------------------------ *
   * PNG
   * ------------------------------------------------------------------ */
  function ensureFonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('400 12.5px "Nanum Gothic Coding"', '가A'),
      document.fonts.load('700 21px "Nanum Gothic Coding"', '가A')
    ]).catch(function () {});
  }

  function renderCanvasNow(opts) {
    opts = opts || {};
    return LC.drawReceipt(byId('receipt-canvas'), snapshotState(), lang, {
      scale: opts.scale || 2,
      offset: typeof opts.offset === 'number' ? opts.offset : lineOffset
    });
  }

  function savePng() {
    var btn = byId('btn-png');
    var labelEl = byId('btn-png-label');
    if (btn.disabled) return Promise.resolve(false);
    btn.disabled = true;
    labelEl.textContent = t('btnPngBusy');
    return ensureFonts().then(function () {
      var info = renderCanvasNow({ scale: 2 });
      var canvas = byId('receipt-canvas');
      return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); }).then(function (blob) {
        if (!blob) throw new Error('canvas.toBlob returned null');
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'life-receipt-' + state.date + '.png';
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 2500);
        lastPng = { width: info.width, height: info.height, bytes: blob.size };
        showToast(t('toastSaved'));
        return true;
      });
    }).catch(function (err) {
      console.error(err);
      return false;
    }).then(function (ok) {
      btn.disabled = false;
      labelEl.textContent = t('btnPng');
      return ok;
    });
  }

  /* ------------------------------------------------------------------ *
   * Language switch
   * ------------------------------------------------------------------ */
  function setLang(next) {
    if (next !== 'en' && next !== 'ko') return;
    if (next === lang) return;
    lang = next;
    state.lang = lang;
    lineOffset = 0;
    applyTexts();
    renderQuickAdd();
    renderPresets();
    renderItemList();
    renderSettings();
    renderTheme();
    renderReceipt();
  }

  /* ------------------------------------------------------------------ *
   * Events
   * ------------------------------------------------------------------ */
  function bindEvents() {
    /* presets */
    byId('preset-list').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-preset]');
      if (!btn) return;
      applyPreset(btn.getAttribute('data-preset'));
    });

    /* language */
    document.querySelector('.lang-toggle').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-lang]');
      if (!btn) return;
      setLang(btn.getAttribute('data-lang'));
    });

    /* settings */
    byId('title-input').addEventListener('input', function (e) {
      state.title = e.target.value.slice(0, LR.MAX_TITLE);
      lineOffset = 0;
      renderReceipt();
    });
    function onDateChange(e) {
      var v = e.target.value;
      state.date = LR.isValidIsoDate(v) ? v : LR.todayIso();
      lineOffset = 0;
      renderReceipt();
    }
    byId('date-input').addEventListener('change', onDateChange);
    byId('date-input').addEventListener('input', function (e) {
      if (LR.isValidIsoDate(e.target.value)) { state.date = e.target.value; lineOffset = 0; renderReceipt(); }
    });

    document.querySelectorAll('input[name="theme"]').forEach(function (radio) {
      radio.addEventListener('change', function (e) {
        if (!e.target.checked) return;
        state.theme = e.target.value;
        renderTheme();
      });
    });

    /* quick add */
    byId('quick-add').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-add]');
      if (!btn) return;
      addItem(btn.getAttribute('data-add'), { focusName: false });
    });
    byId('btn-custom').addEventListener('click', function () {
      addItem('custom', { focusName: true });
    });

    /* item list: input */
    byId('item-list').addEventListener('input', function (e) {
      var tgt = e.target;
      var li = tgt.closest('.item');
      if (!li) return;
      var item = findItem(li.dataset.id);
      if (!item) return;

      if (tgt.classList.contains('item-name')) {
        var v = tgt.value.slice(0, LR.MAX_LABEL);
        item.label = v.trim() === '' ? null : v;
        lineOffset = 0;
        markPresetDirty();
        refreshRowAria(li, item);
        renderReceipt();
        return;
      }
      if (tgt.classList.contains('num-h') || tgt.classList.contains('num-m')) {
        tgt.value = tgt.value.replace(/\D/g, '').slice(0, 2);
        var hIn = li.querySelector('.num-h');
        var mIn = li.querySelector('.num-m');
        var h = LR.clampInt(hIn.value, 0, 24);
        var mm = LR.clampInt(mIn.value, 0, 59);
        if (h >= 24) { h = 24; hIn.value = '24'; mIn.value = '0'; mm = 0; }
        if (hIn.value !== '' && Number(hIn.value) !== h) hIn.value = String(h);
        if (mIn.value !== '' && Number(mIn.value) !== mm) mIn.value = String(mm);
        item.minutes = Math.min(LR.MAX_MINUTES_ITEM, h * 60 + mm);
        lineOffset = 0;
        markPresetDirty();
        renderReceipt();
        return;
      }
      if (tgt.classList.contains('num-amt')) {
        var digits = tgt.value.replace(/\D/g, '').slice(0, 8);
        var num = digits === '' ? 0 : parseInt(digits, 10);
        item.amount = LR.clampInt(num, 0, LR.MAX_AMOUNT);
        var formatted = LR.fmtNum(item.amount);
        if (tgt.value !== formatted) {
          tgt.value = formatted;
          try { tgt.setSelectionRange(formatted.length, formatted.length); } catch (err) {}
        }
        lineOffset = 0;
        markPresetDirty();
        renderReceipt();
        return;
      }
    });

    /* item list: click (step / delete) */
    byId('item-list').addEventListener('click', function (e) {
      var li = e.target.closest('.item');
      if (!li) return;
      var item = findItem(li.dataset.id);
      if (!item) return;
      var stepBtn = e.target.closest('[data-step]');
      if (stepBtn) {
        var delta = Number(stepBtn.getAttribute('data-step')) || 0;
        item.minutes = LR.clampInt(item.minutes + delta, 0, LR.MAX_MINUTES_ITEM);
        syncRowTime(li, item);
        lineOffset = 0;
        markPresetDirty();
        renderReceipt();
        return;
      }
      var delBtn = e.target.closest('[data-del]');
      if (delBtn) {
        deleteItem(item.id);
      }
    });

    /* item list: normalize on blur */
    byId('item-list').addEventListener('focusout', function (e) {
      var tgt = e.target;
      var li = tgt.closest('.item');
      if (!li) return;
      var item = findItem(li.dataset.id);
      if (!item) return;
      if (tgt.classList.contains('num-h') || tgt.classList.contains('num-m')) {
        syncRowTime(li, item);
      } else if (tgt.classList.contains('num-amt')) {
        tgt.value = LR.fmtNum(item.amount);
      }
    });

    byId('item-list').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var tgt = e.target;
      if (tgt.classList && (tgt.classList.contains('item-name') || tgt.classList.contains('num'))) {
        e.preventDefault();
        tgt.blur();
      }
    });

    /* another one-liner */
    byId('btn-another').addEventListener('click', function () {
      lineOffset += 1;
      renderReceipt();
    });

    /* share actions */
    byId('btn-png').addEventListener('click', function () { savePng(); });
    byId('btn-copy').addEventListener('click', function () {
      var text = LR.buildTextReceipt(snapshotState(), lang, { offset: lineOffset });
      copyText(text).then(function (ok) {
        showToast(ok ? t('toastCopied') : t('toastCopyFail'), { duration: ok ? 3000 : 4800 });
      });
    });
    byId('btn-link').addEventListener('click', function () {
      var url = shareUrl();
      copyText(url).then(function (ok) {
        showToast(ok ? t('toastLink') : t('toastCopyFail'), { duration: ok ? 3000 : 4800 });
      });
    });
    byId('btn-clear').addEventListener('click', clearAll);

    byId('toast-action').addEventListener('click', function () {
      var fn = toastAction;
      if (typeof fn === 'function') { hideToast(); fn(); }
    });
  }

  /* ------------------------------------------------------------------ *
   * Init
   * ------------------------------------------------------------------ */
  function loadStateFromHash() {
    var hash = window.location.hash || '';
    if (hash.indexOf('#r=') !== 0) return false;
    var decoded = LR.decodeShare(hash.slice(3), new Date());
    if (hash) {
      try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (err) {}
    }
    if (!decoded) return false;
    state.title = decoded.title;
    state.date = decoded.date;
    state.theme = decoded.theme;
    state.lang = decoded.lang;
    lang = decoded.lang;
    state.items = decoded.items.map(function (it) {
      return { id: it.id, cat: it.cat, labelKey: it.labelKey, label: it.label, minutes: it.minutes, amount: it.amount };
    });
    idSeq = state.items.length;
    return true;
  }

  function init() {
    if (!LR || !LC) return;
    state.date = LR.todayIso();
    var fromHash = loadStateFromHash();
    if (!fromHash) {
      var preset = LR.getPreset(LR.DEFAULT_PRESET_ID);
      var built = LR.stateFromPreset(preset, { title: '', date: state.date, theme: 'classic', lang: 'ko' });
      state.theme = 'classic';
      state.lang = 'ko';
      state.title = '';
      state.items = built.items;
      lang = 'ko';
      activePreset = preset.id;
    } else {
      activePreset = null;
    }

    applyTexts();
    renderQuickAdd();
    renderSettings();
    renderTheme();
    renderPresets();
    renderItemList();
    renderReceipt();
    bindEvents();

    window.__lifeReceipt = {
      getState: snapshotState,
      compute: function () { return LR.compute(snapshotState()); },
      receipt: function () { return LR.buildReceipt(snapshotState(), lang, { offset: lineOffset }); },
      buildText: function (opts) { return LR.buildTextReceipt(snapshotState(), lang, opts || { offset: lineOffset }); },
      renderCanvas: function (opts) { return renderCanvasNow(opts); },
      shareUrl: shareUrl,
      savePng: savePng,
      setLang: setLang,
      applyPreset: applyPreset,
      get lastPng() { return lastPng; }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

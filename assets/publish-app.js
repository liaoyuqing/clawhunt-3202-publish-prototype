/* publish-app.js - 原型交互（原生 JS，无框架、无网络请求）
 * 全部状态都在本页 DOM 内完成：字数、图片队列、拖动排序、话题上限、可见范围、
 * 敏感词定位、草稿询问、提交审核提示、失败重试。
 */
(function () {
  'use strict';
  var Core = window.PublishCore;
  if (!Core) { return; }
  var WORDS = window.PUBLISH_WORDS || [];
  var $ = function (sel, scope) { return (scope || document).querySelector(sel); };
  var $$ = function (sel, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(sel)); };

  function toast(message) {
    var el = $('[data-toast]');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('data-toast', ''); document.body.appendChild(el); }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  function clock() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /* ---------- 正文：计数 / 置灰 / 自动保存 ---------- */
  var body = $('[data-body]');
  var submit = $('[data-submit]');
  var counter = $('[data-counter]');
  var warn = $('[data-body-warn]');
  var draftHint = $('[data-draft-hint]');
  var saveTimer = null;

  function syncBody() {
    if (!body) { return; }
    var value = body.value;
    if (Core.charCount(value) > Core.LIMITS.bodyMax) {
      value = Core.clampBody(value);
      body.value = value;
      toast(Core.MESSAGES.tooLong);
    }
    var state = Core.validateBody(value);
    if (counter) {
      counter.textContent = Core.counterText(value);
      counter.classList.toggle('over', state.tooLong);
    }
    if (warn) {
      warn.textContent = state.length > 0 && state.tooShort ? state.hint : '';
      warn.hidden = !(state.length > 0 && state.tooShort);
    }
    if (submit) { submit.disabled = !Core.canPublish(value) || submit.getAttribute('data-busy') === '1'; }
    if (draftHint && state.length > 0) {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        draftHint.textContent = '草稿已自动保存 ' + clock();
        draftHint.setAttribute('data-saved', '1');
      }, 400);
    }
  }
  if (body) {
    body.addEventListener('input', syncBody);
    syncBody();
  }

  /* ---------- 图片队列 ---------- */
  var list = $('[data-image-list]');
  var addBtn = $('[data-add-image]');
  var fileInput = $('[data-file-input]');
  var samples = (window.PUBLISH_IMAGES || []);
  var added = 0;

  function figures() { return list ? $$('[data-image]', list) : []; }
  function renumber() {
    figures().forEach(function (fig, i) {
      var badge = $('[data-order]', fig);
      if (badge) { badge.textContent = String(i + 1); }
      fig.setAttribute('data-index', String(i));
    });
  }
  function refreshImageChrome() {
    var count = figures().length;
    if (addBtn) { addBtn.hidden = !Core.canAddImage(count); }
    var total = $('[data-image-count]');
    if (total) { total.textContent = String(count); }
    renumber();
  }

  function makeFigure(sample, status, progress) {
    var fig = document.createElement('figure');
    fig.className = 'image';
    fig.setAttribute('data-image', '');
    fig.setAttribute('data-id', sample.id);
    fig.setAttribute('data-bytes', String(sample.bytes));
    fig.setAttribute('data-status', status);
    fig.setAttribute('data-progress', String(progress));
    fig.style.background = 'linear-gradient(135deg,' + sample.from + ',' + sample.to + ')';
    fig.innerHTML =
      '<div class="thumb">' + sample.label + '</div>' +
      '<span class="order" data-order></span>' +
      '<button class="del" type="button" data-remove aria-label="删除图片">×</button>' +
      '<div class="bar"><i style="width:' + progress + '%"></i></div>' +
      '<span class="pct" data-pct>' + progress + '%</span>';
    return fig;
  }

  function setProgress(fig, value, status) {
    var pct = Core.formatProgress(value);
    fig.setAttribute('data-progress', String(Math.round(value)));
    if (status) { fig.setAttribute('data-status', status); }
    var bar = $('.bar i', fig);
    var label = $('[data-pct]', fig);
    if (bar) { bar.style.width = pct; }
    if (label) { label.textContent = pct; }
  }

  function simulateUpload(fig) {
    var steps = [0, 18, 45, 73, 100];
    var i = 0;
    setProgress(fig, 0, 'uploading');
    var tick = function () {
      i += 1;
      if (i >= steps.length) { setProgress(fig, 100, 'done'); return; }
      setProgress(fig, steps[i], 'uploading');
      setTimeout(tick, 90);
    };
    setTimeout(tick, 90);
  }

  function addMockImage() {
    if (!list) { return; }
    var count = figures().length;
    if (!Core.canAddImage(count)) { toast(Core.MESSAGES.imageLimit); return; }
    var sample = samples[added % samples.length];
    added += 1;
    var fig = makeFigure(sample, 'uploading', 0);
    list.insertBefore(fig, addBtn || null);
    refreshImageChrome();
    simulateUpload(fig);
  }

  function addFiles(fileList) {
    if (!fileList || !fileList.length) { return; }
    Array.prototype.forEach.call(fileList, function (file) {
      var check = Core.checkImageSize(file.size, Core.LIMITS.imageBytes, file.name);
      if (!check.ok) { toast(check.message); return; }
      if (!Core.canAddImage(figures().length)) { toast(Core.MESSAGES.imageLimit); return; }
      var sample = samples[added % samples.length];
      added += 1;
      var fig = makeFigure({ id: file.name, label: file.name.slice(0, 12), bytes: file.size, from: sample.from, to: sample.to }, 'uploading', 0);
      list.insertBefore(fig, addBtn || null);
      refreshImageChrome();
      simulateUpload(fig);
    });
  }

  if (addBtn) { addBtn.addEventListener('click', function () { addMockImage(); }); }
  if (fileInput) {
    fileInput.addEventListener('change', function () { addFiles(fileInput.files); fileInput.value = ''; });
  }
  if (list) {
    list.addEventListener('click', function (event) {
      var del = event.target.closest('[data-remove]');
      if (del) {
        var fig = del.closest('[data-image]');
        if (fig) { fig.parentNode.removeChild(fig); refreshImageChrome(); toast('已删除 1 张图片'); }
        return;
      }
      var retry = event.target.closest('[data-retry]');
      if (retry) {
        var item = retry.closest('[data-image]');
        if (item) {
          item.removeAttribute('data-failed');
          item.setAttribute('data-status', 'uploading');
          var overlay = $('.retry', item);
          if (overlay) { overlay.parentNode.removeChild(overlay); }
          simulateUpload(item);
          toast('正在重试 ' + item.getAttribute('data-id'));
        }
      }
    });
  }

  /* ---------- 拖动排序（指针事件，真实换位） ---------- */
  var drag = null;
  if (list) {
    list.addEventListener('pointerdown', function (event) {
      if (event.button !== 0) { return; }
      if (event.target.closest('[data-remove]') || event.target.closest('[data-retry]')) { return; }
      var fig = event.target.closest('[data-image]');
      if (!fig) { return; }
      drag = { fig: fig, startX: event.clientX, startY: event.clientY, moved: false, target: null };
    });
    document.addEventListener('pointermove', function (event) {
      if (!drag) { return; }
      var dx = event.clientX - drag.startX;
      var dy = event.clientY - drag.startY;
      if (!drag.moved && Math.sqrt(dx * dx + dy * dy) > 6) {
        drag.moved = true;
        drag.fig.classList.add('dragging');
        drag.fig.style.pointerEvents = 'none';
      }
      if (!drag.moved) { return; }
      event.preventDefault();
      drag.fig.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      var under = document.elementFromPoint(event.clientX, event.clientY);
      var target = under && under.closest ? under.closest('[data-image]') : null;
      if (target === drag.fig) { target = null; }
      $$('.drop-target', list).forEach(function (el) { el.classList.remove('drop-target'); });
      drag.target = target;
      if (target) { target.classList.add('drop-target'); }
    });
    document.addEventListener('pointerup', function () {
      if (!drag) { return; }
      var fig = drag.fig;
      var moved = drag.moved;
      var target = drag.target;
      fig.classList.remove('dragging');
      fig.style.transform = '';
      fig.style.pointerEvents = '';
      $$('.drop-target', list).forEach(function (el) { el.classList.remove('drop-target'); });
      if (moved && target) {
        var nodes = figures();
        var from = nodes.indexOf(fig);
        var to = nodes.indexOf(target);
        var next = Core.moveItem(nodes, from, to);
        next.forEach(function (node) { list.insertBefore(node, addBtn || null); });
        refreshImageChrome();
        toast('图片顺序已调整：第 ' + (from + 1) + ' 张 → 第 ' + (to + 1) + ' 张');
      }
      drag = null;
    });
  }
  refreshImageChrome();

  /* ---------- 话题 ---------- */
  var topicButtons = $$('[data-topic]');
  var topicHint = $('[data-topic-hint]');
  var selectedTopics = [];
  function syncTopics() {
    topicButtons.forEach(function (btn) {
      var id = btn.getAttribute('data-topic');
      var on = selectedTopics.indexOf(id) >= 0;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-disabled', !on && selectedTopics.length >= Core.LIMITS.topics ? 'true' : 'false');
    });
    if (topicHint) { topicHint.textContent = '已选 ' + selectedTopics.length + '/' + Core.LIMITS.topics; }
  }
  topicButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var result = Core.toggleTopic(selectedTopics, btn.getAttribute('data-topic'));
      if (result.rejected) { toast('最多选择 3 个话题'); return; }
      selectedTopics = result.selected;
      syncTopics();
    });
  });
  syncTopics();

  /* ---------- 可见范围 ---------- */
  $$('[data-visibility]').forEach(function (input) {
    input.addEventListener('change', function () {
      $$('.vis-option').forEach(function (row) {
        var radio = $('input', row);
        row.setAttribute('aria-checked', radio && radio.checked ? 'true' : 'false');
      });
    });
  });
  $$('.vis-option').forEach(function (row) {
    var radio = $('input', row);
    row.setAttribute('aria-checked', radio && radio.checked ? 'true' : 'false');
  });

  /* ---------- 身份切换 ---------- */
  function syncIdentity() {
    var active = $('[data-identity][aria-pressed="true"]');
    var id = active ? active.getAttribute('data-identity') : 'personal';
    var board = $('[data-identity-board][data-status-personal]');
    var status = $('[data-identity-status]');
    if (status && board) {
      var text = id === 'enterprise' ? board.getAttribute('data-status-enterprise') : board.getAttribute('data-status-personal');
      if (text) { status.textContent = text; }
    }
    if (submit) {
      var entLabel = submit.getAttribute('data-label-enterprise');
      if (entLabel && submit.getAttribute('data-busy') !== '1') {
        submit.textContent = id === 'enterprise' ? entLabel : (submit.getAttribute('data-label-personal') || '发布');
      }
    }
  }
  $$('[data-identity]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.getAttribute('aria-disabled') === 'true' || btn.disabled) {
        toast(btn.getAttribute('data-reason') || '该身份暂不可用');
        return;
      }
      $$('[data-identity]').forEach(function (other) { other.setAttribute('aria-pressed', 'false'); });
      btn.setAttribute('aria-pressed', 'true');
      syncIdentity();
    });
  });
  syncIdentity();

  /* ---------- 敏感词提示与提交 ---------- */
  function showSensitiveError(value, ranges) {
    var box = $('[data-submit-error]');
    if (!box) { toast(Core.MESSAGES.sensitive); return; }
    var bodyBox = $('[data-error-body]', box);
    var labels = $('[data-error-labels]', box);
    if (bodyBox) {
      bodyBox.innerHTML = '';
      Core.markSegments(value, ranges).forEach(function (seg) {
        var node = document.createElement(seg.hit ? 'mark' : 'span');
        if (seg.hit) { node.className = 'mark'; }
        node.textContent = seg.text;
        bodyBox.appendChild(node);
      });
    }
    if (labels) {
      labels.textContent = '命中位置：' + ranges.map(function (r) { return Core.describeRange(r).label; }).join('、');
    }
    box.hidden = false;
    toast(Core.MESSAGES.sensitive);
  }
  function showSuccess() {
    var success = $('[data-submit-success]');
    if (success) {
      success.hidden = false;
      document.body.setAttribute('data-submitted', '1');
      var used = $('[data-submit-identity]', success);
      var active = $('[data-identity][aria-pressed="true"]');
      if (used && active) {
        var publishedAs = active.getAttribute('data-identity-published');
        if (publishedAs) {
          used.textContent = '发布身份：' + publishedAs;
          used.setAttribute('data-identity-used', active.getAttribute('data-identity'));
          used.hidden = false;
        }
      }
      return;
    }
    toast(Core.MESSAGES.submitted);
  }
  if (submit) {
    submit.addEventListener('click', function () {
      if (!$('[data-body]')) { return; }
      var value = $('[data-body]').value;
      if (!Core.canPublish(value)) { toast('正文至少 5 个字'); return; }
      var ranges = Core.findSensitive(value, WORDS);
      if (ranges.length) { showSensitiveError(value, ranges); return; }
      submit.setAttribute('data-busy', '1');
      submit.disabled = true;
      submit.textContent = '提交中…';
      setTimeout(function () {
        submit.removeAttribute('data-busy');
        syncIdentity();
        submit.disabled = false;
        showSuccess();
      }, 260);
    });
  }

  /* ---------- 退出编辑：草稿询问 ---------- */
  var dialog = $('[data-draft-dialog]');
  var back = $('[data-back]');
  function openDraftDialog() { if (dialog) { dialog.hidden = false; } }
  function closeDraftDialog() { if (dialog) { dialog.hidden = true; } }
  if (back) {
    back.addEventListener('click', function () {
      var value = body ? body.value : ($('[data-body]') ? $('[data-body]').value : '');
      if (Core.charCount(value) > 0) { openDraftDialog(); return; }
      if (history.length > 1) { history.back(); } else { toast('已在首页'); }
    });
  }
  if (dialog) {
    var save = $('[data-draft-save]', dialog);
    var discard = $('[data-draft-discard]', dialog);
    if (save) {
      save.addEventListener('click', function () {
        closeDraftDialog();
        if (draftHint) { draftHint.textContent = '草稿已保存 ' + clock(); }
        toast(Core.MESSAGES.draftSaved);
      });
    }
    if (discard) {
      discard.addEventListener('click', function () {
        closeDraftDialog();
        if (body) { body.value = ''; syncBody(); }
        toast('已放弃本次编辑');
      });
    }
  }

  /* ---------- 分流弹层 ---------- */
  var sheet = $('[data-sheet]');
  var mask = $('[data-sheet-mask]');
  function openSheet() {
    if (!sheet) { return; }
    sheet.hidden = false;
    if (mask) { mask.hidden = false; }
  }
  function closeSheet() {
    if (!sheet) { return; }
    sheet.hidden = true;
    if (mask) { mask.hidden = true; }
  }
  $$('[data-open-sheet]').forEach(function (btn) { btn.addEventListener('click', openSheet); });
  $$('[data-sheet-cancel]').forEach(function (btn) { btn.addEventListener('click', closeSheet); });
  if (mask) { mask.addEventListener('click', closeSheet); }
  if (sheet && sheet.getAttribute('data-sheet-open') === '1') { openSheet(); }

  /* ---------- 失败态重试 ---------- */
  $$('[data-retry-submit]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      btn.disabled = true;
      btn.textContent = '重试中…';
      setTimeout(function () {
        btn.textContent = '重新提交';
        btn.disabled = false;
        var success = $('[data-submit-success]');
        if (success) { success.hidden = false; }
        var banner = $('[data-submit-error]');
        if (banner) { banner.hidden = true; }
        toast('已重新提交');
      }, 420);
    });
  });
})();

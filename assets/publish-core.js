/* publish-core.js - 发布动态原型规则层（浏览器与 Node 共用，零依赖）
 * 浏览器：<script src="../../assets/publish-core.js"></script> 后使用 window.PublishCore
 * Node  ：createRequire(...)(...) 直接 require 本文件（无 package.json，按 CommonJS 解析）
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  if (root) { root.PublishCore = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var LIMITS = { bodyMin: 5, bodyMax: 1000, images: 9, imageBytes: 10485760, topics: 3 };

  var MESSAGES = {
    sensitive: '内容包含不适宜词语，请修改后提交',
    submitted: '已提交，审核通过后可见',
    submitFail: '提交失败，请检查网络后重试',
    network: '网络异常，请稍后重试',
    draftQuestion: '有未提交的内容，要保存草稿吗？',
    draftSave: '保存草稿',
    draftDiscard: '放弃',
    draftSaved: '草稿已保存',
    imageLimit: '最多 9 张，已达到上限',
    tooLong: '最多 1000 字，多出的部分已截断'
  };

  // 以 Unicode 码点计数：中文 1 个字，单个 emoji 1 个字，与小程序端计数口径一致。
  function chars(value) { return Array.from(value == null ? '' : String(value)); }
  function charCount(value) { return chars(value).length; }
  function clampBody(value, max) {
    var list = chars(value);
    var limit = max || LIMITS.bodyMax;
    return list.length <= limit ? String(value == null ? '' : value) : list.slice(0, limit).join('');
  }
  function validateBody(value, min, max) {
    var lo = min || LIMITS.bodyMin;
    var hi = max || LIMITS.bodyMax;
    var n = charCount(value);
    var tooShort = n < lo;
    var tooLong = n > hi;
    return {
      length: n,
      ok: !tooShort && !tooLong,
      tooShort: tooShort,
      tooLong: tooLong,
      hint: tooShort ? '正文至少 ' + lo + ' 个字，当前 ' + n + ' 字' : (tooLong ? MESSAGES.tooLong : '')
    };
  }
  function canPublish(value, min) { return charCount(value) >= (min || LIMITS.bodyMin); }
  function counterText(value, max) { return charCount(value) + '/' + (max || LIMITS.bodyMax); }
  function canAddImage(count, max) { return count < (max || LIMITS.images); }
  function checkImageSize(bytes, maxBytes, name) {
    var limit = maxBytes || LIMITS.imageBytes;
    if (bytes > limit) {
      return { ok: false, message: (name ? name + ' ' : '') + '超过 10MB，请压缩后重试' };
    }
    return { ok: true, message: '' };
  }
  function formatMB(bytes) { return (Math.round((bytes / 1048576) * 100) / 100) + 'MB'; }
  function formatProgress(value) { return Math.max(0, Math.min(100, Math.round(value))) + '%'; }
  function moveItem(list, from, to) {
    var arr = list.slice();
    if (from < 0 || from >= arr.length || to < 0 || to >= arr.length || from === to) { return arr; }
    var item = arr.splice(from, 1)[0];
    arr.splice(to, 0, item);
    return arr;
  }
  function removeAt(list, index) {
    var arr = list.slice();
    if (index < 0 || index >= arr.length) { return arr; }
    arr.splice(index, 1);
    return arr;
  }
  function toggleTopic(selected, id, max) {
    var limit = max || LIMITS.topics;
    var list = selected.slice();
    var at = list.indexOf(id);
    if (at >= 0) { list.splice(at, 1); return { selected: list, added: false, removed: true, rejected: false }; }
    if (list.length >= limit) { return { selected: list, added: false, removed: false, rejected: true }; }
    list.push(id);
    return { selected: list, added: true, removed: false, rejected: false };
  }
  // 敏感词只做样例词表定位：返回按起点排序、互不重叠的 [start, end) 区间（按字符计，不是 UTF-16 下标）。
  function findSensitive(text, words) {
    var charsArr = chars(text);
    var hits = [];
    (words || []).forEach(function (word) {
      var w = chars(word);
      if (!w.length) { return; }
      for (var i = 0; i + w.length <= charsArr.length; i++) {
        var matched = true;
        for (var k = 0; k < w.length; k++) {
          if (charsArr[i + k] !== w[k]) { matched = false; break; }
        }
        if (matched) { hits.push({ start: i, end: i + w.length, word: word }); }
      }
    });
    hits.sort(function (a, b) { return a.start - b.start || b.end - a.end; });
    var merged = [];
    hits.forEach(function (hit) {
      var last = merged[merged.length - 1];
      if (last && hit.start < last.end) {
        if (hit.end > last.end) { last.end = hit.end; last.word = last.word + '/' + hit.word; }
      } else {
        merged.push({ start: hit.start, end: hit.end, word: hit.word });
      }
    });
    return merged;
  }
  function markSegments(text, ranges) {
    var list = chars(text);
    var out = [];
    var cursor = 0;
    (ranges || []).forEach(function (range) {
      if (range.start > cursor) { out.push({ text: list.slice(cursor, range.start).join(''), hit: false }); }
      out.push({ text: list.slice(range.start, range.end).join(''), hit: true });
      cursor = range.end;
    });
    if (cursor < list.length) { out.push({ text: list.slice(cursor).join(''), hit: false }); }
    return out;
  }
  function describeRange(range) {
    return { word: range.word, start: range.start + 1, end: range.end, label: '第 ' + (range.start + 1) + '-' + range.end + ' 字' };
  }
  function canSubmit(payload) {
    var body = payload && payload.body ? payload.body : '';
    var hits = payload && payload.sensitiveRanges ? payload.sensitiveRanges : [];
    if (!canPublish(body)) { return { ok: false, reason: 'body' }; }
    if (hits.length) { return { ok: false, reason: 'sensitive', message: MESSAGES.sensitive }; }
    return { ok: true, reason: 'ok' };
  }

  return {
    LIMITS: LIMITS,
    MESSAGES: MESSAGES,
    chars: chars,
    charCount: charCount,
    clampBody: clampBody,
    validateBody: validateBody,
    canPublish: canPublish,
    counterText: counterText,
    canAddImage: canAddImage,
    checkImageSize: checkImageSize,
    formatMB: formatMB,
    formatProgress: formatProgress,
    moveItem: moveItem,
    removeAt: removeAt,
    toggleTopic: toggleTopic,
    findSensitive: findSensitive,
    markSegments: markSegments,
    describeRange: describeRange,
    canSubmit: canSubmit
  };
});

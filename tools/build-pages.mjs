#!/usr/bin/env node
/* 生成 proto/publish/*.html 与 pages.json。
 * 数据唯一来源：assets/mock-publish.json；规则唯一来源：assets/publish-core.js。
 * 用法：node tools/build-pages.mjs [--out <目录>] [--check]
 *   --out   输出到指定目录（默认本仓库，用于漂移比对）
 *   --check 生成到临时目录并与仓库内文件逐字节比对，不写入
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);
const Core = require(path.join(REPO, 'assets', 'publish-core.js'));
const MOCK = JSON.parse(fs.readFileSync(path.join(REPO, 'assets', 'mock-publish.json'), 'utf8'));

const argv = process.argv.slice(2);
const checkMode = argv.includes('--check');
const outFlag = argv.indexOf('--out');
let OUT_ROOT = checkMode ? fs.mkdtempSync(path.join(os.tmpdir(), 'publish-pages-')) : REPO;
if (outFlag >= 0) { OUT_ROOT = path.resolve(argv[outFlag + 1]); }
const OUT_DIR = path.join(OUT_ROOT, 'proto', 'publish');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const chars = (s) => Array.from(String(s));

function head(title) {
  return ['<!DOCTYPE html>', '<html lang="zh-CN">', '<head>', '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    '<meta name="color-scheme" content="light">',
    '<title>' + esc(title) + '</title>',
    '<link rel="stylesheet" href="../../assets/publish.css">',
    '</head>'].join('\n');
}

function scripts() {
  const words = JSON.stringify(MOCK.sensitive.words);
  const images = JSON.stringify(MOCK.images.samples);
  return ['<script src="../../assets/publish-core.js"></script>',
    '<script>window.PUBLISH_WORDS=' + words + ';window.PUBLISH_IMAGES=' + images + ';</script>',
    '<script src="../../assets/publish-app.js"></script>'].join('\n');
}

function frameNote(no, title, file) {
  return '<div class="frame-note"><b>画板 ' + no + '</b> ' + esc(title) + ' · <code>' + esc(file) + '</code></div>';
}

function navBack(title, right) {
  return ['<header class="nav">', '<button class="back" type="button" data-back aria-label="返回">&#8249;</button>',
    '<h1>' + esc(title) + '</h1>', '<span class="side"' + (right === 'draft' ? ' data-draft-hint' : '') + '>' +
    (right === 'draft' ? '未保存' : (right || '')) + '</span>', '</header>'].join('');
}

function identitySection() {
  const rows = MOCK.identities.map((item) => {
    const attrs = ['class="identity"', 'type="button"', 'data-identity="' + item.id + '"',
      'aria-pressed="' + (item.id === 'personal' ? 'true' : 'false') + '"'];
    if (item.disabled) { attrs.push('disabled aria-disabled="true" data-reason="' + esc(item.reason) + '"'); }
    return '<button ' + attrs.join(' ') + '>' + esc(item.label) + '</button>';
  });
  const ent = MOCK.identities.find((i) => i.id === 'enterprise');
  const note = ent && ent.disabled
    ? '<div class="identity-note" data-enterprise-hint><span>' + esc(ent.reason) + '</span><a href="publish.html#enterprise-auth" data-enterprise-action>' + esc(ent.action) + '</a></div>'
    : '';
  return '<section class="card" id="identity"><div class="sec-title"><span>发布身份</span><span class="meta">企业身份需管理员授权</span></div>' +
    '<div class="identities">' + rows.join('') + '</div>' + note + '</section>';
}

function editorSection(bodyText) {
  const value = bodyText || '';
  const count = Core.charCount(value);
  const warnText = count > 0 && count < Core.LIMITS.bodyMin ? Core.validateBody(value).hint : '';
  return ['<section class="card" id="editor">',
    '<textarea data-body rows="5" placeholder="' + esc(MOCK.body.placeholder) + '" aria-label="正文">' + esc(value) + '</textarea>',
    '<div class="editor-foot"><span class="counter" data-counter>' + Core.counterText(value) + '</span>',
    '<span class="hint" data-body-warn' + (warnText ? '' : ' hidden') + '>' + esc(warnText) + '</span></div>',
    '</section>'].join('');
}

function figureMarkup(sample, opts) {
  const status = opts.status || 'done';
  const progress = typeof opts.progress === 'number' ? opts.progress : 100;
  const pct = Core.formatProgress(progress);
  const failed = status === 'failed';
  return ['<figure class="image" data-image data-id="' + esc(sample.id) + '" data-bytes="' + sample.bytes +
    '" data-status="' + status + '" data-progress="' + progress +
    '" style="background:linear-gradient(135deg,' + sample.from + ',' + sample.to + ')">',
    '<div class="thumb">' + esc(sample.label) + '</div>',
    '<span class="order" data-order></span>',
    '<button class="del" type="button" data-remove aria-label="删除图片">&#215;</button>',
    failed
      ? '<button class="retry" type="button" data-retry><b>上传失败</b><span>点击重试</span></button>'
      : '<div class="bar"><i style="width:' + pct + '"></i></div><span class="pct" data-pct>' + pct + '</span>',
    '</figure>'].join('');
}

function imageSection(items) {
  const list = items.map((it) => figureMarkup(it.sample, it)).join('');
  const add = items.length < MOCK.images.max
    ? '<button class="add-image" type="button" data-add-image aria-label="添加图片">+</button>'
    : '';
  const doneCount = items.filter((i) => i.status === 'done').length;
  return ['<section class="card" id="images">',
    '<div class="sec-title"><span>图片</span><span class="meta">可拖动排序 · 单张 &le; 10MB</span></div>',
    '<div class="grid" data-image-list>' + list + add + '</div>',
    '<div class="img-hint"><span>已上传 <b data-image-count>' + doneCount + '</b>/' + MOCK.images.max + ' 张</span>',
    '<span>长按拖动可调整顺序</span></div>',
    '<input type="file" data-file-input accept="image/*" multiple hidden aria-hidden="true">',
    '</section>'].join('');
}

function topicSection() {
  const chips = MOCK.topics.map((t) => '<button class="topic" type="button" data-topic="' + t.id + '" aria-pressed="false" aria-disabled="false">' +
    esc(t.label) + (t.hot ? '<span class="hot">热</span>' : '') + '</button>').join('');
  return ['<section class="card" id="topics">',
    '<div class="sec-title"><span>话题</span><span class="meta" data-topic-hint>已选 0/' + Core.LIMITS.topics + '</span></div>',
    '<div class="topics" data-topic-list>' + chips + '</div>',
    '</section>'].join('');
}

function visibilitySection() {
  const rows = MOCK.visibility.map((v, i) => [
    '<label class="vis-option" aria-checked="' + (v.default ? 'true' : 'false') + '">',
    '<input type="radio" name="visibility" data-visibility="' + v.id + '"' + (v.default ? ' checked' : '') + '>',
    '<span class="t">' + esc(v.label) + '<span class="d">' + esc(v.desc) + '</span></span>',
    '</label>'].join('')).join('');
  return ['<section class="card" id="visibility">',
    '<div class="sec-title"><span>可见范围</span><span class="meta">默认全部认证会员</span></div>',
    '<div class="vis" data-visibility-list>' + rows + '</div>',
    '</section>'].join('');
}

function submitBar(opts) {
  const o = opts || {};
  const labelAttrs = o.enterpriseLabel ? ' data-label-personal="发布" data-label-enterprise="' + esc(o.enterpriseLabel) + '"' : '';
  return ['<footer class="submitbar">', '<span class="left">正文 5&ndash;1000 字 · 图片最多 9 张</span>',
    '<button class="btn" type="button" data-submit disabled' + labelAttrs + '>发布</button>', '</footer>'].join('');
}

function sensitiveBanner(text, ranges, opts) {
  let cursor = 0;
  const segs = Core.markSegments(text, ranges).map((seg) => {
    const start = cursor + 1;
    cursor += chars(seg.text).length;
    return seg.hit
      ? '<mark class="mark" data-mark data-start="' + start + '" data-end="' + cursor + '">' + esc(seg.text) + '</mark>'
      : '<span>' + esc(seg.text) + '</span>';
  }).join('');
  const labels = ranges.map((r) => Core.describeRange(r).label + '「' + r.word + '」').join('、');
  return ['<section class="card banner error" id="sensitive-notice" data-submit-error role="alert">',
    '<div class="grow"><b>' + esc(MOCK.sensitive.message) + '</b>',
    '<div class="body-preview" data-error-body style="margin-top:6px">' + segs + '</div>',
    '<div class="mark-label" data-error-labels>命中位置：' + esc(labels) + '</div></div>',
    '</section>'].join('');
}

function successOverlay(opts) {
  const o = opts || {};
  const parts = ['<div class="overlay" id="review-notice" data-submit-success hidden>',
    '<div class="dialog" role="dialog" aria-label="提交成功">',
    '<h2>已提交，审核通过后可见</h2>'];
  if (o.withIdentity) { parts.push('<p class="result-identity" data-submit-identity hidden></p>'); }
  parts.push('<p>' + esc(MOCK.submit.reviewNote) + '</p>',
    '<p class="hint">可在「我的 &gt; 我的动态」查看审核进度</p>',
    '<div class="actions"><a class="btn" href="sheet.html">返回首页</a>',
    '<a class="btn ghost" href="publish.html">继续编辑</a></div>',
    '</div></div>');
  return parts.join('');
}

function draftDialog(hidden) {
  return ['<div class="overlay" id="draft-dialog" data-draft-dialog role="dialog" aria-label="草稿询问"' + (hidden ? ' hidden' : '') + '>',
    '<div class="dialog">', '<h2>' + esc(MOCK.draft.question) + '</h2>',
    '<p>保存后可在「我的 &gt; 草稿箱」继续编辑；放弃后本次内容不再保留。</p>',
    '<div class="actions">',
    '<button class="btn ghost" type="button" data-draft-discard>' + esc(MOCK.draft.discard) + '</button>',
    '<button class="btn" type="button" data-draft-save>' + esc(MOCK.draft.save) + '</button>',
    '</div></div></div>'].join('');
}

function page(opts) {
  return [head(opts.title), '<body' + (opts.bodyAttrs ? ' ' + opts.bodyAttrs : '') + '>',
    frameNote(opts.no, opts.title, opts.file),
    '<div class="app" data-page="' + opts.id + '"' + (opts.state ? ' data-state="' + opts.state + '"' : '') + '>',
    opts.nav, '<main>' + opts.main + '</main>', opts.footer || '',
    opts.extra || '', '</div>', scripts(), '</body>', '</html>', ''].join('\n');
}

/* ---------------- 画板 01：分流弹层 ---------------- */
const sheetItems = [
  { id: 'feed', label: '发布动态', desc: '图文分享 · 进入编辑页', href: 'publish.html', ico: '文' },
  { id: 'supply', label: '发布供给资源', desc: '我有资源，寻找合作', href: 'resource-supply.html', ico: '供' },
  { id: 'demand', label: '发布需求资源', desc: '我有需求，寻找供给', href: 'resource-demand.html', ico: '需' }
];
const feedPosts = [
  { who: '云栖智造', initial: '云', meta: '2 小时前', text: '三楼共享会议室本周空闲时段已开放预约，需要路演的会员可以直接在小程序里选时段。', tags: ['场地预约', '会员活动'] },
  { who: '北岸供应链', initial: '北', meta: '昨天', text: '整理了一份华东区域冷链仓储的对接清单，有需要的会员可以在评论区留言，我按类目分发。', tags: ['供应链对接'] }
];
const sheetHtml = page({
  no: '01', id: 'sheet', file: 'sheet.html', title: '发布分流弹层',
  nav: '<header class="nav"><h1>会员空间</h1><span class="side">演示原型</span></header>',
  main: ['<div class="feed">'].concat(feedPosts.map((p) => [
    '<article class="post"><div class="who"><span class="avatar">' + p.initial + '</span>' + p.who +
    '<span class="meta">' + p.meta + '</span></div><p>' + esc(p.text) + '</p>',
    '<div class="tags">' + p.tags.map((t) => '<span class="tag">' + t + '</span>').join('') + '</div></article>'].join(''))).concat([
    '</div>', '<p class="hint">点击底部「发布」可再次唤起分流弹层；三个选项分别进入动态编辑页与两类资源占位页。</p>'
  ]).join(''),
  footer: '<div class="composer"><div class="fake">说点什么，或发布一条资源…</div>' +
    '<button class="btn publish" type="button" data-open-sheet>发布</button></div>',
  extra: ['<div class="mask" data-sheet-mask></div>',
    '<div class="sheet" id="sheet-options" data-sheet data-sheet-open="1" role="dialog" aria-label="发布类型">',
    '<div class="handle"></div><div class="sheet-title">选择发布类型</div>',
    sheetItems.map((it) => '<a class="sheet-item" data-sheet-item="' + it.id + '" href="' + it.href + '">' +
      '<span class="ico">' + it.ico + '</span><span class="t">' + it.label + '<span class="d">' + it.desc + '</span></span>' +
      '<span class="side">&#8250;</span></a>').join(''),
    '<button class="sheet-cancel" type="button" data-sheet-cancel>取消</button>',
    '</div>'].join('')
});

/* ---------------- 画板 02：发布动态编辑页 ---------------- */
const publishHtml = page({
  no: '02', id: 'publish', file: 'publish.html', title: '发布动态编辑页',
  nav: navBack('发布动态', 'draft'),
  main: [identitySection(), editorSection(''), imageSection([]), topicSection(), visibilitySection(),
    '<p class="hint">提交后进入审核；含不适宜词语时会提示并标出位置。退出编辑时若有未提交内容，会先询问保存草稿或放弃。</p>'].join(''),
  footer: submitBar(),
  extra: successOverlay() + draftDialog(true)
});

/* ---------------- 画板 03/04：两类资源占位页 ---------------- */
function resourcePage(kind) {
  const supply = kind === 'supply';
  const title = supply ? '发布供给资源' : '发布需求资源';
  const rows = supply
    ? [['资源名称', '例：华东区域冷链仓储'], ['资源类目', '仓储物流'], ['可供数量', '例：200 托/月'], ['交付方式', '自提 / 配送'], ['有效期', '2026-01-01 至 2026-06-30'], ['联系人', '以企业管理员身份展示']]
    : [['需求名称', '例：寻找智能硬件代工'], ['需求类目', '生产制造'], ['采购规模', '例：首批 500 台'], ['交付要求', '含 3C 认证'], ['期望交付', '2026-03-31 前'], ['联系人', '以企业管理员身份展示']];
  const form = rows.map((r) => '<div class="form-row"><label>' + r[0] + '</label><div class="val">' + r[1] + '</div></div>').join('');
  return page({
    no: supply ? '03' : '04', id: 'resource-' + kind, file: 'resource-' + kind + '.html', title,
    nav: navBack(title, ''),
    main: ['<div class="placeholder" id="placeholder">', '<span class="ph-badge">占位页 · 表单字段待资源工单实现</span>',
      '<h2>' + title + '</h2>',
      '<p>本页只固定入口与字段骨架，提交动作、类目字典与审核流由「资源对接」模块的工单提供，本单不实现。</p>',
      '</div>', '<section class="card">' + form + '</section>',
      '<div class="count-grid"><a class="btn ghost wide" href="publish.html">去发布动态</a>',
      '<a class="btn ghost wide" href="sheet.html">返回分流弹层</a></div>'].join(''),
    bodyAttrs: 'data-placeholder="1"'
  });
}

/* ---------------- 五帧状态 ---------------- */
const sampleImages = MOCK.images.samples;
function imagesAllDone(count) {
  return sampleImages.slice(0, count).map((sample) => ({ sample, status: 'done', progress: 100 }));
}
const emptyBodyHtml = page({
  no: '05', id: 'state-empty-body', state: 'empty-body', file: 'state-empty-body.html', title: '正文为空 · 发布置灰',
  nav: navBack('发布动态', 'draft'),
  main: ['<div class="banner info"><span class="state-tag">状态帧</span><span class="grow">正文为空，发布按钮置灰；输入后实时计数</span></div>',
    editorSection(''), imageSection([]), topicSection(), visibilitySection()].join(''),
  footer: submitBar()
});

const uploadFailItems = sampleImages.map((sample, i) => i === 3
  ? { sample, status: 'failed', progress: 45 }
  : { sample, status: 'done', progress: 100 });
const uploadFailHtml = page({
  no: '06', id: 'state-upload-fail', state: 'upload-fail', file: 'state-upload-fail.html', title: '图片上传失败 · 可重试',
  nav: navBack('发布动态', 'draft'),
  main: ['<div class="banner error" id="upload-fail-banner"><span class="state-tag">状态帧</span><span class="grow">1 张图片上传失败（IMG_1004），其余 8 张已完成</span></div>',
    imageSection(uploadFailItems), editorSection('三楼共享会议室的对接会照片，先传一部分。'),
    topicSection(), visibilitySection()].join(''),
  footer: submitBar()
});

const submitFailHtml = page({
  no: '07', id: 'state-submit-fail', state: 'submit-fail', file: 'state-submit-fail.html', title: '提交失败 · 内容保留',
  nav: navBack('发布动态', 'draft'),
  main: ['<section class="card banner error" id="submit-fail" data-submit-error role="alert">',
    '<span class="grow"><b>' + esc(MOCK.submitFail.error) + '</b><div class="hint">正文与图片已保留，修改后可重新提交</div></span>',
    '<button class="btn small" type="button" data-retry-submit>重新提交</button></section>',
    '<section class="card" id="editor"><div class="body-preview" data-body-text data-body-length="' + Core.charCount(MOCK.submitFail.text) + '">' + esc(MOCK.submitFail.text) + '</div>',
    '<div class="editor-foot"><span class="counter" data-counter>' + Core.counterText(MOCK.submitFail.text) + '</span>',
    '<span class="hint">内容已保留</span></div></section>',
    imageSection(imagesAllDone(9)), topicSection(), visibilitySection()].join(''),
  footer: submitBar(),
  extra: successOverlay()
});

const draftDialogHtml = page({
  no: '08', id: 'state-draft-dialog', state: 'draft-dialog', file: 'state-draft-dialog.html', title: '退出编辑 · 草稿询问',
  nav: navBack('发布动态', 'draft'),
  main: ['<div class="banner info"><span class="state-tag">状态帧</span><span class="grow">点返回且正文非空时弹出，二选一</span></div>',
    editorSection('下周想约几家做智能硬件的会员聊一下代工资源，地点还是三楼。'),
    imageSection(imagesAllDone(3)), topicSection(), visibilitySection()].join(''),
  footer: submitBar(),
  extra: draftDialog(false)
});

const networkHtml = page({
  no: '09', id: 'state-network', state: 'network', file: 'state-network.html', title: '网络异常 · 重试',
  nav: navBack('发布动态', 'draft'),
  main: ['<section class="card banner error" id="network-fail" data-submit-error role="alert">',
    '<span class="grow"><b>' + esc(MOCK.network.message) + '</b><div class="hint">已自动保存为草稿，恢复后可继续</div></span>',
    '<button class="btn small" type="button" data-retry-submit>重试</button></section>',
    editorSection('本条正文保留在本地草稿，网络恢复后可直接重试提交。'),
    imageSection(imagesAllDone(3)), topicSection(), visibilitySection()].join(''),
  footer: submitBar(),
  extra: successOverlay()
});

/* ---------------- 画板 12/13：提交成功 / 企业身份未授权 ---------------- */
function identityDisabledSection() {
  const personal = MOCK.identities.find((i) => i.id === 'personal');
  const ent = MOCK.identities.find((i) => i.id === 'enterprise');
  const info = MOCK.identityDisabled;
  const rows = [
    '<button class="identity" type="button" data-identity="personal" aria-pressed="true">' + esc(personal.label) + '</button>',
    '<button class="identity" type="button" data-identity="enterprise" disabled aria-disabled="true" data-reason="' + esc(info.reason) + '">' + esc(ent.label) + '</button>'
  ].join('');
  return ['<section class="card" id="identity" data-identity-board>',
    '<div class="sec-title"><span>发布身份</span><span class="meta">企业身份当前不可用</span></div>',
    '<div class="identities">' + rows + '</div>',
    '<div class="identity-note" data-enterprise-hint><span>' + esc(info.reason) + '</span>',
    '<a href="' + esc(info.href) + '" data-enterprise-action>' + esc(info.action) + '</a></div>',
    '</section>'].join('');
}

const submittedHtml = page({
  no: '12', id: 'state-submitted', state: 'submitted', file: 'state-submitted.html', title: '提交成功 · 等待审核',
  nav: navBack('发布动态', ''),
  main: ['<section class="result" id="submitted" data-submitted-board>',
    '<div class="tick" aria-hidden="true">&#10003;</div>',
    '<h2>' + esc(MOCK.submit.success) + '</h2>',
    '<p>' + esc(MOCK.submittedView.note) + '</p>',
    '<span class="chip-status">' + esc(MOCK.submittedView.status) + '</span>',
    '</section>',
    '<section class="card"><div class="sec-title"><span>刚提交的内容</span><span class="meta">仅自己可见 · 审核中</span></div>',
    '<div class="body-preview" data-submitted-body>' + esc(MOCK.submittedView.summary) + '</div>',
    '<div class="img-hint"><span>图片 ' + MOCK.submittedView.images + ' 张</span><span>可见范围：' + esc(MOCK.submittedView.visibility) + '</span></div></section>',
    '<div class="actions-stack">',
    '<a class="btn wide" href="sheet.html" data-view-posts>' + esc(MOCK.submittedView.primary) + '</a>',
    '<a class="btn ghost wide" href="publish.html" data-publish-again>' + esc(MOCK.submittedView.secondary) + '</a>',
    '</div>',
    '<p class="hint">审核通过前不会出现在会员空间动态列表；可在「我的 &gt; 我的动态」查看进度或撤回。</p>'].join('')
});

const identityDisabledHtml = page({
  no: '13', id: 'state-identity-disabled', state: 'identity-disabled', file: 'state-identity-disabled.html', title: '企业身份未授权 · 置灰不可选',
  nav: navBack('发布动态', 'draft'),
  main: ['<div class="banner info"><span class="state-tag">状态帧</span><span class="grow">企业认证未通过：企业身份置灰不可选，切回个人身份仍可发布</span></div>',
    identityDisabledSection(),
    '<section class="card" id="identity-reason"><div class="sec-title"><span>为什么不可用</span></div>',
    '<p class="hint">' + esc(MOCK.identityDisabled.note) + '</p></section>',
    editorSection('先以个人身份发一条：本周三下午的对接会还可以加 3 位。'),
    topicSection(), visibilitySection()].join(''),
  footer: submitBar()
});

/* ---------------- 画板 14：企业身份已授权（可切换并发布） ---------------- */
function identityAuthorizedSection() {
  const info = MOCK.identityAuthorized;
  const personal = MOCK.identities.find((i) => i.id === 'personal');
  const ent = MOCK.identities.find((i) => i.id === 'enterprise');
  return ['<section class="card" id="identity" data-identity-board="authorized" data-status-personal="' + esc(info.statusPersonal) + '" data-status-enterprise="' + esc(info.statusEnterprise) + '">',
    '<div class="sec-title"><span>发布身份</span><span class="meta">' + esc(info.statusBadge) + '</span></div>',
    '<div class="identities">',
    '<button class="identity" type="button" data-identity="personal" aria-pressed="true">' + esc(personal.label) + '</button>',
    '<button class="identity" type="button" data-identity="enterprise" aria-pressed="false" data-identity-published="' + esc(info.publishedAs) + '">' + esc(ent.label) + '</button>',
    '</div>',
    '<div class="identity-note ok" data-authorized-hint><span data-identity-status aria-live="polite">' + esc(info.statusPersonal) + '</span><span class="auth-chip" data-auth-chip>' + esc(info.status) + '</span></div>',
    '<p class="hint" data-authorized-note>' + esc(info.note) + '</p>',
    '</section>'].join('');
}

const identityAuthorizedHtml = page({
  no: '14', id: 'state-identity-authorized', state: 'identity-authorized', file: 'state-identity-authorized.html', title: '企业身份已授权 · 可切换并发布',
  nav: navBack('发布动态', 'draft'),
  main: ['<div class="banner info"><span class="state-tag">状态帧</span><span class="grow">企业已获管理员授权：点「企业身份」切换，即可以企业身份发布</span></div>',
    identityAuthorizedSection(),
    editorSection(MOCK.identityAuthorized.sampleBody),
    topicSection(), visibilitySection()].join(''),
  footer: submitBar({ enterpriseLabel: MOCK.identityAuthorized.submitEnterprise }),
  extra: successOverlay({ withIdentity: true })
});

/* ---------------- 弹层 10/11 ---------------- */
const sensitiveRanges = Core.findSensitive(MOCK.sensitive.text, MOCK.sensitive.words);
const sensitiveHtml = page({
  no: '10', id: 'modal-sensitive', file: 'modal-sensitive.html', title: '敏感词提示 · 高亮位置',
  nav: navBack('发布动态', 'draft'),
  main: ['<div class="banner info"><span class="state-tag">弹层画板</span><span class="grow">命中 ' + sensitiveRanges.length + ' 处，按字符位置标注</span></div>',
    sensitiveBanner(MOCK.sensitive.text, sensitiveRanges),
    editorSection(MOCK.sensitive.text),
    imageSection([]), topicSection(), visibilitySection(),
    '<p class="hint">提示语固定为「' + esc(MOCK.sensitive.message) + '」；本单只按样例词表做位置示意，词库与匹配策略由运营后台提供。</p>'].join(''),
  footer: submitBar()
});
const draftModalHtml = page({
  no: '11', id: 'modal-draft', file: 'modal-draft.html', title: '草稿询问弹窗',
  nav: navBack('发布动态', 'draft'),
  main: ['<div class="banner info"><span class="state-tag">弹层画板</span><span class="grow">两个动作：保存草稿 / 放弃</span></div>',
    editorSection('这条内容还没发出去，返回时会被询问是否保存。'),
    imageSection(imagesAllDone(2)), topicSection(), visibilitySection()].join(''),
  footer: submitBar(),
  extra: draftDialog(false)
});

const PAGES = [
  { id: 'sheet', file: 'sheet.html', title: '发布分流弹层', kind: 'page', html: sheetHtml, anchor: '#sheet-options', ac: ['AC1'] },
  { id: 'publish', file: 'publish.html', title: '发布动态编辑页', kind: 'page', html: publishHtml, anchor: '#editor', ac: ['AC2'] },
  { id: 'resource-supply', file: 'resource-supply.html', title: '发布供给资源（占位页）', kind: 'page', html: resourcePage('supply'), anchor: '#placeholder', ac: ['AC1'] },
  { id: 'resource-demand', file: 'resource-demand.html', title: '发布需求资源（占位页）', kind: 'page', html: resourcePage('demand'), anchor: '#placeholder', ac: ['AC1'] },
  { id: 'state-empty-body', file: 'state-empty-body.html', title: '正文为空 · 发布置灰', kind: 'state', html: emptyBodyHtml, anchor: '#editor', ac: ['AC2'] },
  { id: 'state-upload-fail', file: 'state-upload-fail.html', title: '图片上传失败 · 可重试', kind: 'state', html: uploadFailHtml, anchor: '#images', ac: ['AC4'] },
  { id: 'state-submit-fail', file: 'state-submit-fail.html', title: '提交失败 · 内容保留', kind: 'state', html: submitFailHtml, anchor: '#submit-fail', ac: ['AC4'] },
  { id: 'state-draft-dialog', file: 'state-draft-dialog.html', title: '退出编辑 · 草稿询问', kind: 'state', html: draftDialogHtml, anchor: '#draft-dialog', ac: ['AC4'] },
  { id: 'state-network', file: 'state-network.html', title: '网络异常 · 重试', kind: 'state', html: networkHtml, anchor: '#network-fail', ac: ['AC4'] },
  { id: 'modal-sensitive', file: 'modal-sensitive.html', title: '敏感词提示 · 高亮位置', kind: 'modal', html: sensitiveHtml, anchor: '#sensitive-notice', ac: ['AC3'] },
  { id: 'modal-draft', file: 'modal-draft.html', title: '草稿询问弹窗', kind: 'modal', html: draftModalHtml, anchor: '#draft-dialog', ac: ['AC4'] },
  { id: 'state-submitted', file: 'state-submitted.html', title: '提交成功 · 等待审核', kind: 'state', html: submittedHtml, anchor: '#submitted', ac: ['AC2'] },
  { id: 'state-identity-disabled', file: 'state-identity-disabled.html', title: '企业身份未授权 · 置灰不可选', kind: 'state', html: identityDisabledHtml, anchor: '#identity', ac: ['AC2'] },
  { id: 'state-identity-authorized', file: 'state-identity-authorized.html', title: '企业身份已授权 · 可切换并发布', kind: 'state', html: identityAuthorizedHtml, anchor: '#identity', ac: ['AC2'] }
];

const pagesJson = {
  schema: 'pages/1',
  base: 'proto/publish',
  counts: { total: PAGES.length, page: PAGES.filter((p) => p.kind === 'page').length, state: PAGES.filter((p) => p.kind === 'state').length, modal: PAGES.filter((p) => p.kind === 'modal').length },
  pages: PAGES.map((p) => ({ id: p.id, file: p.file, title: p.title, kind: p.kind, anchor: p.anchor, ac: p.ac }))
};

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const p of PAGES) { fs.writeFileSync(path.join(OUT_DIR, p.file), p.html, 'utf8'); }
fs.writeFileSync(path.join(OUT_DIR, 'pages.json'), JSON.stringify(pagesJson, null, 2) + '\n', 'utf8');

if (checkMode) {
  let drift = 0;
  for (const p of PAGES) {
    const a = fs.readFileSync(path.join(OUT_DIR, p.file), 'utf8');
    const b = fs.readFileSync(path.join(REPO, 'proto', 'publish', p.file), 'utf8');
    if (a !== b) { drift += 1; console.error('DRIFT ' + p.file); }
  }
  const pj = fs.readFileSync(path.join(OUT_DIR, 'pages.json'), 'utf8');
  const pjr = fs.readFileSync(path.join(REPO, 'proto', 'publish', 'pages.json'), 'utf8');
  if (pj !== pjr) { drift += 1; console.error('DRIFT pages.json'); }
  fs.rmSync(OUT_ROOT, { recursive: true, force: true });
  console.log('pages=' + PAGES.length + ' drift=' + drift);
  process.exit(drift ? 1 : 0);
}
console.log('wrote ' + PAGES.length + ' pages + pages.json to ' + path.relative(process.cwd(), OUT_DIR));

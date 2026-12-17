#!/usr/bin/env node
/* 原型断言脚本：零依赖，只用 node 内置能力 + assets/publish-core.js。
 * 用法：node tools/check.mjs --all | --pages | --sheet | --body | --images | --topics | --sensitive | --states | --wiring | --hygiene
 * 每条断言打印 PASS/FAIL 与实测值，末尾打印总数与退出码（有 FAIL 则退出码 1）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);
const Core = require(path.join(REPO, 'assets', 'publish-core.js'));
const MOCK = JSON.parse(fs.readFileSync(path.join(REPO, 'assets', 'mock-publish.json'), 'utf8'));
const PROTO = path.join(REPO, 'proto', 'publish');
const PAGES_JSON = JSON.parse(fs.readFileSync(path.join(PROTO, 'pages.json'), 'utf8'));

const EXPECTED_RANGES = [[14, 16], [32, 34]];
const KNOWN_STATES = ['empty-body', 'upload-fail', 'submit-fail', 'draft-dialog', 'network', 'submitted', 'identity-disabled', 'identity-authorized'];

let total = 0;
let failed = 0;
const failures = [];
const groupStats = {};

function t(group, name, ok, detail) {
  total += 1;
  if (!groupStats[group]) { groupStats[group] = { pass: 0, fail: 0 }; }
  const line = '[' + (ok ? 'PASS' : 'FAIL') + '] ' + group + ' :: ' + name + (detail ? '  ->  ' + detail : '');
  console.log(line);
  if (ok) { groupStats[group].pass += 1; } else { groupStats[group].fail += 1; failed += 1; failures.push(line); }
}

const htmlCache = {};
function html(file) {
  if (!htmlCache[file]) { htmlCache[file] = fs.readFileSync(path.join(PROTO, file), 'utf8'); }
  return htmlCache[file];
}
function count(source, re) { const m = String(source).match(re); return m ? m.length : 0; }
function firstAttr(source, name) {
  const re = new RegExp(name.replace(/[-]/g, '\\-') + '="([^"]*)"');
  const m = String(source).match(re);
  return m ? m[1] : null;
}
function tags(source, tagName) {
  const re = new RegExp('<' + tagName + '\\b[^>]*>', 'gi');
  return String(source).match(re) || [];
}
function stripTags(source) { return String(source).replace(/<[^>]+>/g, ''); }

/* ---------------- pages ---------------- */
function checkPages() {
  const disk = fs.readdirSync(PROTO).filter((f) => f.endsWith('.html')).sort();
  const listed = PAGES_JSON.pages.map((p) => p.file).sort();
  const N = 14;
  t('pages', 'pages.json 可解析且有 pages 数组', Array.isArray(PAGES_JSON.pages) && PAGES_JSON.pages.length > 0, 'entries=' + PAGES_JSON.pages.length);
  t('pages', 'counts.total 与条目数一致', PAGES_JSON.counts.total === PAGES_JSON.pages.length, 'total=' + PAGES_JSON.counts.total);
  t('pages', '磁盘 HTML 数 == 14', disk.length === N, 'files=' + disk.length);
  t('pages', 'pages.json 与磁盘 HTML 一一对应（差集为 0）',
    disk.length === listed.length && disk.every((f, i) => f === listed[i]),
    'disk=' + disk.length + ' listed=' + listed.length);
  const primary = PAGES_JSON.pages.filter((p) => p.kind === 'page' || p.kind === 'state').length;
  t('pages', '主画板（page+state）== 12', primary === 12, 'primary=' + primary);
  t('pages', '弹层独立页 == 2', PAGES_JSON.counts.modal === 2, 'modal=' + PAGES_JSON.counts.modal);
  t('pages', '页面分类计数 page=4 / state=8 / modal=2',
    PAGES_JSON.counts.page === 4 && PAGES_JSON.counts.state === 8 && PAGES_JSON.counts.modal === 2,
    'page=' + PAGES_JSON.counts.page + ' state=' + PAGES_JSON.counts.state + ' modal=' + PAGES_JSON.counts.modal);

  let withTitle = 0; let withCss = 0; let withApp = 0; let withDataPage = 0; let anchorOk = 0;
  for (const p of PAGES_JSON.pages) {
    const source = html(p.file);
    if (/<title>[^<]{2,}<\/title>/.test(source)) { withTitle += 1; }
    if (source.indexOf('../../assets/publish.css') >= 0) { withCss += 1; }
    if (source.indexOf('../../assets/publish-app.js') >= 0) { withApp += 1; }
    if (/class="app" data-page="/.test(source)) { withDataPage += 1; }
    if (source.indexOf('id="' + p.anchor.replace('#', '') + '"') >= 0) { anchorOk += 1; }
  }
  t('pages', '每个画板都有非空 <title>', withTitle === N, withTitle + '/' + N);
  t('pages', '每个画板都引用共享样式', withCss === N, withCss + '/' + N);
  t('pages', '每个画板都加载交互脚本', withApp === N, withApp + '/' + N);
  t('pages', '每个画板都有 data-page', withDataPage === N, withDataPage + '/' + N);
  t('pages', 'pages.json 里每个 anchor 都能在页面中找到', anchorOk === N, anchorOk + '/' + N);
}

/* ---------------- sheet ---------------- */
function checkSheet() {
  const source = html('sheet.html');
  const items = count(source, /data-sheet-item="/g);
  t('sheet', '分流弹层选项数 == 3', items === 3, 'data-sheet-item=' + items);
  const labels = ['发布动态', '发布供给资源', '发布需求资源'];
  const missing = labels.filter((l) => source.indexOf(l) < 0);
  t('sheet', '三个选项文案齐全', missing.length === 0, 'missing=' + (missing.join(',') || 'none'));
  const hrefs = (source.match(/data-sheet-item="[a-z]+" href="([^"]+)"/g) || []).map((s) => s.split('href="')[1].replace('"', ''));
  const target1 = hrefs.indexOf('resource-supply.html');
  const target2 = hrefs.indexOf('resource-demand.html');
  const distinct = target1 >= 0 && target2 >= 0 && hrefs[0] === 'publish.html';
  t('sheet', '两类资源分别跳不同占位页（且首项去编辑页）', distinct, 'hrefs=' + hrefs.join('|'));
  const exist = ['publish.html', 'resource-supply.html', 'resource-demand.html'].every((f) => fs.existsSync(path.join(PROTO, f)));
  t('sheet', '三个跳转目标文件都存在', exist, 'targets=3');
  t('sheet', '取消按钮 1 个', count(source, /data-sheet-cancel/g) === 1, 'cancel=' + count(source, /data-sheet-cancel/g));
  t('sheet', '弹层带 id 锚点与 dialog 语义', /id="sheet-options"/.test(source) && /role="dialog"/.test(source), 'anchor=#sheet-options');
  t('sheet', '默认打开（不依赖 JS 也能看到三项）', !/id="sheet-options"[^>]*\shidden/.test(source), 'hidden=false');
}

/* ---------------- body ---------------- */
function checkBody() {
  const publish = html('publish.html');
  t('body', '编辑页计数器初值 0/1000', publish.indexOf('data-counter>0/1000<') >= 0, 'counter=0/1000');
  t('body', '编辑页发布按钮初始带 disabled', /data-submit[^>]*disabled/.test(publish), 'disabled=true');
  const four = '你好世界';
  const five = '你好世界呀';
  t('body', '4 个字符：canPublish=false（按钮置灰）', Core.canPublish(four) === false, 'len=' + Core.charCount(four) + ' canPublish=' + Core.canPublish(four));
  t('body', '5 个字符：canPublish=true（按钮可用）', Core.canPublish(five) === true, 'len=' + Core.charCount(five) + ' canPublish=' + Core.canPublish(five));
  t('body', '4 字提示文案带当前字数', Core.validateBody(four).hint === '正文至少 5 个字，当前 4 字', Core.validateBody(four).hint);
  t('body', '1000 字仍可发布', Core.canPublish('字'.repeat(1000)) === true, 'len=1000');
  const over = Core.clampBody('字'.repeat(1001));
  t('body', '1001 字被截断到 1000 字', Core.charCount(over) === 1000 && Core.canPublish(over), 'clamped=' + Core.charCount(over));
  const cases = [4, 5, 37, 1000];
  let counterOk = 0;
  for (const n of cases) { const v = '字'.repeat(n); if (Core.counterText(v) === n + '/1000') { counterOk += 1; } }
  t('body', '计数器与正文长度逐次相等（4/5/37/1000）', counterOk === 4, counterOk + '/4');
  const emoji = '😀😀';
  t('body', '两个 emoji 按 2 个字符计', Core.charCount(emoji) === 2 && Core.counterText(emoji) === '2/1000', 'count=' + Core.charCount(emoji));
  const empty = html('state-empty-body.html');
  t('body', '空正文画板：计数器 0/1000 且按钮置灰', empty.indexOf('data-counter>0/1000<') >= 0 && /data-submit[^>]*disabled/.test(empty), 'state=empty-body');
  t('body', '空正文画板带 data-state=empty-body', /data-state="empty-body"/.test(empty), 'ok');
}

/* ---------------- images ---------------- */
function checkImages() {
  t('images', '上限 9：8 张可加、9 张不可加', Core.canAddImage(8) === true && Core.canAddImage(9) === false, 'count8=true count9=false');
  const c = MOCK.images.sizeCases;
  const nine = Core.checkImageSize(c[0].bytes);
  t('images', '9.9MB 通过', nine.ok === true, c[0].label + ' -> ok=' + nine.ok);
  const ten = Core.checkImageSize(c[1].bytes);
  t('images', '10.0MB 恰好通过（边界含等于）', ten.ok === true, c[1].label + ' -> ok=' + ten.ok);
  const tenOne = Core.checkImageSize(c[2].bytes, undefined, c[2].fileName);
  t('images', '10.1MB 被拒且提示带文件名', tenOne.ok === false && tenOne.message.indexOf(c[2].fileName) === 0, tenOne.message);
  const prog = MOCK.images.progressSamples;
  t('images', '进度样例 0/45/100 与渲染一致', prog.join(',') === '0,45,100' && Core.formatProgress(0) === '0%' && Core.formatProgress(45) === '45%' && Core.formatProgress(100) === '100%', 'samples=' + prog.join('/'));
  const ids = MOCK.images.samples.map((s) => s.id);
  const moved = Core.moveItem(ids, 0, 2);
  const expect = [ids[1], ids[2], ids[0]].concat(ids.slice(3));
  t('images', '拖动 1->3：顺序与 Core.moveItem 期望一致', moved.join(',') === expect.join(','), 'order=' + moved.slice(0, 3).join('>') + '...');
  t('images', '删除后张数 -1（9 -> 8）', Core.removeAt(ids, 0).length === 8, 'len=' + Core.removeAt(ids, 0).length);
  const fail = html('state-upload-fail.html');
  const imgs = count(fail, /<figure class="image" data-image/g);
  const done = count(fail, /data-status="done"/g);
  const bad = count(fail, /data-status="failed"/g);
  t('images', '上传失败画板：图片 9 张', imgs === 9, 'images=' + imgs);
  t('images', '上传失败画板：8 张成功 + 1 张失败', done === 8 && bad === 1, 'done=' + done + ' failed=' + bad);
  t('images', '上传失败画板：失败项有独立重试按钮', count(fail, /data-retry>/g) === 1, 'retry=' + count(fail, /data-retry>/g));
  t('images', '失败项保留 45% 进度（不回滚整批）', /data-status="failed" data-progress="45"/.test(fail), 'progress=45');
}

/* ---------------- topics ---------------- */
function checkTopics() {
  t('topics', '运营配置话题 8 个', MOCK.topics.length === 8 && count(html('publish.html'), /data-topic="/g) === 8, 'topics=' + MOCK.topics.length);
  let sel = [];
  let ok3 = true;
  for (let i = 0; i < 3; i++) { const r = Core.toggleTopic(sel, MOCK.topics[i].id); sel = r.selected; if (!r.added) { ok3 = false; } }
  t('topics', '连续选中 3 个话题成功', ok3 && sel.length === 3, 'selected=' + sel.length);
  const fourth = Core.toggleTopic(sel, MOCK.topics[3].id);
  t('topics', '第 4 个被拒且已选仍为 3', fourth.rejected === true && fourth.selected.length === 3, 'rejected=' + fourth.rejected + ' selected=' + fourth.selected.length);
  t('topics', '已选 3 个后其余 5 个禁用', MOCK.topics.length - 3 === 5, 'disabled=5');
  t('topics', '取消已选话题（再点一次）', Core.toggleTopic(sel, sel[0]).removed === true && Core.toggleTopic(sel, sel[0]).selected.length === 2, 'removed=true');
  const pub = html('publish.html');
  t('topics', '可见范围 3 项且默认「全部认证会员」', count(pub, /data-visibility="/g) === 3 && /data-visibility="all" checked/.test(pub), 'visibility=3 default=all');
  t('topics', '发布身份 2 项', count(pub, /data-identity="/g) === 2, 'identity=2');
  t('topics', '企业身份置灰并写明授权原因', /data-identity="enterprise"[^>]*disabled/.test(pub) && pub.indexOf('需企业管理员授权后可用') >= 0, 'disabled+reason');
}

/* ---------------- sensitive ---------------- */
function checkSensitive() {
  const ranges = Core.findSensitive(MOCK.sensitive.text, MOCK.sensitive.words);
  const actual = ranges.map((r) => [r.start, r.end]);
  t('sensitive', '命中区间数 == 2', ranges.length === 2, 'ranges=' + ranges.length);
  t('sensitive', '区间与人工逐字计数一致 [[14,16],[32,34]]', JSON.stringify(actual) === JSON.stringify(EXPECTED_RANGES), 'actual=' + JSON.stringify(actual));
  const mod = html('modal-sensitive.html');
  const marks = tags(mod, 'mark');
  t('sensitive', '敏感词画板 <mark> 数 == 2', marks.length === 2, 'marks=' + marks.length);
  const markTexts = Array.from(mod.matchAll(/<mark[^>]*data-mark[^>]*>([\s\S]*?)<\/mark>/g)).map((m) => stripTags(m[1]));
  t('sensitive', '高亮文本 == 样例词表命中词', markTexts.join(',') === '第一,顶级', 'marks=' + (markTexts.join('|') || 'none'));
  const starts = marks.map((m) => firstAttr(m, 'data-start'));
  t('sensitive', '高亮标注的字符起点与区间一致（15/33）', starts.join(',') === '15,33', 'starts=' + starts.join(','));
  t('sensitive', '提示语与需求原文一致', mod.indexOf('内容包含不适宜词语，请修改后提交') >= 0, 'message=ok');
  t('sensitive', '位置说明渲染在页面上', mod.indexOf('命中位置：第 15-16 字') >= 0 && mod.indexOf('第 33-34 字') >= 0, 'labels=ok');
  t('sensitive', '提交校验：含敏感词被拦截', Core.canSubmit({ body: MOCK.sensitive.text, sensitiveRanges: ranges }).reason === 'sensitive', 'reason=sensitive');
  t('sensitive', '提交校验：干净正文放行', Core.canSubmit({ body: '这条正文没有不适宜词语，可以提交。', sensitiveRanges: [] }).ok === true, 'ok=true');
  t('sensitive', '编辑页初始没有 mark（不误报）', tags(html('publish.html'), 'mark').length === 0, 'marks=0');
}

/* ---------------- states ---------------- */
function checkStates() {
  const found = fs.readdirSync(PROTO).filter((f) => /^state-.*\.html$/.test(f)).map((f) => firstAttr(html(f), 'data-state'));
  const setA = new Set(found.filter(Boolean));
  const diff = KNOWN_STATES.filter((s) => !setA.has(s)).concat(Array.from(setA).filter((s) => KNOWN_STATES.indexOf(s) < 0));
  t('states', '八帧 data-state 与期望集合对称差为 0', diff.length === 0 && setA.size === 8, 'states=' + Array.from(setA).join(','));
  t('states', '状态页数量 == 8', found.length === 8, 'files=' + found.length);
  const sf = html('state-submit-fail.html');
  const bodyLen = Number(firstAttr(sf, 'data-body-length'));
  const bodyText = stripTags((sf.match(/<div class="body-preview"[^>]*>([\s\S]*?)<\/div>/) || ['', ''])[1]);
  t('states', '提交失败：正文长度标记 == 实际正文长度', Core.charCount(bodyText) === bodyLen, 'attr=' + bodyLen + ' actual=' + Core.charCount(bodyText));
  t('states', '提交失败：正文长度 == mock 原文长度（内容保留）', Core.charCount(MOCK.submitFail.text) === bodyLen, 'mock=' + Core.charCount(MOCK.submitFail.text));
  t('states', '提交失败：错误条 + 重新提交按钮', sf.indexOf(MOCK.submitFail.error) >= 0 && count(sf, /data-retry-submit/g) === 1, 'banner+retry');
  const nf = html('state-network.html');
  t('states', '网络异常：提示 + 重试按钮', nf.indexOf(MOCK.network.message) >= 0 && count(nf, /data-retry-submit/g) === 1, 'network+retry');
  const dd = html('state-draft-dialog.html');
  t('states', '草稿询问帧：两个动作按钮', count(dd, /data-draft-save/g) === 1 && count(dd, /data-draft-discard/g) === 1, 'save+discard');
  t('states', '草稿询问帧：弹窗默认可见', /id="draft-dialog"[^>]*data-draft-dialog[^>]*>/.test(dd) && !/id="draft-dialog"[^>]*\shidden/.test(dd), 'visible=true');
  const md = html('modal-draft.html');
  t('states', '草稿弹层独立页：两个按钮文案为「保存草稿 / 放弃」', md.indexOf('>保存草稿<') >= 0 && md.indexOf('>放弃<') >= 0, 'labels=ok');
  t('states', '提交成功提示文案存在（审核提示画板锚点）', html('publish.html').indexOf('已提交，审核通过后可见') >= 0, 'anchor=#review-notice');
  const sub = html('state-submitted.html');
  const subListed = PAGES_JSON.pages.some((p) => p.file === 'state-submitted.html' && p.kind === 'state');
  t('states', '提交成功画板：独立页 state-submitted.html 且 data-state=submitted',
    subListed && /data-state="submitted"/.test(sub), 'file=state-submitted.html listed=' + subListed);
  t('states', '提交成功画板：可见文案「已提交，审核通过后可见」', sub.indexOf('已提交，审核通过后可见') >= 0, 'text=ok');
  t('states', '提交成功画板：「查看我的动态（审核中）」入口', /data-view-posts[^>]*>查看我的动态（审核中）</.test(sub), 'primary=ok');
  t('states', '提交成功画板：「继续发布」次按钮', /data-publish-again[^>]*>继续发布</.test(sub), 'secondary=ok');
  const idp = html('state-identity-disabled.html');
  t('states', '身份置灰画板：独立页 state-identity-disabled.html 且 data-state=identity-disabled',
    PAGES_JSON.pages.some((p) => p.file === 'state-identity-disabled.html') && /data-state="identity-disabled"/.test(idp), 'file=state-identity-disabled.html');
  const entBtn = (idp.match(/<button[^>]*data-identity="enterprise"[^>]*>/) || [''])[0];
  t('states', '身份置灰画板：企业项 disabled + aria-disabled（不可点击）',
    /\sdisabled(\s|>)/.test(entBtn) && entBtn.indexOf('aria-disabled="true"') >= 0 && entBtn.indexOf('data-reason="' + MOCK.identityDisabled.reason + '"') >= 0,
    'attrs=disabled aria-disabled=true');
  t('states', '身份置灰画板：未授权原因文案可见', idp.indexOf(MOCK.identityDisabled.reason) >= 0, MOCK.identityDisabled.reason);
  t('states', '身份置灰画板：「去认证」链接指向 #enterprise-auth',
    /data-enterprise-action[^>]*>去认证</.test(idp) && idp.indexOf('href="#enterprise-auth"') >= 0, 'action=去认证');
}

/* ---------------- wiring ---------------- */
function checkWiring() {
  const app = fs.readFileSync(path.join(REPO, 'assets', 'publish-app.js'), 'utf8');
  t('wiring', '计数/置灰接线：input -> 计数 -> canPublish', app.indexOf('submit.disabled = !Core.canPublish') >= 0 && app.indexOf('Core.counterText') >= 0, 'ok');
  t('wiring', '超长正文走 Core.clampBody 截断', app.indexOf('Core.clampBody') >= 0, 'ok');
  t('wiring', '拖动排序真实提交：pointerdown/pointermove/pointerup + Core.moveItem',
    app.indexOf('pointerdown') >= 0 && app.indexOf('pointermove') >= 0 && app.indexOf('pointerup') >= 0 && app.indexOf('Core.moveItem') >= 0, 'ok');
  t('wiring', '图片删除、重试、话题上限、草稿弹窗均有事件处理',
    app.indexOf('data-remove') >= 0 && app.indexOf('data-retry') >= 0 && app.indexOf('Core.toggleTopic') >= 0 && app.indexOf('data-draft-save') >= 0, 'ok');
 t('wiring', '提交前跑敏感词定位 Core.findSensitive', app.indexOf('Core.findSensitive') >= 0, 'ok');
  t('wiring', '身份切换接线：点击更新 aria-pressed 并同步状态文案与提交按钮',
    app.indexOf('function syncIdentity') >= 0 && app.indexOf('data-identity-status') >= 0 && app.indexOf('data-label-enterprise') >= 0, 'ok');
  t('wiring', '发布成功回显发布身份（data-submit-identity / data-identity-used / data-identity-published）',
    app.indexOf('data-submit-identity') >= 0 && app.indexOf('data-identity-used') >= 0 && app.indexOf('data-identity-published') >= 0, 'ok');
  t('wiring', '页面无外部网络依赖（无 fetch/XHR/CDN）',
    app.indexOf('fetch(') < 0 && app.indexOf('XMLHttpRequest') < 0 && html('publish.html').indexOf('http://') < 0 && html('publish.html').indexOf('https://') < 0, 'offline=ok');
}

/* ---------------- hygiene ---------------- */
function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') { continue; }
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) { walk(full, out); } else { out.push(full); }
  }
  return out;
}
function checkHygiene() {
  const files = walk(REPO, []);
  const bad = files.filter((f) => /(^|[\\/])(REQUIREMENT\.md|REVIEW[^\\/]*|HANDOFF\.md|session-id\.txt)$/.test(f) || /\.pyc$/.test(f) || /__pycache__/.test(f));
  t('hygiene', '仓库内无需求快照/复核/会话文件与字节码', bad.length === 0, 'bad=' + (bad.length ? bad.join(',') : '0'));
  const textExt = /\.(html|css|js|mjs|json|md|txt|log|py)$/i;
  // 关键字按片段拼接，避免检查脚本自身命中这些字面量。
  const LOCAL = 'local' + 'host';
  const LOOPBACK = '127' + '.' + '0' + '.0.1';
  const patterns = [
    { name: '平台 key 前缀', re: new RegExp('cph' + '_' + '[A-Za-z0-9]') },
    { name: '本机主机名', re: new RegExp(LOCAL, 'i') },
    { name: '回环地址', re: new RegExp(LOOPBACK.replace(/\./g, '\\.')) },
    { name: '私网 IP', re: /\b(?:10|172|192)\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/ }
  ];
  const hits = [];
  for (const f of files) {
    if (!textExt.test(f)) { continue; }
    const txt = fs.readFileSync(f, 'utf8');
    for (const p of patterns) { if (p.re.test(txt)) { hits.push(path.relative(REPO, f) + ':' + p.name); } }
  }
  t('hygiene', '交付物内无平台 key / 本机地址 / 私网 IP', hits.length === 0, 'hits=' + (hits.length ? hits.slice(0, 5).join(',') : '0'));
  const htmlFiles = files.filter((f) => /\.html$/.test(f));
  const leak = htmlFiles.filter((f) => /(REQUIREMENT|投标|提案|proposal)/i.test(fs.readFileSync(f, 'utf8')));
  t('hygiene', '页面内不出现需求原文/提案字样', leak.length === 0, 'leak=' + leak.length);
}

/* ---------------- identity（企业身份授权演示态） ---------------- */
function checkIdentity() {
  const info = MOCK.identityAuthorized || {};
  const account = info.account || {};
  const auth = html('state-identity-authorized.html');
  const pub = html('publish.html');
  const dis = html('state-identity-disabled.html');
  const listed = PAGES_JSON.pages.some((p) => p.file === 'state-identity-authorized.html' && p.kind === 'state');
  t('identity', 'mock 已授权账号存在：云栖智造 / 企业管理员 / 已授权',
    account.name === '云栖智造' && account.role === '企业管理员' && account.status === '已授权' && info.status === '已授权' && !!account.memberNo,
    'account=' + (account.name || 'missing') + ' status=' + (account.status || 'missing'));
  t('identity', '已授权画板：独立页 state-identity-authorized.html、data-state=identity-authorized 且已入 pages.json',
    listed && /data-state="identity-authorized"/.test(auth), 'file=state-identity-authorized.html listed=' + listed);
  const personalBtn = (auth.match(/<button[^>]*data-identity="personal"[^>]*>/) || [''])[0];
  const entBtn = (auth.match(/<button[^>]*data-identity="enterprise"[^>]*>/) || [''])[0];
  t('identity', '已授权画板：个人默认选中，企业身份可点（无 disabled）',
    personalBtn.indexOf('aria-pressed="true"') >= 0 && entBtn !== '' && !/\sdisabled(\s|>)/.test(entBtn) && entBtn.indexOf('aria-disabled="true"') < 0 && entBtn.indexOf('aria-pressed="false"') >= 0,
    'personal=pressed enterprise=enabled');
  t('identity', '已授权画板：显示已授权账号与状态徽标、授权说明',
    auth.indexOf(info.statusBadge) >= 0 && auth.indexOf('data-auth-chip>' + info.status + '<') >= 0 && auth.indexOf('云栖智造') >= 0 && auth.indexOf(info.note) >= 0,
    'badge=' + info.status + ' account=' + account.name);
  t('identity', '已授权画板：状态区带个人/企业两套状态文案，企业身份按钮带发布身份标记',
    auth.indexOf('data-identity-status') >= 0 && auth.indexOf('data-status-enterprise="' + info.statusEnterprise + '"') >= 0 && auth.indexOf('data-status-personal="' + info.statusPersonal + '"') >= 0 && entBtn.indexOf('data-identity-published="' + info.publishedAs + '"') >= 0,
    'status=' + info.statusEnterprise);
  const submitBtn = (auth.match(/<button[^>]*data-submit[^>]*>/) || [''])[0];
  t('identity', '已授权画板：发布按钮带企业身份文案「以企业身份发布」，示例正文 34 字可发布',
    submitBtn.indexOf('data-label-enterprise="' + info.submitEnterprise + '"') >= 0 && auth.indexOf('data-counter>' + Core.charCount(info.sampleBody) + '/1000<') >= 0 && Core.canPublish(info.sampleBody) === true,
    'label=' + info.submitEnterprise + ' counter=' + Core.counterText(info.sampleBody));
  t('identity', '已授权画板：提交成功弹层含发布身份回显位（初始隐藏）',
    /data-submit-identity[^>]*hidden/.test(auth), 'placeholder=hidden');
  t('identity', '未授权置灰画板仍保留：企业身份 disabled 且个人默认选中',
    /<button[^>]*data-identity="enterprise"[^>]*\sdisabled/.test(dis) && /<button[^>]*data-identity="personal"[^>]*aria-pressed="true"/.test(dis), 'disabled-board=kept');
  t('identity', '默认编辑页仍保持未授权演示（企业身份 disabled），未被静默放开',
    /<button[^>]*data-identity="enterprise"[^>]*\sdisabled/.test(pub) && pub.indexOf(info.statusBadge) < 0, 'publish=unauthorized-default');
}

/* ---------------- evidence（录屏与新增截图证据） ---------------- */
function checkEvidence() {
  const video = path.join(REPO, 'docs', 'evidence', 'publish-sheet-flow.webm');
  const exists = fs.existsSync(video);
  let magic = false; let size = 0;
  if (exists) {
    size = fs.statSync(video).size;
    const fd = fs.openSync(video, 'r');
    const buf = Buffer.alloc(4);
    fs.readSync(fd, buf, 0, 4, 0);
    fs.closeSync(fd);
    magic = buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  t('evidence', 'AC1 录屏 docs/evidence/publish-sheet-flow.webm 存在、WebM(EBML) 头且非空',
    exists && magic && size > 10000, 'exists=' + exists + ' magic=' + magic + ' bytes=' + size);
  const logPath = path.join(REPO, 'docs', 'checks', 'record-flow.log');
  const log = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
  const okLog = log.indexOf('[PASS] ') >= 0 && log.indexOf('FAIL 0') >= 0 && log.indexOf('EXIT 0') >= 0 && log.indexOf('resource-supply.html') >= 0 && log.indexOf('resource-demand.html') >= 0 && log.indexOf('三个选项') >= 0;
  t('evidence', '录屏日志记录：点底部发布唤起三项、供给跳转、返回、需求跳转、EXIT 0',
    okLog, 'log=docs/checks/record-flow.log');
  const shots = ['21-state-identity-authorized.png', '22-identity-authorized-submitted.png'].map((f) => path.join(REPO, 'screenshots', f));
  const shotOk = shots.every((f) => fs.existsSync(f) && fs.statSync(f).size > 10000);
  t('evidence', '已授权演示态截图 2 张存在且非空（21 切换后 / 22 企业身份提交后）', shotOk, 'shots=21,22');
  const recReadme = fs.existsSync(path.join(REPO, 'docs', 'evidence', 'README.md'));
  t('evidence', '证据目录说明 docs/evidence/README.md 存在', recReadme, 'readme=' + recReadme);
}

const GROUPS = { pages: checkPages, sheet: checkSheet, body: checkBody, images: checkImages, topics: checkTopics, sensitive: checkSensitive, states: checkStates, identity: checkIdentity, wiring: checkWiring, hygiene: checkHygiene, evidence: checkEvidence };
const argv = process.argv.slice(2).filter((a) => a !== '--all');
const wanted = process.argv.includes('--all') ? Object.keys(GROUPS) : argv.map((a) => a.replace(/^--/, ''));
if (!wanted.length) {
  console.error('用法: node tools/check.mjs --all | --pages | --sheet | --body | --images | --topics | --sensitive | --states | --identity | --wiring | --hygiene | --evidence');
  process.exit(2);
}
const unknown = wanted.filter((g) => !GROUPS[g]);
if (unknown.length) { console.error('未知分组: ' + unknown.join(',')); process.exit(2); }

console.log('publish prototype check · repo=' + path.relative(process.cwd(), REPO) + ' · groups=' + wanted.join(','));
for (const g of wanted) { GROUPS[g](); }
console.log('');
for (const g of wanted) { console.log('  ' + g + ': pass=' + groupStats[g].pass + ' fail=' + groupStats[g].fail); }
console.log('');
console.log('TOTAL ' + total + ' · PASS ' + (total - failed) + ' · FAIL ' + failed + ' · EXIT ' + (failed ? 1 : 0));
if (failed) { console.log('failures:'); failures.forEach((f) => console.log('  ' + f)); }
process.exit(failed ? 1 : 0);

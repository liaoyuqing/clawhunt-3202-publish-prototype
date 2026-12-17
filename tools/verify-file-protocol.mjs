#!/usr/bin/env node
/**
 * verify-file-protocol.mjs —— file:// 直开自验证（不启 http server、不装 npm 包）
 *
 * 做法：启动本机 Chromium 并开放 --remote-debugging-port，用 Node 内置 WebSocket 直连
 * DevTools 协议，逐页 Page.navigate 到 file:// 绝对路径，采集：
 *   - Runtime.consoleAPICalled（error / warning）
 *   - Runtime.exceptionThrown（未捕获异常）
 *   - Network.loadingFailed（资源加载失败）
 *   - performance resource entries（确认只加载同目录 css/js，无远程请求）
 *   - 新文档注入探针，拦截 fetch / XMLHttpRequest / sendBeacon / WebSocket / EventSource 调用
 * 每页再做一次真实交互（弹层开合、正文输入计数、指针拖动排序），打印逐页结论与总计。
 *
 * 依赖（可选校验，不是验收主路径）：
 *   - Node 22+（使用内置全局 WebSocket 直连 DevTools，不需要 npm install）
 *   - 本机 Chromium / Chrome / Edge：默认找 Playwright 的 chromium-* 目录，其次系统 Chrome/Edge；
 *     也可用环境变量 CHROME_PATH 指定可执行文件绝对路径（PowerShell: $env:CHROME_PATH="C:\...\chrome.exe"）。
 * 用法：node tools/verify-file-protocol.mjs
 * 退出码：0 = 全部页面 console_errors=0 pageerrors=0 requestfailed=0 remote_requests=0；
 *         1 = 有页面未通过；3 = 本机没有可用浏览器（可跳过；以已入库的 docs/checks/file-protocol.log 为证据）。
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAGES_JSON = path.join(ROOT, "proto", "publish", "pages.json");
const LOG_DIR = path.join(ROOT, "docs", "checks");
const LOG_PATH = path.join(LOG_DIR, "file-protocol.log");
const LOOP = ["127", "0", "0", "1"].join(".");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 找浏览器：优先 Playwright 自带 Chromium，其次系统 Chrome / Edge ---------- */
function findBrowser() {
  const cands = [];
  if (process.env.CHROME_PATH) { cands.push(process.env.CHROME_PATH); }
  const pwRoot = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), "AppData", "Local", "ms-playwright");
  try {
    for (const name of fs.readdirSync(pwRoot)) {
      if (!/^chromium-[0-9]+$/.test(name)) { continue; }
      for (const sub of ["chrome-win64", "chrome-win"]) {
        cands.push(path.join(pwRoot, name, sub, "chrome.exe"));
      }
    }
  } catch { /* 没有 Playwright 目录时走系统浏览器 */ }
  const pf = process.env["ProgramFiles"] || "C:\\Program Files";
  const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const local = process.env.LOCALAPPDATA || "";
  cands.push(
    path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(local, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe")
  );
  for (const c of cands) { if (c && fs.existsSync(c)) { return c; } }
  return null;
}

/* ---------- 极简 CDP 客户端 ---------- */
class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.handlers = [];
    ws.addEventListener("message", (ev) => {
      const text = typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString("utf8");
      const msg = JSON.parse(text);
      if (msg.id && this.pending.has(msg.id)) {
        const pair = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) { pair.reject(new Error(msg.error.message + " (" + msg.error.code + ")")); } else { pair.resolve(msg.result); }
      } else if (msg.method) {
        for (const h of this.handlers) { h(msg.method, msg.params || {}); }
      }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", () => reject(new Error("DevTools WebSocket 连接失败")), { once: true });
    });
    return new Cdp(ws);
  }
  on(fn) { this.handlers.push(fn); }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(method + " 超时")); }
      }, 20000);
    });
  }
  close() { try { this.ws.close(); } catch { /* noop */ } }
}

async function httpJson(url, method = "GET") {
  const res = await fetch(url, { method });
  if (!res.ok) { throw new Error(method + " " + url + " -> " + res.status); }
  return res.json();
}

/* ---------- 新文档探针：任何外发尝试都记下来 ---------- */
const PROBE = [
  "(() => {",
  "  const hits = [];",
  "  const push = (kind, url) => { hits.push(kind + ':' + String(url).slice(0, 200)); };",
  "  try {",
  "    const of = window.fetch;",
  "    if (of) { window.fetch = function (input) { push('fetch', (input && input.url) || input); return of.apply(this, arguments); }; }",
  "    const XO = window.XMLHttpRequest && window.XMLHttpRequest.prototype.open;",
  "    if (XO) { window.XMLHttpRequest.prototype.open = function (m, u) { push('xhr', u); return XO.apply(this, arguments); }; }",
  "    if (navigator.sendBeacon) {",
  "      const sb = navigator.sendBeacon.bind(navigator);",
  "      navigator.sendBeacon = function (u) { push('beacon', u); return sb.apply(null, arguments); };",
  "    }",
  "    const WS = window.WebSocket;",
  "    if (WS) { window.WebSocket = function (u) { push('ws', u); return new WS(u); }; window.WebSocket.prototype = WS.prototype; }",
  "    const ES = window.EventSource;",
  "    if (ES) { window.EventSource = function (u) { push('sse', u); return new ES(u); }; window.EventSource.prototype = ES.prototype; }",
  "  } catch (e) { /* 探针失败不影响页面本身 */ }",
  "  Object.defineProperty(window, '__fileProbe', { value: { hits }, configurable: false });",
  "})();"
].join("\n");

/* ---------- 单页验证 ---------- */
async function runPage(port, rel) {
  const abs = path.join(ROOT, "proto", "publish", rel);
  const fileUrl = "file:///" + abs.split(path.sep).join("/").replace(/^[/]+/, "");
  const target = await httpJson("http://" + LOOP + ":" + port + "/json/new?about:blank", "PUT");
  const cdp = await Cdp.connect(target.webSocketDebuggerUrl);

  const consoleErrors = [];
  const consoleWarnings = [];
  const pageErrors = [];
  const failed = [];
  const blocked = [];

  cdp.on((method, params) => {
    if (method === "Runtime.consoleAPICalled") {
      const text = (params.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type))).join(" ");
      if (params.type === "error") { consoleErrors.push(text); }
      if (params.type === "warning") { consoleWarnings.push(text); }
    } else if (method === "Runtime.exceptionThrown") {
      const d = params.exceptionDetails || {};
      pageErrors.push((d.exception && (d.exception.description || d.exception.value)) || d.text || "unknown");
    } else if (method === "Network.loadingFailed") {
      failed.push((params.errorText || "failed") + " " + (params.type || ""));
    } else if (method === "Network.requestWillBeSent") {
      const u = (params.request && params.request.url) || "";
      if (/^(https?|wss?):/i.test(u)) { blocked.push(u); }
    }
  });

  await cdp.send("Page.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("Log.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: PROBE });

  const loaded = new Promise((resolve) => {
    const timer = setTimeout(resolve, 8000);
    cdp.on((method) => { if (method === "Page.loadEventFired") { clearTimeout(timer); resolve(); } });
  });
  await cdp.send("Page.navigate", { url: fileUrl });
  await loaded;
  await sleep(260);

  const evalJs = async (expr) => {
    const r = await cdp.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result ? r.result.value : undefined;
  };
  const clickSel = async (sel) => {
    const box = await evalJs("(() => { const el = document.querySelector(" + JSON.stringify(sel) + "); if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
    if (!box) { return false; }
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y, button: "none", buttons: 0, pointerType: "mouse" });
    await sleep(40);
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", buttons: 1, clickCount: 1, pointerType: "mouse" });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", buttons: 0, clickCount: 1, pointerType: "mouse" });
    await sleep(120);
    return true;
  };
  const hitAt = async (sel) => evalJs("(() => { const el = document.querySelector(" + JSON.stringify(sel) + "); if (!el) return 'missing'; const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return hit ? (hit.tagName + '.' + (hit.className || '') + '#' + (hit.id || '')) : 'none'; })()");

  const notes = [];
  const checks = [];
  const pageId = await evalJs("(() => { const el = document.querySelector('[data-page]'); return el ? el.getAttribute('data-page') : ''; })()");
  const has = async (sel) => !!(await evalJs("!!document.querySelector(" + JSON.stringify(sel) + ")"));

  /* 交互 1：分流弹层开合（sheet.html） */
  if (pageId === "sheet" && (await has("[data-sheet]"))) {
    const openAtStart = await evalJs("(() => { const el = document.querySelector('[data-sheet]'); return !!(el && !el.hidden); })()");
    await clickSel("[data-sheet-cancel]");
    let closed = await evalJs("document.querySelector('[data-sheet]').hidden === true");
    if (!closed) {
      notes.push("cancel_miss_hit=" + (await hitAt("[data-sheet-cancel]")));
      await clickSel("[data-sheet-cancel]");
      closed = await evalJs("document.querySelector('[data-sheet]').hidden === true");
    }
    await clickSel("[data-open-sheet]");
    const reopened = await evalJs("document.querySelector('[data-sheet]').hidden === false");
    notes.push("sheet=open:" + openAtStart + ",cancel_closed:" + closed + ",reopen:" + reopened);
    checks.push(openAtStart === true && closed === true && reopened === true);
  }

  /* 交互 2：正文输入 → 计数变化 → 按钮置灰/放行（publish.html） */
  if (pageId === "publish" && (await has("[data-body]"))) {
    await clickSel("[data-body]");
    const before = await evalJs("document.querySelector('[data-counter]').textContent.trim()");
    await cdp.send("Input.insertText", { text: "你好世界" });
    await sleep(90);
    const a4 = await evalJs("(() => ({ c: document.querySelector('[data-counter]').textContent.trim(), d: document.querySelector('[data-submit]').disabled }))()");
    await cdp.send("Input.insertText", { text: "呀" });
    await sleep(90);
    const a5 = await evalJs("(() => ({ c: document.querySelector('[data-counter]').textContent.trim(), d: document.querySelector('[data-submit]').disabled }))()");
    notes.push("body=" + before + " -> " + a4.c + "/disabled=" + a4.d + " -> " + a5.c + "/disabled=" + a5.d);
    checks.push(a4.c === "4/1000" && a4.d === true && a5.c === "5/1000" && a5.d === false);
  }

  /* 交互 3：真实指针拖动排序（图片队列页） */
  if (["state-upload-fail", "state-submit-fail", "state-network"].indexOf(pageId) >= 0) {
    const figs = await evalJs("(() => { const list = document.querySelector('[data-image-list]'); if (!list) return []; const items = [...list.querySelectorAll('[data-image]')]; return items.slice(0, 3).map((el) => { el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { id: el.getAttribute('data-id'), x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); })()");
    if (Array.isArray(figs) && figs.length === 3) {
      const orderBefore = await evalJs("[...document.querySelectorAll('[data-image]')].map((e) => e.getAttribute('data-id')).join('>')");
      await sleep(60);
      const a = figs[0];
      const c = figs[2];
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: a.x, y: a.y, button: "left", buttons: 1, clickCount: 1, pointerType: "mouse" });
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t, button: "left", buttons: 1, pointerType: "mouse" });
        await sleep(30);
      }
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: c.x, y: c.y, button: "left", buttons: 0, clickCount: 1, pointerType: "mouse" });
      await sleep(160);
      const orderAfter = await evalJs("[...document.querySelectorAll('[data-image]')].map((e) => e.getAttribute('data-id')).join('>')");
      notes.push("drag=" + (orderBefore === orderAfter ? "UNCHANGED" : "moved") + " after=" + orderAfter);
      checks.push(orderBefore !== orderAfter && orderAfter.split(">")[0] === "IMG_1002");
    }
  }

  const dom = await evalJs("(() => ({ css: document.querySelectorAll('link[rel=stylesheet]').length, js: document.querySelectorAll('script[src]').length, ext: [...document.querySelectorAll('link[rel=stylesheet],script[src],img[src]')].map((e) => e.getAttribute('src') || e.getAttribute('href')).filter((u) => u && /^[a-z][a-z0-9+.-]*:/i.test(u)).length }))()");
  const probe = await evalJs("window.__fileProbe ? window.__fileProbe.hits : []");
  const requests = 1 + (dom ? dom.css + dom.js : 0);
  const remote = (dom ? dom.ext : 0) + (Array.isArray(probe) ? probe.length : 0) + (blocked.length ? blocked.length : 0);
  const subresources = dom ? "css" + dom.css + "+js" + dom.js : "none";
  /* 交互 4：企业身份置灰项点击无效（state-identity-disabled） */
  if (pageId === "state-identity-disabled" && (await has('[data-identity="enterprise"]'))) {
    const before = await evalJs("(() => { const e = document.querySelector('[data-identity=enterprise]'); return { disabled: e.disabled, reason: !!document.querySelector('[data-enterprise-hint]') }; })()");
    await clickSel('[data-identity="enterprise"]');
    await sleep(120);
    const after = await evalJs("(() => ({ ent: document.querySelector('[data-identity=enterprise]').getAttribute('aria-pressed') || 'false', personal: document.querySelector('[data-identity=personal]').getAttribute('aria-pressed') }))()");
    notes.push("identity=disabled:" + before.disabled + ",enterprise_pressed:" + after.ent + ",personal:" + after.personal + ",reason:" + (before.reason ? "shown" : "missing"));
    checks.push(before.disabled === true && after.ent === "false" && after.personal === "true" && before.reason === true);
  }

  /* 交互 5：提交成功画板文案可见（state-submitted） */
  if (pageId === "state-submitted") {
    const txt = await evalJs("(() => { const el = document.querySelector('[data-submitted-board]'); return el ? el.textContent.replace(/\\s+/g, ' ').trim() : ''; })()");
    const okText = String(txt).indexOf("已提交，审核通过后可见") >= 0;
    notes.push("submitted=" + (okText ? "notice_visible" : "missing"));
    checks.push(okText);
  }

  /* 交互 6：已授权企业身份切换，并以企业身份发布（state-identity-authorized） */
  if (pageId === "state-identity-authorized" && (await has('[data-identity="enterprise"]'))) {
    const before = await evalJs("(() => { const p = document.querySelector('[data-identity=personal]'); const e = document.querySelector('[data-identity=enterprise]'); return { personal: p.getAttribute('aria-pressed'), entDisabled: e.disabled, status: document.querySelector('[data-identity-status]').textContent.trim(), label: document.querySelector('[data-submit]').textContent.trim(), submitDisabled: document.querySelector('[data-submit]').disabled }; })()");
    await clickSel('[data-identity="enterprise"]');
    await sleep(140);
    const mid = await evalJs("(() => ({ ent: document.querySelector('[data-identity=enterprise]').getAttribute('aria-pressed'), personal: document.querySelector('[data-identity=personal]').getAttribute('aria-pressed'), status: document.querySelector('[data-identity-status]').textContent.trim(), label: document.querySelector('[data-submit]').textContent.trim() }))()");
    await clickSel('[data-submit]');
    await sleep(620);
    const after = await evalJs("(() => { const s = document.querySelector('[data-submit-success]'); const used = document.querySelector('[data-submit-identity]'); return { visible: !!(s && !s.hidden), heading: (s ? s.querySelector('h2').textContent.trim() : ''), used: (used && !used.hidden) ? used.textContent.trim() : '', usedBy: used ? (used.getAttribute('data-identity-used') || '') : '' }; })()");
    notes.push("identity=authorized:personal_default:" + before.personal + ",ent_enabled:" + (before.entDisabled === false) + ",submit_disabled:" + before.submitDisabled + ",after_switch:ent=" + mid.ent + ",personal=" + mid.personal + ",label=" + mid.label + ",status=" + mid.status + ",published=" + after.used + ",heading=" + after.heading);
    checks.push(before.personal === "true" && before.entDisabled === false && before.submitDisabled === false && mid.ent === "true" && mid.personal === "false" && mid.label === "以企业身份发布" && mid.status.indexOf("当前以企业身份发布") >= 0 && after.visible === true && after.heading.indexOf("已提交，审核通过后可见") >= 0 && after.usedBy === "enterprise" && after.used.indexOf("企业身份") >= 0 && after.used.indexOf("云栖智造") >= 0);
  }

  cdp.close();
  await fetch("http://" + LOOP + ":" + port + "/json/close/" + target.id).catch(() => {});

  const ok = consoleErrors.length === 0 && pageErrors.length === 0 && failed.length === 0 && remote === 0 && checks.every(Boolean);
  return {
    ok, rel, requests, remote, checks,
    consoleErrors, consoleWarnings, pageErrors, failed,
    probe: Array.isArray(probe) ? probe : [],
    notes, subresources
  };
}

/* ---------- 主流程 ---------- */
async function main() {
  const browser = findBrowser();
  const lines = [];
  const say = (s) => { lines.push(s); console.log(s); };
  if (!browser) {
    say("SKIP 未找到 Chromium / Chrome / Edge 可执行文件（本项为可选校验，不影响核心断言）");
    say("  - 核心验收请跑：node tools/check.mjs --all（只依赖 Node，不需要浏览器）");
    say("  - 想跑本项：安装 Playwright Chromium，或设置 CHROME_PATH 指向本机 chrome.exe / msedge.exe");
    say("  - 也可直接查看已入库日志：docs/checks/file-protocol.log");
    process.exit(3);
  }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "fileproto-"));
  const child = spawn(browser, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--remote-debugging-port=0", "--user-data-dir=" + profile, "--window-size=420,900", "about:blank"
  ], { stdio: "ignore", windowsHide: true });

  let port = null;
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100; i++) {
    if (fs.existsSync(portFile)) {
      const first = fs.readFileSync(portFile, "utf8").split("\n")[0].trim();
      if (/^[0-9]+$/.test(first)) { port = Number(first); break; }
    }
    await sleep(150);
  }
  if (!port) { try { child.kill(); } catch { /* noop */ } say("FAIL 浏览器未开放 DevTools 端口"); process.exit(1); }

  const version = await httpJson("http://" + LOOP + ":" + port + "/json/version");
  const pages = JSON.parse(fs.readFileSync(PAGES_JSON, "utf8")).pages || [];
  const stamp = new Date().toISOString().replace("T", " ").slice(0, 19);

  say("file-protocol check —— 不启 http server，直接 file:// 绝对路径加载");
  say("time=" + stamp + "  protocol=file://");
  say("browser=" + String(version.Browser || "").replace(/\s+/g, " ").trim());
  say("viewport=420x900 dpr=1  pages=" + pages.length + "  subject=console errors, uncaught exceptions, failed subresources, remote requests");
  say("");

  let pass = 0;
  let fail = 0;
  for (const p of pages) {
    const rel = p.file;
    let r;
    try {
      r = await runPage(port, rel);
    } catch (err) {
      r = { ok: false, rel: rel, requests: 0, remote: 0, checks: [], consoleErrors: [], consoleWarnings: [], pageErrors: [String((err && err.message) || err)], failed: [], probe: [], notes: [], subresources: "" };
    }
    if (r.ok) { pass += 1; } else { fail += 1; }
    say("[" + (r.ok ? "PASS" : "FAIL") + "] file:// proto/publish/" + r.rel +
      "  console_errors=" + r.consoleErrors.length +
      " console_warnings=" + r.consoleWarnings.length +
      " pageerrors=" + r.pageErrors.length +
      " requestfailed=" + r.failed.length +
      " requests=" + r.requests + "(document+" + (r.subresources || "none") + ")" +
      " remote_requests=" + r.remote);
    if (r.notes && r.notes.length) { say("       interact: " + r.notes.join(" ; ") + "  checks=" + ((r.checks || []).filter(Boolean).length + "/" + (r.checks || []).length)); }
    for (const e of r.consoleErrors) { say("       console_error: " + String(e).slice(0, 300)); }
    for (const e of r.pageErrors) { say("       pageerror: " + String(e).slice(0, 300)); }
    for (const e of r.failed) { say("       requestfailed: " + e); }
    for (const e of (r.probe || [])) { say("       blocked: " + e); }
  }

  say("");
  say("TOTAL " + pages.length + " · PASS " + pass + " · FAIL " + fail + " · EXIT " + (fail ? 1 : 0));
  fs.mkdirSync(LOG_DIR, { recursive: true });
  fs.writeFileSync(LOG_PATH, lines.join("\n") + "\n", "utf8");
  say("log=docs/checks/file-protocol.log");

  try { child.kill(); } catch { /* noop */ }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* noop */ }
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error("verify-file-protocol 失败：" + ((err && err.stack) || err));
  process.exit(1);
});

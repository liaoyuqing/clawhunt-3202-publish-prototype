# 验收证据对照（AC → 命令 → 日志行 → 截图）

全部输出由本仓库命令真实产生，可原样复跑：

- `node tools/check.mjs --all` → `docs/checks/check-all.log`（TOTAL 101 · PASS 101 · FAIL 0 · EXIT 0；核心档，只依赖 Node）
- `python tools/capture.py` → `docs/checks/browser-check.log`（TOTAL 60 · PASS 60 · FAIL 0 · EXIT 0；可选档，需 Playwright + Chromium）
- `node tools/verify-file-protocol.mjs` → `docs/checks/file-protocol.log`（14 页；可选档，需本地浏览器，无浏览器时 SKIP + exit 3）
- 分组单跑 → `docs/checks/check-groups.log`
- `python tools/record-flow.py` → `docs/checks/record-flow.log`（TOTAL 14 PASS 14 FAIL 0 EXIT 0；AC1 录屏，可选档，需 Playwright + Chromium；有 ffmpeg 时另产 mp4）

## AC1 分流弹层 3 个选项可见，两类资源发布分别跳转占位页

命令：`node tools/check.mjs --sheet`、`python tools/capture.py`、`python tools/record-flow.py`（录屏）

```text
[PASS] sheet :: 分流弹层选项数 == 3  ->  data-sheet-item=3
[PASS] sheet :: 两类资源分别跳不同占位页（且首项去编辑页）  ->  hrefs=publish.html|resource-supply.html|resource-demand.html
[PASS] sheet :: 三个跳转目标文件都存在  ->  targets=3
[PASS] sheet :: 取消按钮 1 个  ->  cancel=1
[PASS] 02 三个选项都渲染且有高度  ->  items=3
[PASS] 03 取消后弹层关闭、遮罩隐藏  ->  closed
[PASS] 05 供给资源跳到 resource-supply.html  ->  resource-supply.html
[PASS] 07 需求资源跳到 resource-demand.html  ->  resource-demand.html
```

截图：`screenshots/01-sheet.png`（弹层展开、三项与取消）、`03-resource-supply.png`、`04-resource-demand.png`。

### AC1 录屏（返修补录，真实浏览器 Playwright recordVideo）

录屏文件名：`docs/evidence/publish-sheet-flow.webm`（Playwright recordVideo 原始输出，420×900、VP9、9.28 秒、708,564 字节）；同一段录屏另转码 `docs/evidence/publish-sheet-flow.mp4`（H.264、等比放大 2 倍到 840×1800、9.28 秒、621,021 字节，未剪辑、无配音）。断言日志 `docs/checks/record-flow.log`，步骤说明 `docs/evidence/README.md`；测试脚本 `tools/record-flow.py` 已入库，复跑命令 `python tools/record-flow.py`。

视频里依次可见：打开 `sheet.html` → 点「取消」收起 → 点底部「发布」重新唤起弹层（三个选项与取消可见）→ 点「发布供给资源」→ `resource-supply.html` 占位页 → 浏览器返回 → 点「发布需求资源」→ `resource-demand.html` 占位页 → 返回。原截图与断言日志保留（上列 `screenshots/01、03、04` 与 `browser-check.log` 对应断言均未删）。

录屏同轮断言（`docs/checks/record-flow.log`，节选）：

```text
[PASS] 04 点底部「发布」唤起弹层，三个选项可见  ->  items=发布动态|发布供给资源|发布需求资源
[PASS] 07 点「发布供给资源」进入 resource-supply.html 占位页  ->  url=resource-supply.html placeholder=visible rows=6
[PASS] 08 浏览器返回 sheet.html  ->  url=sheet.html
[PASS] 09 返回后分流弹层可见（如未恢复则再次点「发布」唤起）  ->  sheet visible
[PASS] 10 点「发布需求资源」进入 resource-demand.html 占位页  ->  url=resource-demand.html placeholder=visible rows=6
[PASS] 14 录屏文件已由 Playwright 保存为 WebM（EBML 头、非空）  ->  file=docs/evidence/publish-sheet-flow.webm bytes=708564 magic=1a45dfa3
TOTAL 14 PASS 14 FAIL 0 EXIT 0
probe(webm): codec_name=vp9 width=420 height=900 duration=9.280000 size=708564
probe(mp4): codec_name=h264 width=840 height=1800 duration=9.280000 size=621021
```

## AC2 正文少于 5 字时发布按钮置灰，字数统计实时显示

命令：`node tools/check.mjs --body`、`python tools/capture.py`

```text
[PASS] body :: 编辑页计数器初值 0/1000  ->  counter=0/1000
[PASS] body :: 编辑页发布按钮初始带 disabled  ->  disabled=true
[PASS] body :: 4 个字符：canPublish=false（按钮置灰）  ->  len=4 canPublish=false
[PASS] body :: 5 个字符：canPublish=true（按钮可用）  ->  len=5 canPublish=true
[PASS] body :: 1001 字被截断到 1000 字  ->  clamped=1000
[PASS] body :: 计数器与正文长度逐次相等（4/5/37/1000）  ->  4/4
[PASS] body :: 两个 emoji 按 2 个字符计  ->  count=2
[PASS] 12 输入 4 字计数 4/1000  ->  4/1000
[PASS] 13 4 字时按钮仍置灰  ->  disabled=true
[PASS] 14 4 字时提示「正文至少 5 个字，当前 4 字」  ->  正文至少 5 个字，当前 4 字
[PASS] 16 第 5 个字后按钮可用  ->  enabled=true
[PASS] 17 输入 1001 字被截断为 1000 字且计数 1000/1000  ->  len=1000 counter=1000/1000
```

截图：`screenshots/02-publish.png`（0/1000、按钮灰）、`12-body-4-disabled.png`（4/1000、按钮灰、提示）、`13-body-5-enabled.png`（5/1000、按钮亮）。

## AC3 敏感词提示画板中高亮问题词所在位置

命令：`node tools/check.mjs --sensitive`、`python tools/capture.py`

```text
[PASS] sensitive :: 命中区间数 == 2  ->  ranges=2
[PASS] sensitive :: 区间与人工逐字计数一致 [[14,16],[32,34]]  ->  actual=[[14,16],[32,34]]
[PASS] sensitive :: 敏感词画板 <mark> 数 == 2  ->  marks=2
[PASS] sensitive :: 高亮文本 == 样例词表命中词  ->  marks=第一|顶级
[PASS] sensitive :: 高亮标注的字符起点与区间一致（15/33）  ->  starts=15,33
[PASS] sensitive :: 提示语与需求原文一致  ->  message=ok
[PASS] sensitive :: 位置说明渲染在页面上  ->  labels=ok
[PASS] 48 敏感词画板：两处高亮且位置为 15/33  ->  marks=第一@15|顶级@33
[PASS] 49 敏感词画板：提示语与位置说明可见  ->  hint+labels
```

截图：`screenshots/10-modal-sensitive.png`（两处黄色 mark + 「命中位置：第 15-16 字「第一」、第 33-34 字「顶级」」）。

## AC4 图片上传失败、提交失败、退出时草稿弹窗各有一帧画板

命令：`node tools/check.mjs --states --images`、`python tools/capture.py`

```text
[PASS] states :: 八帧 data-state 与期望集合对称差为 0  ->  states=draft-dialog,empty-body,identity-authorized,identity-disabled,network,submit-fail,submitted,upload-fail
[PASS] images :: 上传失败画板：图片 9 张  ->  images=9
[PASS] images :: 上传失败画板：8 张成功 + 1 张失败  ->  done=8 failed=1
[PASS] images :: 上传失败画板：失败项有独立重试按钮  ->  retry=1
[PASS] images :: 失败项保留 45% 进度（不回滚整批）  ->  progress=45
[PASS] states :: 提交失败：正文长度 == mock 原文长度（内容保留）  ->  mock=34
[PASS] states :: 提交失败：错误条 + 重新提交按钮  ->  banner+retry
[PASS] states :: 草稿询问帧：两个动作按钮  ->  save+discard
[PASS] 36 上传失败帧：8 成功 + 1 失败 + 1 个重试按钮  ->  done=8 failed=1
[PASS] 37 点重试后该项转为完成（9/9）  ->  done=9
[PASS] 39 提交失败帧：错误条 + 重新提交按钮  ->  banner+retry
[PASS] 40 重新提交后出现审核提示且正文未被清空  ->  len=34
[PASS] 41 草稿询问帧：弹窗默认可见  ->  visible
```

截图：`06-state-upload-fail.png`、`07-state-submit-fail.png`、`08-state-draft-dialog.png`，
另有 `09-state-network.png`、`18-upload-retry-ok.png`、`17-draft-dialog-live.png`（真实点返回触发）。

## 补充画板：提交成功（画板 12）、企业身份置灰（画板 13）与已授权演示态（画板 14）

命令：`node tools/check.mjs --states --pages --identity`、`python tools/capture.py`

```text
[PASS] pages :: 磁盘 HTML 数 == 14  ->  files=14
[PASS] states :: 提交成功画板：独立页 state-submitted.html 且 data-state=submitted
[PASS] states :: 提交成功画板：可见文案「已提交，审核通过后可见」  ->  text=ok
[PASS] states :: 提交成功画板：「查看我的动态（审核中）」入口  ->  primary=ok
[PASS] states :: 提交成功画板：「继续发布」次按钮  ->  secondary=ok
[PASS] states :: 身份置灰画板：独立页 state-identity-disabled.html 且 data-state=identity-disabled
[PASS] states :: 身份置灰画板：企业项 disabled + aria-disabled（不可点击）
[PASS] states :: 身份置灰画板：未授权原因文案可见  ->  企业认证未通过，暂不可用企业身份发布
[PASS] states :: 身份置灰画板：「去认证」链接指向 #enterprise-auth
[PASS] 43 提交成功画板：data-state=submitted 且文案可见  ->  notice visible
[PASS] 44 提交成功画板：两个入口可见  ->  2 actions
[PASS] 45 身份置灰画板：data-state 与置灰项  ->  enterprise disabled
[PASS] 46 身份置灰画板：原因文案与去认证链接可见  ->  reason+action
[PASS] 47 点击置灰企业身份无效，仍为个人身份  ->  unchanged
[PASS] identity :: mock 已授权账号存在：云栖智造 / 企业管理员 / 已授权  ->  account=云栖智造 status=已授权
[PASS] identity :: 已授权画板：独立页 state-identity-authorized.html、data-state=identity-authorized 且已入 pages.json  ->  file=state-identity-authorized.html listed=true
[PASS] identity :: 已授权画板：个人默认选中，企业身份可点（无 disabled）  ->  personal=pressed enterprise=enabled
[PASS] identity :: 已授权画板：显示已授权账号与状态徽标、授权说明  ->  badge=已授权 account=云栖智造
[PASS] identity :: 已授权画板：发布按钮带企业身份文案「以企业身份发布」，示例正文 34 字可发布  ->  label=以企业身份发布 counter=34/1000
[PASS] identity :: 未授权置灰画板仍保留：企业身份 disabled 且个人默认选中  ->  disabled-board=kept
[PASS] identity :: 默认编辑页仍保持未授权演示（企业身份 disabled），未被静默放开  ->  publish=unauthorized-default
[PASS] 48 已授权画板：data-state=identity-authorized，个人默认选中且企业身份可点  ->  personal selected, enterprise enabled
[PASS] 49 已授权画板：展示授权账号「云栖智造」、已授权徽标与授权说明  ->  account=云栖智造 badge=已授权
[PASS] 50 已授权画板：点企业身份后切换成功，状态文案与发布按钮同步  ->  status=当前以企业身份发布：云栖智造 label=以企业身份发布
[PASS] 51 以企业身份发布：出现「已提交，审核通过后可见」并回显发布身份  ->  published=企业身份 · 云栖智造（已授权）
```

截图：`screenshots/19-state-submitted.png`（绿勾 + 「已提交，审核通过后可见」+ 审核中 chip + 内容摘要 + 「查看我的动态（审核中）」/「继续发布」）、`screenshots/20-state-identity-disabled.png`（个人身份选中、企业身份置灰、原因 + 「去认证」、「为什么不可用」说明卡）。

已授权演示态截图：`screenshots/21-state-identity-authorized.png`（画板 14：个人默认选中、企业可点、账号「云栖智造（企业管理员）」与「已授权」徽标，点企业身份后状态条「当前以企业身份发布：云栖智造」+ 按钮「以企业身份发布」）、`screenshots/22-identity-authorized-submitted.png`（点发布后成功弹层「已提交，审核通过后可见」+「发布身份：企业身份 · 云栖智造（已授权）」）。`tools/check.mjs --evidence` 的 `evidence` 组校验两张截图存在且非空、录屏 webm 与 record-flow.log、`docs/evidence/README.md`。

## 附加规则（需求 description 里要求、但不单列 AC）

```text
[PASS] images :: 上限 9：8 张可加、9 张不可加  ->  count8=true count9=false
[PASS] images :: 10.0MB 恰好通过（边界含等于）  ->  10.0MB -> ok=true
[PASS] images :: 10.1MB 被拒且提示带文件名  ->  IMG_1010.jpg 超过 10MB，请压缩后重试
[PASS] images :: 拖动 1->3：顺序与 Core.moveItem 期望一致  ->  order=IMG_1002>IMG_1003>IMG_1001...
[PASS] topics :: 第 4 个被拒且已选仍为 3  ->  rejected=true selected=3
[PASS] topics :: 可见范围 3 项且默认「全部认证会员」  ->  visibility=3 default=all
[PASS] topics :: 企业身份置灰并写明授权原因  ->  disabled+reason
[PASS] 22 拖动第 1 张到第 3 位后顺序真实改变  ->  after=IMG_1002>IMG_1003>IMG_1001>IMG_1004
[PASS] 30 提交后出现「已提交，审核通过后可见」  ->  review notice visible
```

截图：`14-images-9.png`、`15-reorder-after-drag.png`（拖拽后顺序）、`05-state-empty-body.png`、`16-submitted-review.png`、`11-modal-draft.png`。

## file:// 直开自证（离线自包含）

命令：`node tools/verify-file-protocol.mjs`（真实 Chromium 156.0.8078.4 + DevTools 协议，不启 http server），日志 `docs/checks/file-protocol.log`。

```text
[PASS] file:// proto/publish/sheet.html  console_errors=0 console_warnings=0 pageerrors=0 requestfailed=0 requests=4(document+css1+js2) remote_requests=0
[PASS] file:// proto/publish/state-upload-fail.html  console_errors=0 ... requests=4(document+css1+js2) remote_requests=0
[PASS] file:// proto/publish/state-submitted.html  console_errors=0 ... remote_requests=0
[PASS] file:// proto/publish/state-identity-disabled.html  console_errors=0 ... remote_requests=0
[PASS] file:// proto/publish/state-identity-authorized.html  console_errors=0 ... remote_requests=0
TOTAL 14 · PASS 14 · FAIL 0 · EXIT 0
```

每个页面的 4 个请求全部是本地文件（document + 1 个 stylesheet + 2 个 script），remote_requests=0，
即无 CDN、第三方 SDK、统计、远程字体/图片；同时注入探针拦截 fetch/XHR/sendBeacon/WebSocket/EventSource，命中数为 0。

交互复核共 6 个页面：sheet 弹层开合、publish 输入计数、三个图片页指针拖动、state-submitted 成功文案、state-identity-disabled 置灰项无效，以及 `state-identity-authorized` 的真实鼠标切换与发布。新增交互的日志行：

```text
interact: identity=authorized:personal_default:true,ent_enabled:true,submit_disabled:false,after_switch:ent=true,personal=false,label=以企业身份发布,status=当前以企业身份发布：云栖智造,published=发布身份：企业身份 · 云栖智造（已授权）,heading=已提交，审核通过后可见  checks=1/1
```

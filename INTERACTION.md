# 交互说明 · 发布动态原型

面向复核与前端接手的交互清单。所有交互在 file:// 下直接可用，无网络请求、无第三方库。

## 一、页面、锚点与入口

| 画板 | 文件 | 锚点 | 进入方式 |
| --- | --- | --- | --- |
| 01 发布分流弹层 | `sheet.html` | `#sheet-options` | 首页默认唤起；点底部「发布」再次唤起 |
| 02 发布动态编辑页 | `publish.html` | `#editor` | 分流弹层第 1 项 |
| 03 供给资源占位页 | `resource-supply.html` | `#placeholder` | 分流弹层第 2 项 |
| 04 需求资源占位页 | `resource-demand.html` | `#placeholder` | 分流弹层第 3 项 |
| 05 正文为空 | `state-empty-body.html` | `#editor` | 状态画板 |
| 06 图片上传失败 | `state-upload-fail.html` | `#images` | 状态画板 |
| 07 提交失败 | `state-submit-fail.html` | `#submit-fail` | 状态画板 |
| 08 退出编辑草稿询问 | `state-draft-dialog.html` | `#draft-dialog` | 状态画板 |
| 09 网络异常 | `state-network.html` | `#network-fail` | 状态画板 |
| 10 敏感词提示 | `modal-sensitive.html` | `#sensitive-notice` | 弹层画板 |
| 11 草稿弹窗 | `modal-draft.html` | `#draft-dialog` | 弹层画板 |
| 12 提交成功 · 等待审核 | `state-submitted.html` | `#submitted` | 状态画板（提交后固定帧） |
| 13 企业身份未授权 · 置灰 | `state-identity-disabled.html` | `#identity` | 状态画板（身份规则固定帧） |
| 14 企业身份已授权 · 可切换并发布 | `state-identity-authorized.html` | `#identity` | 状态画板（已获企业管理员授权的演示态） |

## 二、分流弹层

- 三项：发布动态（`data-sheet-item="feed"`）、发布供给资源（`supply`）、发布需求资源（`demand`）。
- 前两项 href 指向 `publish.html`、`resource-supply.html`、`resource-demand.html`，是真实跳转（浏览器前进/后退可用）。
- 「取消」或点遮罩：给 `[data-sheet]` 与 `[data-sheet-mask]` 加 `hidden`，弹层关闭；首页底部「发布」再唤起。
- 弹层默认可见（不依赖 JS），保证直接打开即可看到三项。

## 三、发布动态编辑页

### 3.1 正文（5–1000 字）

- 输入触发 `syncBody()`：重算码点长度 → 更新 `[data-counter]`（`n/1000`）→ `[data-submit].disabled = !canPublish(value)`。
- 1–4 字：按钮置灰，`[data-body-warn]` 显示「正文至少 5 个字，当前 N 字」。
- ≥5 字：提示隐藏、按钮可用。
- >1000 字：`clampBody` 截断到 1000 并 toast「最多 1000 字，多出的部分已截断」。
- 计数口径为 Unicode 码点：中文 1 字、单个 emoji 1 字（断言样例 `😀😀` = 2 字）。
- 输入停顿 400ms 后右上角草稿提示更新为「草稿已自动保存 HH:MM」。

### 3.2 图片（≤9 张、≤10MB、进度、拖动排序、删除、重试）

- 「+」入口（`[data-add-image]`）每点一次按 `mock-publish.json` 的样例加一张，走 0→18→45→73→100 的进度模拟（`data-status="uploading"` → `done`）。
- 满 9 张：入口隐藏，再触发则 toast「最多 9 张，已达到上限」。
- 真实文件：隐藏的 `input[type=file]` 也接 `addFiles`，>10MB 的文件被拒并 toast「文件名 超过 10MB，请压缩后重试」。
- 拖动排序：在图片上 pointerdown，位移超过 6px 进入拖动态（半透明 + 跟随位移 + 目标格虚线框）；pointerup 时用 `Core.moveItem(nodes, from, to)` 计算新顺序并重排 DOM，重新编号 1..9，toast「图片顺序已调整：第 a 张 → 第 b 张」。拖动期间被拖元素 `pointer-events:none`，保证命中测试落在下方目标格。
- 删除：右上角「×」移除该张，编号重排，入口恢复，toast「已删除 1 张图片」。
- 单张失败重试：失败帧里失败项有 `[data-retry]` 覆盖层，点击后仅该项重新走进度，其余图片状态不变（不回滚整批）。

### 3.3 话题（最多 3 个）

- 8 个运营配置话题，点击切换选中；满 3 个后其余 5 个 `aria-disabled="true"` 置灰，点第 4 个被拒并 toast「最多选择 3 个话题」。
- 计数 `[data-topic-hint]` 显示「已选 n/3」。

### 3.4 可见范围与身份

- 三选一：全部认证会员（默认）/ 仅本楼层 / 仅关注我的企业。
- 未授权（`publish.html` 默认与画板 13 `state-identity-disabled.html`）：个人（默认）/ 企业；无企业管理员授权时企业项 `disabled` + `aria-disabled="true"` + `data-reason`，按钮下方常驻原因「企业认证未通过，暂不可用企业身份发布」和「去认证」链接（`href="#enterprise-auth"`），点击置灰项只 toast 原因、仍保持个人身份（画板 13 固定呈现该帧，并附「为什么不可用」说明卡）。
- 企业身份已授权演示态（画板 14 `state-identity-authorized.html`）：mock 的 `identityAuthorized` 给出已获企业管理员授权的账号「云栖智造（企业管理员，成员编号 ENT-0001，状态：已授权）」。页面右上显示「企业管理员已授权」，状态条为绿色「当前以个人身份发布，动态不显示企业标识」+「已授权」徽标，下方说明卡写明企业管理员已在「成员管理」完成授权。个人默认选中，企业身份按钮可点（无 `disabled`）。
- 在画板 14 点「企业身份」：`aria-pressed` 切到企业，状态条变「当前以企业身份发布：云栖智造」，底部发布按钮由「发布」变「以企业身份发布」；点「个人身份」可切回。提交成功后弹层保持「已提交，审核通过后可见」，并新增回显「发布身份：企业身份 · 云栖智造（已授权）」（`[data-submit-identity]`，`data-identity-used="enterprise"`）；以个人身份提交则回显个人身份。
- `publish.html` 默认仍是未授权演示，企业项保持禁用；授权演示只存在于画板 14 的独立数据与页面，不静默放开未授权规则。

### 3.5 提交与退出

- 提交：正文 <5 字不发；命中样例敏感词时展示错误条并用 `<mark>` 高亮命中位置（位置文案「第 15-16 字」等），不提交；否则 260ms 后显示「已提交，审核通过后可见」（`#review-notice`）。画板 12 是该终点态的独立固定帧：绿色对勾 + 「已提交，审核通过后可见」+ 审核中 chip + 刚提交内容摘要 + 主按钮「查看我的动态（审核中）」+ 次按钮「继续发布」。
- 返回：正文非空 → 弹 `#draft-dialog`「有未提交的内容，要保存草稿吗？」；「保存草稿」→ 关闭并 toast「草稿已保存」；「放弃」→ 关闭并清空正文；正文为空 → 直接 history.back()。

## 四、状态帧与失败恢复

| 帧 | 初始状态 | 可执行动作 | 结果 |
| --- | --- | --- | --- |
| 05 正文为空 | 计数 0/1000、按钮置灰 | 输入 | 同 3.1 |
| 06 图片上传失败 | 8 成功 + 1 失败（45%） | 点失败项重试 | 该项 → 100%，9/9 |
| 07 提交失败 | 错误条 + 正文 34 字保留 | 重新提交 | 420ms 后出现审核提示，正文长度仍 34 |
| 08 退出草稿询问 | 弹窗已开 | 保存 / 放弃 | toast / 清空 |
| 09 网络异常 | 提示 + 重试 | 重试 | 出现审核提示 |
| 12 提交成功 | 审核通过前不可见提示 + 两个入口 | 查看我的动态 / 继续发布 | 前者到 `sheet.html`（原型无「我的动态」列表页，回发布入口占位），后者回 `publish.html` |
| 13 企业身份置灰 | 个人身份选中、企业项 disabled + 原因 | 点企业身份 / 去认证 | toast 原因、身份不变；去认证跳 `#enterprise-auth` |
| 14 企业身份已授权 | 个人身份选中、企业项可点；状态条「当前以个人身份发布…」+「已授权」徽标；按钮「发布」 | 点「企业身份」→ 点底部「以企业身份发布」 | 状态条变「当前以企业身份发布：云栖智造」，按钮变「以企业身份发布」；提交后弹层回显「发布身份：企业身份 · 云栖智造（已授权）」 |

## 五、选择器约定

| 选择器 | 含义 |
| --- | --- |
| `.app[data-page]` / `.app[data-state]` | 页面标识；状态帧另有 data-state |
| `[data-body]` / `[data-counter]` / `[data-body-warn]` / `[data-submit]` | 正文与计数、提示、发布按钮 |
| `[data-image]` + `data-id/bytes/status/progress/index` | 图片项及其状态 |
| `[data-add-image]` / `[data-remove]` / `[data-retry]` | 加图、删除、失败重试 |
| `[data-topic]` / `[data-topic-hint]` | 话题与已选计数 |
| `[data-visibility]` / `[data-identity]` | 可见范围、发布身份 |
| `[data-submit-error]` / `[data-error-body]` / `[data-error-labels]` | 敏感词或失败提示、高亮正文、位置说明 |
| `[data-submit-success]` | 审核提示（锚点 #review-notice） |
| `[data-submitted-board]` / `[data-view-posts]` / `[data-publish-again]` | 画板 12 成功态容器与两个入口 |
| `[data-enterprise-hint]` / `[data-enterprise-action]` / `[data-identity][disabled]` | 画板 13 置灰原因、去认证、置灰项 |
| `[data-identity-board]` / `[data-identity-status]` / `[data-auth-chip]` / `[data-label-enterprise]` / `[data-submit-identity]` | 画板 14 已授权演示态：身份区容器与两套状态文案、状态文字、已授权徽标、发布按钮企业文案、成功弹层的发布身份回显位（初始 hidden） |
| `[data-draft-dialog]` / `[data-draft-save]` / `[data-draft-discard]` | 草稿询问 |
| `[data-sheet]` / `[data-sheet-item]` / `[data-sheet-cancel]` | 分流弹层 |

## 六、数据与替换点

`assets/mock-publish.json` 字段：`body{min,max}`、`identities[]`、`identityAuthorized{account{name,role,memberNo,status},status,statusBadge,reason,note,statusPersonal,statusEnterprise,submitEnterprise,publishedAs,sampleBody}`、`visibility[]`、`topics[]`、`images{max,maxBytes,progressSamples,sizeCases,samples[]}`、`sensitive{text,words,message}`、`submitFail{text,error}`、`network{message}`、`draft{...}`、`submit{success,reviewNote}`、`identityDisabled{reason,action,href,note}`、`submittedView{status,note,primary,secondary,summary,images,visibility}`、`states[]`。

- 页面由 `tools/build-pages.mjs` 从该 JSON + `publish-core.js` 生成；改数据后重跑生成即可，`--check` 可验证仓库内 HTML 未漂移。
- 接真实接口时替换：话题/可见范围 → `GET /topics`、`GET /publish/config`；敏感词 → `POST /publish/check-text`（返回 [start,end) 区间即可直接喂给 `markSegments`）；上传 → 真实分片上传的 progress 回调调用 `setProgress`；提交 → `POST /feed/posts`；草稿 → `PUT /drafts`。
- 本单不做：图片压缩/转存、敏感词词库与匹配策略、资源表单校验与提交、审核后台。

## 七、可复现的验收路径

1. 打开 `sheet.html`：3 个选项 → 点第 2/3 项分别到 03/04 占位页；点「取消」关闭，点「发布」复现。
2. 打开 `publish.html`：输入 4 字 → 4/1000 且按钮灰；补第 5 字 → 5/1000 且按钮亮。
3. 连点「+」9 次 → 9 张、入口消失；拖动第 1 张到第 3 格 → 编号与顺序真实改变；删除 1 张 → 8 张、入口恢复。
4. 输入含「第一」「顶级」的正文并提交 → 提示语 + 两处 mark（第 15-16、33-34 字）。
5. 输入任意内容点左上「‹」→ 草稿询问；保存 → toast「草稿已保存」。
6. 打开 `state-submitted.html`：绿勾 + 「已提交，审核通过后可见」+ 审核中 chip + 内容摘要 + 两个入口。
7. 打开 `state-identity-disabled.html`：企业身份项置灰（disabled），原因「企业认证未通过，暂不可用企业身份发布」+「去认证」；点置灰项只 toast，个人身份保持选中。
8. 打开 `state-identity-authorized.html`：个人身份默认选中，企业身份可点；状态条为个人文案 +「已授权」徽标，账号「云栖智造（企业管理员）」可见。点「企业身份」→ 状态条「当前以企业身份发布：云栖智造」、按钮「以企业身份发布」；点发布 → 「已提交，审核通过后可见」+「发布身份：企业身份 · 云栖智造（已授权）」。点「个人身份」可切回。
